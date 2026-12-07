"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";

import { emptyRewardSchedule, exampleRewardSchedule, severityBands, type RewardSchedule, type Severity } from "@/lib/severity";
import { describeError, send, useResource } from "./api";
import { formatDate, programStatuses, type Program } from "./models";
import { useWorkspaceUser } from "./shell";
import { EmptyState, ErrorBanner, LoadingState, PageTitle, ProgramBadge, SeverityBadge } from "./ui";

export function ProgramManager() {
  const user = useWorkspaceUser();
  if (user.role !== "admin") {
    return <div className="ws-panel"><EmptyState title="관리자만 프로그램을 관리할 수 있습니다"
      action={<Link href="/workspace" className="ws-button">작업 공간으로 돌아가기</Link>} /></div>;
  }

  return <ProgramList />;
}

function ProgramList() {
  const { data, error, loading, reload } = useResource<{ programs: Program[] }>("/api/programs?manage=1");
  const [editing, setEditing] = useState<Program | "new">();
  const [saved, setSaved] = useState(false);

  return (
    <>
      <PageTitle title="프로그램 관리" actions={
        !editing && <button type="button" className="ws-button ws-button-primary" onClick={() => setEditing("new")}>
          <Plus size={18} aria-hidden /> 새 프로그램
        </button>
      }>제보 대상과 정책을 게시하고 접수 상태를 관리하세요.</PageTitle>
      {saved && <div className="ws-banner" role="status">프로그램을 저장했습니다.</div>}
      {editing && <ProgramForm
        key={editing === "new" ? "new" : editing.id}
        program={editing === "new" ? undefined : editing}
        onCancel={() => setEditing(undefined)}
        onSave={() => {
          setEditing(undefined);
          setSaved(true);
          reload();
        }}
      />}
      {!editing && <section className="ws-panel" aria-label="프로그램 목록">
        {loading && <LoadingState />}
        {error && <ErrorBanner message={error} retry={reload} />}
        {data && data.programs.length === 0 && <EmptyState title="등록된 프로그램이 없습니다"
          detail="프로그램을 작성해 제보를 받을 수 있습니다."
          action={<button type="button" className="ws-button" onClick={() => setEditing("new")}>첫 프로그램 만들기</button>} />}
        {!!data?.programs.length && <ul className="ws-program-list">
          {data.programs.map((program) => <li key={program.id} className="ws-program-row">
            <div>
              <h2>{program.name}</h2>
              <p>{program.summary}</p>
              <span className="ws-table-secondary">정책 v{program.policyVersion} · {formatDate(program.updatedAt)}</span>
            </div>
            <div className="ws-row-actions">
              <ProgramBadge status={program.status} />
              {program.status !== "draft" && <Link className="ws-button ws-button-small" href={`/programs/${program.slug}`}>
                공개 화면 <ArrowUpRight size={14} aria-hidden />
              </Link>}
              <button type="button" className="ws-button ws-button-small" onClick={() => {
                setEditing(program);
                setSaved(false);
              }}>편집<span className="ws-sr-only"> · {program.name}</span></button>
            </div>
          </li>)}
        </ul>}
      </section>}
    </>
  );
}

