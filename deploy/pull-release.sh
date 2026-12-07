#!/usr/bin/env bash
set -euo pipefail
umask 077

deploy_dir="$(cd -P -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd)"
state_dir="$deploy_dir/.release"
image="${BUGBOUNTY_IMAGE:?Set BUGBOUNTY_IMAGE to the GHCR repository without a tag}"
digest_format='^sha256:[0-9a-f]{64}$'

if [[ ! "$image" =~ ^ghcr\.io/[a-z0-9][a-z0-9_.-]*/[a-z0-9][a-z0-9_.-]*$ ]]; then
  echo "Invalid BUGBOUNTY_IMAGE. Expected ghcr.io/owner/repository." >&2
  exit 64
fi

if [[ ! -f "$deploy_dir/.env" ]]; then
  echo "Create a protected .env in the deployment directory before pulling a release." >&2
  exit 78
fi

mkdir -p -- "$state_dir"
exec {deploy_lock}>"$state_dir/deploy.lock"
if ! flock -n "$deploy_lock"; then
  echo "Another deployment is in progress."
  exit 0
fi

if [[ $# -eq 0 ]]; then
  pull_result="$(docker pull "$image:production")"
  target_digest="$(awk '$1 == "Digest:" { print $2 }' <<< "$pull_result")"
elif [[ $# -eq 2 && "$1" == "--digest" ]]; then
  target_digest="$2"
else
  echo "Usage: pull-release.sh [--digest sha256:...]" >&2
  exit 64
fi

if [[ ! "$target_digest" =~ $digest_format ]]; then
  echo "No unambiguous OCI release digest was found." >&2
  exit 1
fi

read_state() {
  local name="$1"
  local digest=""
  if [[ -f "$state_dir/$name" ]]; then
    digest="$(< "$state_dir/$name")"
    if [[ ! "$digest" =~ $digest_format ]]; then
      echo "Invalid saved release state: $name" >&2
      return 1
    fi
  fi
  printf '%s' "$digest"
}

write_state() {
  local name="$1"
  local digest="$2"
  local tempfile
  tempfile="$(mktemp "$state_dir/.$name.XXXXXXXX")"
  printf '%s\n' "$digest" > "$tempfile"
  mv -f -- "$tempfile" "$state_dir/$name"
}

compose() {
  local digest="$1"
  shift
  BUGBOUNTY_RELEASE="$image@$digest" docker compose \
    --project-directory "$deploy_dir" \
    --env-file "$deploy_dir/.env" \
    --file "$deploy_dir/compose.production.yml" "$@"
}

ready() {
  local digest="$1"
  local binding
  binding="$(compose "$digest" port app 3000)" || return 1
  if [[ ! "$binding" =~ ^127\.0\.0\.1:[1-9][0-9]{0,4}$ ]]; then
    return 1
  fi
  curl --noproxy '*' --fail --silent --show-error --max-time 8 \
    "http://$binding/api/health" |
    jq -e --arg release "$image@$digest" '.status == "ok" and .release == $release' >/dev/null
}

start_app() {
  local digest="$1"
  compose "$digest" up -d --no-deps --wait --wait-timeout 120 app &&
    ready "$digest"
}

current_digest="$(read_state current)"
failed_digest="$(read_state failed)"

if [[ "$target_digest" == "$failed_digest" ]]; then
  echo "Release $target_digest previously failed. Inspect it before clearing .release/failed." >&2
  exit 1
fi

if [[ "$target_digest" == "$current_digest" ]] && ready "$current_digest"; then
  exit 0
fi

docker pull "$image@$target_digest"
compose "$target_digest" up -d --no-recreate --wait --wait-timeout 120 db

if [[ "$target_digest" == "$current_digest" ]]; then
  start_app "$target_digest"
  exit
fi

if ! compose "$target_digest" run --rm --no-deps migrate; then
  write_state failed "$target_digest"
  echo "Migration failed for $target_digest. Inspect the database and migration logs." >&2
  exit 1
fi

if start_app "$target_digest"; then
  if [[ -n "$current_digest" ]]; then
    write_state previous "$current_digest"
  fi
  write_state current "$target_digest"
  echo "Ready: $image@$target_digest"
  exit 0
fi

write_state failed "$target_digest"
if [[ -n "$current_digest" ]]; then
  if start_app "$current_digest"; then
    echo "Release readiness failed. Restored the prior app image: $current_digest" >&2
  else
    echo "Release readiness and app recovery failed. Follow the incident and restore procedure." >&2
  fi
else
  compose "$target_digest" stop app
  echo "First-release readiness failed. The app stopped and the database is kept for diagnosis." >&2
fi
exit 1
