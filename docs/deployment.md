# 배포

BugBounty는 GitHub Actions에서 앱 이미지를 만들고 GHCR에 게시한다. 운영 서버는 아웃바운드 HTTPS로 승인된 릴리스를 가져온다. GitHub Actions에서 운영 서버에 SSH로 접속할 필요가 없다.

## 로컬 개발

Docker Compose v2와 Node.js 24가 필요하다. 호스트에서 개발 서버를 실행하는 경우 PostgreSQL만 컨테이너로 시작할 수 있다.

```sh
docker compose up -d --wait db
npm ci
export DATABASE_URL='postgresql://bugbounty:bugbounty_dev@127.0.0.1:55432/bugbounty'
export APP_URL='http://localhost:3000'
npm run db:migrate
npm run dev
```

로컬에서 이메일을 확인하려면 `docker compose --profile mail up -d mail`을 실행한다. 앱 실행 전에 `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_FROM=bugbounty@example.test`를 설정하고 Mailpit 받은편지함은 `http://127.0.0.1:8025`에서 연다. 개발용 값을 운영으로 복사하지 않는다. `BUGBOUNTY_DB_PORT`, `BUGBOUNTY_SMTP_PORT`, `BUGBOUNTY_INBOX_PORT`로 충돌하는 호스트 포트를 바꿀 수 있다.

## GitHub에서 확인할 설정

1. `main`을 보호하고 필수 검사로 `CI and release / check`를 설정한다. PR 검사는 격리된 PostgreSQL에서 마이그레이션과 테스트를 실행한다.
2. `main` 빌드는 `linux/amd64`와 `linux/arm64`를 포함한 이미지를 `ghcr.io/hminkoo10/bugbounty:sha-<commit>`에 게시한다. 이미지 패키지 권한이 이 저장소의 Actions에서 쓰기를 허용하는지 확인한다.
3. GitHub Environments의 `production`을 `main`에만 허용한다. 운영 설정이 끝날 때까지 저장소 Actions 변수 `BUGBOUNTY_PRODUCTION_ENABLED`를 비워 둔다. 서버에서 첫 배포와 복원 시험을 마친 뒤 `true`로 설정하면, 성공한 최신 `main` 빌드가 같은 OCI digest를 `:production`으로 승격한다.
4. 이 저장소의 workflow가 끝났을 때 알 수 있는 것은 이미지 승격 결과다. 실제 기동과 실패 여부는 운영 서버의 타이머·릴리스 상태와 HTTPS 검사로 확인한다.

## 운영 서버 준비

대상은 `158.180.91.87`, 공개 주소는 `https://bugbounty.milky.kr`이다. SSH와 서버 설정 작업은 사용자 로컬 Codex에서 진행한다. 기존 서버를 조사하기 전에는 프록시, 방화벽, Docker 사용 가능 여부를 가정하지 않는다.

- 이 예시는 Linux systemd 사용자 서비스와 기존에 승인된 배포 계정, rootless Docker Compose v2를 전제로 한다. 기존 Docker가 rootful이면 Docker 그룹 권한이 호스트 관리자 권한에 해당하므로, 계정을 추가하기 전에 서버 운영 방식을 확인한다.
- Docker/Compose에 GHCR과 PostgreSQL 이미지 레지스트리의 아웃바운드 연결이 필요하다. GHCR이 비공개라면 배포 계정에 해당 패키지 조회 권한만 제공하고, 로컬에서 Docker 자격증명 저장소에 등록한다. 자격증명을 저장소, 빌드 이미지, Compose 환경 변수, 채팅에 넣지 않는다.
- 앱은 기본적으로 서버의 `127.0.0.1:3411`에만 열리고 PostgreSQL은 컨테이너 네트워크에만 있다. 포트가 비어 있는지 확인한 뒤 기존 리버스 프록시에서 이 도메인만 연결한다. 프록시는 요청의 Host를 유지하고 TLS가 적용된 프로토콜을 전달한다. 제보 첨부의 5 MiB와 multipart 헤더를 받을 수 있도록 이 호스트의 요청 크기 제한을 6 MiB 이상으로 둔다.
- `AUTH_TRUST_PROXY=1`은 신뢰할 수 있는 프록시가 `X-Real-IP`를 덮어쓰는 것을 확인한 뒤에만 설정한다. Cloudflare의 클라이언트 IP 헤더를 사용할 경우 신뢰 가능한 Cloudflare 연결에서 온 값만 사용한다.
- Cloudflare Origin 인증서와 새 개인키는 사용자의 로컬 작업에서 준비해 서버의 제한된 경로에 둔다. 채팅에 공유된 개인키는 교체하고 관련 호스트의 전환을 확인한 뒤 기존 인증서를 폐기한다. 이 호스트의 Full (strict), 원본 접근 정책과 인증 API 응답의 캐시 제외를 확인한다. 공유 프록시의 전역 설정은 다른 호스트에 미치는 영향을 확인한 뒤에만 바꾼다.

### 배포 파일과 환경 변수