function ProgramForm({ program, onCancel, onSave }: {
  program?: Program;
  onCancel: () => void;
  onSave: () => void;
}) {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");
  const [rewards, setRewards] = useState<RewardFields>(() => rewardFields(program?.rewardSchedule ?? emptyRewardSchedule));

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;

    const fields = new FormData(event.currentTarget);
    const value = (key: string) => String(fields.get(key) ?? "").trim();
    const scope = Array.from(new Set(value("scope").split(/\r?\n/).map((item) => item.trim()).filter(Boolean)));
    if (scope.length === 0) {
      setNotice("제보 대상 자산을 한 개 이상 입력해 주세요.");
      return;
    }
    const rewardSchedule = { ...emptyRewardSchedule };
    for (const { key, label } of severityBands) {
      const { min, max } = rewards[key];
      if (min === "" && max === "") continue;
      if (min === "" || max === "" || Number(min) > Number(max)) {
        setNotice(`${label} 보상의 최저 금액과 최고 금액을 확인해 주세요.`);
        return;
      }
      rewardSchedule[key] = { min: Number(min), max: Number(max) };
    }
    setSaving(true);
    setNotice("");
    const payload = {
      name: value("name"),
      slug: program?.slug ?? value("slug"),
      summary: value("summary"),
      policy: value("policy"),
      scope,
      status: value("status"),
      rewardSchedule,
    };

    try {
      if (program) await send(`/api/programs/${encodeURIComponent(program.slug)}`, "PATCH", payload);
      else await send("/api/programs", "POST", payload);
      onSave();
    } catch (error) {
      setNotice(describeError(error));
      setSaving(false);
    }
  }

  return (
    <section className="ws-panel ws-section ws-narrow" aria-label={program ? "프로그램 편집" : "프로그램 생성"}>
      <h2>{program ? "프로그램 편집" : "새 프로그램"}</h2>
      <form className="ws-form" onSubmit={submit}>
        <div className="ws-field-grid">
          <label className="ws-field">
            <span>프로그램 이름</span>
            <input name="name" required minLength={2} maxLength={100} defaultValue={program?.name} />
          </label>
          <label className="ws-field">
            <span>프로그램 주소</span>
            <input name="slug" required autoCapitalize="none" spellCheck={false} readOnly={Boolean(program)}
              minLength={2} maxLength={80} pattern="[a-z0-9]+(?:-[a-z0-9]+)*" defaultValue={program?.slug}
              aria-describedby="program-slug-help" />
            <span className="ws-help" id="program-slug-help">
              {program ? `/programs/${program.slug}` : "영문 소문자, 숫자, 하이픈(-)을 사용하세요."}
            </span>
          </label>
        </div>
        <label className="ws-field">
          <span>공개 목록 소개</span>
          <textarea name="summary" required rows={2} minLength={2} maxLength={300} defaultValue={program?.summary} />
        </label>
        <label className="ws-field">
          <span>제보 대상 자산</span>
          <textarea name="scope" required rows={3} defaultValue={program?.scope.join("\n")} aria-describedby="program-scope-help" />
          <span className="ws-help" id="program-scope-help">제보를 받을 자산을 한 줄에 하나씩 적어 주세요.</span>
        </label>
        <label className="ws-field">
          <span>프로그램 정책</span>
          <textarea name="policy" required rows={10} minLength={2} maxLength={20000} defaultValue={program?.policy}
            placeholder="참여 요건, 제보 규칙, 범위 외 항목과 보상 조건을 적어 주세요." />
        </label>
        <fieldset className="ws-rewards">
          <legend>심각도별 보상 (원)</legend>
          <div className="ws-rewards-intro">
            <p className="ws-help">두 금액을 모두 비우면 공개 페이지에 ‘미정’으로 표시합니다.</p>
            <button type="button" className="ws-button ws-button-small"
              onClick={() => setRewards(rewardFields(exampleRewardSchedule))}>예시 금액 채우기</button>
          </div>
          {severityBands.map(({ key, label }) => <div key={key} className="ws-rewards-row">
            <SeverityBadge severity={key} />
            <label className="ws-field">
              <span className="ws-sr-only">{label} 최저 금액</span>
              <input type="number" inputMode="numeric" min={0} max={100000000} step={1} placeholder="최저 금액"
                value={rewards[key].min} onChange={(event) => setRewards((previous) => ({
                  ...previous, [key]: { ...previous[key], min: event.target.value },
                }))} />
            </label>
            <label className="ws-field">
              <span className="ws-sr-only">{label} 최고 금액</span>
              <input type="number" inputMode="numeric" min={0} max={100000000} step={1} placeholder="최고 금액"
                value={rewards[key].max} onChange={(event) => setRewards((previous) => ({
                  ...previous, [key]: { ...previous[key], max: event.target.value },
                }))} />
            </label>
          </div>)}
        </fieldset>
        <label className="ws-field">
          <span>접수 상태</span>
          <select name="status" defaultValue={program?.status ?? "draft"}>
            {Object.entries(programStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {notice && <ErrorBanner message={notice} />}
        <div className="ws-form-actions">
          <button type="button" className="ws-button" disabled={saving} onClick={onCancel}>취소</button>
          <button type="submit" className="ws-button ws-button-primary" disabled={saving}>
            {saving ? "저장 중…" : "프로그램 저장"}
          </button>
        </div>
      </form>
    </section>
  );
}

type RewardFields = Record<Severity, { min: string; max: string }>;

function rewardFields(rewards: RewardSchedule): RewardFields {
  return Object.fromEntries(severityBands.map(({ key }) => [
    key, { min: String(rewards[key]?.min ?? ""), max: String(rewards[key]?.max ?? "") },
  ])) as RewardFields;
}
