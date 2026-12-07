"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, ArrowUpRight, ClipboardCheck, Paperclip, Send } from "lucide-react";

import { cvssBaseScore, cvssMetrics, cvssVector, type CvssSelection } from "@/lib/cvss";
import { severityForScore } from "@/lib/severity";
import { describeError, send, useResource } from "./api";
import { formatRewardBand, type Program } from "./models";
import { useWorkspaceUser } from "./shell";
import { EmptyState, ErrorBanner, LoadingState, PageTitle, SeverityBadge } from "./ui";

export function ReportComposer({ initialProgram }: { initialProgram?: string }) {
  const user = useWorkspaceUser();
  if (user.role !== "researcher") {
    return <div className="ws-panel"><EmptyState title="연구자 계정으로 제보할 수 있습니다"
      action={<Link className="ws-button" href="/workspace">작업 공간으로 돌아가기</Link>} /></div>;
  }
  return <ComposerForm initialProgram={initialProgram} />;
}

function ComposerForm({ initialProgram }: { initialProgram?: string }) {
  const router = useRouter();
  const programs = useResource<{ programs: Program[] }>("/api/programs");
  const [selection, setSelection] = useState<string>();
  const [metrics, setMetrics] = useState<CvssSelection>({});
  const [selfRationale, setSelfRationale] = useState("");
  const [notice, setNotice] = useState("");
  const [saving, setSaving] = useState(false);
  const openPrograms = programs.data?.programs.filter((program) => program.status === "open") ?? [];
  const selected = selection === undefined
    ? openPrograms.find((program) => program.slug === initialProgram)
      ?? (openPrograms.length === 1 ? openPrograms[0] : undefined)
    : openPrograms.find((program) => program.slug === selection);
  const vector = cvssVector(metrics);
  const score = vector ? cvssBaseScore(vector) : null;
  const programPoints = score === null ? null : Math.round(score * 10);
  const severity = programPoints === null ? null : severityForScore(programPoints);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving || !selected) return;
    if (!vector) {
      setNotice("CVSS 기본 항목 8개를 모두 선택해 주세요.");
      return;
    }
    const rationale = selfRationale.trim();
    setSaving(true);
    setNotice("");

    const fields = new FormData(event.currentTarget);
    try {
      const { report } = await send<{ report: { id: string } }>("/api/reports", "POST", {
        programSlug: selected.slug,
        title: String(fields.get("title") ?? "").trim(),
        body: String(fields.get("body") ?? "").trim(),
        asset: String(fields.get("asset") ?? ""),
        selfVector: vector,
        ...(rationale ? { selfRationale: rationale } : {}),
      });
      router.push(`/workspace/reports/${report.id}`);
    } catch (error) {
      setNotice(describeError(error));
      setSaving(false);
    }
  }

  return (
    <div className="ws-narrow">
      <Link className="ws-back" href="/workspace"><ArrowLeft size={15} aria-hidden /> 내 제보</Link>
      <PageTitle title="새 제보">발견한 문제와 영향을 운영진에게 알려 주세요.</PageTitle>
      <section className="ws-panel ws-section" aria-label="제보 양식">
        {programs.loading && <LoadingState />}
        {programs.error && <ErrorBanner message={programs.error} retry={programs.reload} />}
        {programs.data && openPrograms.length === 0 && <EmptyState
          title="현재 제보를 받는 프로그램이 없습니다"
          action={<Link href="/programs" className="ws-button">프로그램 보기</Link>}
        />}
        {openPrograms.length > 0 && <form className="ws-form" onSubmit={submit}>
          <div className="ws-field-grid">
            <label className="ws-field">
              <span>프로그램</span>
              <select value={selected?.slug ?? ""} onChange={(event) => setSelection(event.target.value)} required>
                <option value="">프로그램 선택</option>
                {openPrograms.map((program) => <option key={program.id} value={program.slug}>{program.name}</option>)}
              </select>
            </label>
            <label className="ws-field">
              <span>대상 자산</span>
              <select key={selected?.id ?? "none"} name="asset" required disabled={!selected}>
                <option value="">자산 선택</option>
                {selected?.scope.map((asset) => <option key={asset} value={asset}>{asset}</option>)}
              </select>
            </label>
          </div>
          {selected && <Link className="ws-inline-link" href={`/programs/${selected.slug}`}>
            {selected.name} 정책과 범위 보기 <ArrowUpRight size={14} aria-hidden />
          </Link>}
          <label className="ws-field">
            <span>제목</span>
            <input name="title" placeholder="문제가 발생한 기능과 발견한 문제" required minLength={4} maxLength={160} />
          </label>
          <label className="ws-field">
            <span>제보 내용</span>
            <textarea name="body" rows={10} required minLength={10} maxLength={20000}
              aria-describedby="report-body-tip"
              placeholder={"무슨 일이 발생했는지 적어 주세요.\n영향을 받는 대상과 확인에 필요한 상황도 알려 주세요."} />
          </label>
          <p className="ws-help" id="report-body-tip">비밀번호, API 키, 불필요한 개인정보는 가려 주세요.</p>
          <section className="ws-assessment" aria-labelledby="report-assessment-title">
            <div className="ws-assessment-heading">
              <h2 id="report-assessment-title"><ClipboardCheck size={17} aria-hidden /> CVSS 3.1 자체 평가</h2>
              <small>{Object.keys(metrics).length}/8 선택</small>
            </div>
            <div className="ws-assessment-body">
              <p className="ws-help">문제가 발생하는 조건과 영향을 각각 선택해 주세요. 최종 심각도와 보상은 운영진이 결정합니다.</p>
              <div className="ws-cvss-groups">
                {cvssMetrics.map(({ key, label, options }) => <fieldset key={key} className="ws-cvss-group">
                  <legend>{label} <small>{key}</small></legend>
                  <div className="ws-cvss-options">
                    {options.map(({ value, label: optionLabel }) => <label className="ws-cvss-option" key={value}>
                      <input type="radio" name={`cvss-${key}`} value={value} required checked={metrics[key] === value}
                        onChange={() => setMetrics((previous) => ({ ...previous, [key]: value }))} />
                      <span>{optionLabel}</span>
                    </label>)}
                  </div>
                </fieldset>)}
              </div>
              <div className="ws-assessment-preview" aria-live="polite">
                {severity && score !== null
                  ? <>
                    <strong>{score.toFixed(1)}<small> / 10</small></strong>
                    <span>{programPoints}/100점</span>
                    <SeverityBadge severity={severity} />
                    {selected && <span>보상표 {formatRewardBand(selected.rewardSchedule?.[severity])}</span>}
                  </>
                  : <span className="ws-muted">기본 항목 8개를 선택하면 점수가 표시됩니다.</span>}
              </div>
              <label className="ws-field">
                <span>평가 근거 (선택)</span>
                <textarea rows={3} maxLength={2000} value={selfRationale}
                  onChange={(event) => setSelfRationale(event.target.value)}
                  placeholder="어떤 사용자나 기능에 어떤 영향이 있는지 적어 주세요." />
              </label>
            </div>
          </section>
          <p className="ws-help"><Paperclip size={15} aria-hidden /> 스크린샷은 제보를 제출한 뒤 첨부할 수 있습니다.</p>
          {notice && <ErrorBanner message={notice} />}
          <div className="ws-form-actions">
            <Link className="ws-button" href="/workspace">취소</Link>
            <button className="ws-button ws-button-primary" type="submit" disabled={saving || !selected}>
              <Send size={16} aria-hidden />
              {saving ? "제출 중…" : "제보 제출"}
            </button>
          </div>
        </form>}
      </section>
    </div>
  );
}