운영 서버의 배포 계정에서 `~/.local/share/bugbounty`에 `compose.production.yml`과 `deploy/`를 보관한다. `deploy/init-postgres.sql`은 내용에 비밀이 없는 초기화 스크립트이므로 PostgreSQL 컨테이너 사용자가 읽을 수 있도록 파일에 `0644` 권한을 적용한다. 앱 배포에 Compose 또는 프록시 변경이 필요하면 먼저 해당 파일의 호환성을 검토해 서버에서 갱신한다.

`deploy/production.env.example`을 프로젝트 루트의 `.env`로 복사하고 권한을 `0600`으로 설정한다. 각 데이터베이스 암호는 무작위로 생성한다. SMTP 계약의 서버 주소, 포트, 발신자와 필요한 인증을 설정한다.

- `POSTGRES_PASSWORD`는 데이터베이스 관리자 암호다.
- `MIGRATION_DATABASE_URL`은 마이그레이션 전용 계정이다. `DATABASE_URL`은 앱 전용 계정이다.
- `BUGBOUNTY_MIGRATOR_PASSWORD`와 `BUGBOUNTY_APP_PASSWORD`는 PostgreSQL 볼륨을 처음 초기화할 때만 해당 계정을 만든다. 기존 볼륨의 암호 변경과 역할 수정은 데이터베이스 운영 작업으로 처리한다.

배포 계정의 `~/.config/bugbounty/pull.env`에도 `0600` 권한을 적용하고 다음 설정을 넣는다.

```dotenv
BUGBOUNTY_IMAGE=ghcr.io/hminkoo10/bugbounty
```

타이머를 활성화하기 전에 GitHub의 성공한 빌드에 해당하는 digest를 확인하고 직접 가져온다.

```sh
cd ~/.local/share/bugbounty
BUGBOUNTY_IMAGE=ghcr.io/hminkoo10/bugbounty \
  bash deploy/pull-release.sh --digest 'sha256:<verified-image-digest>'
curl --fail --silent --show-error http://127.0.0.1:3411/api/health
```

기존 프록시를 통해 해당 호스트의 HTTPS와 앱의 가입·인증 메일 동작까지 확인한다. 건강 상태만으로 배포 준비가 끝났다고 판단하지 않는다. 운영진 계정은 앱 가입·이메일 인증 후 별도 승인 절차로 권한을 부여한다.

```sh
BUGBOUNTY_RELEASE="ghcr.io/hminkoo10/bugbounty@$(cat .release/current)" \
  docker compose -f compose.production.yml exec app \
  node scripts/grant-role.mjs '<verified-staff-email>' admin
```

### 자동 배포 활성화

`deploy/bugbounty-pull.service`와 `deploy/bugbounty-pull.timer`를 배포 계정의 `~/.config/systemd/user/`에 설치한다. 로그아웃 이후에도 사용자 서비스를 유지하는 설정이 필요한 서버에서는 관리자가 해당 계정의 linger 사용을 검토한다.

```sh
systemctl --user daemon-reload
systemctl --user enable --now bugbounty-pull.timer
systemctl --user list-timers bugbounty-pull.timer
journalctl --user -u bugbounty-pull.service -n 30
```

`BUGBOUNTY_PRODUCTION_ENABLED=true`로 전환한 뒤 운영 배포가 허용된 변경으로 CI를 실행한다. 첫 승격이 끝나기 전에는 서버에 `:production` 채널이 없을 수 있다. 승격 digest와 서버의 `.release/current`, 내부 `/api/health`에 나온 digest가 같아야 한다. Cloudflare를 통하는 공개 주소에서도 HTTPS 요청을 확인한다.

## 실패와 복구

- 배포는 서버에서 잠금을 잡고 PostgreSQL 준비 확인, 마이그레이션, 앱 교체, digest가 일치하는 준비 검사 순서로 진행한다. 단일 서버 구성에서는 앱 컨테이너 교체 중 연결이 잠시 중단될 수 있다.
- 마이그레이션이 실패하면 앱 교체를 시작하지 않는다. 새 앱이 준비 검사에 실패하면 직전 앱 이미지를 다시 시작한다. 동일 digest가 반복 배포되지 않도록 `.release/failed`에 기록하므로, 문제를 확인하고 원인을 바로잡은 후에만 이 기록을 해제한다.
- DB는 앱 이미지 롤백과 함께 되돌리지 않는다. 한 버전 전 앱과 호환되는 스키마 변경을 먼저 배포하고, 삭제나 의미 변경은 이전 앱을 더 이상 롤백할 필요가 없어진 뒤 별도 릴리스로 수행한다.
- 수동으로 이전 릴리스를 실행할 때는 먼저 타이머와 실행 중인 배포 상태를 확인한다. 타이머를 중지한 뒤 `.release/previous`나 검증한 GitHub 릴리스의 digest를 `--digest`에 지정한다. 잘못된 최신 digest가 재배포되지 않도록 새 릴리스로 승격할 때까지 타이머 재개를 보류한다.
- 출시 전에 PostgreSQL과 첨부 데이터를 서버 외부에 암호화 백업하고, 격리된 데이터베이스로 복원을 시험한다. 백업 시간, 보존 기간, 장애 시 복구 책임자를 운영 문서에 남긴다.
