"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowDownToLine, ArrowLeft, CircleDollarSign, FileImage, LockKeyhole, MessageSquare, Paperclip, UserRoundCheck } from "lucide-react";

import { ApiError, describeError, request, send, useResource } from "./api";
import { canTriage, formatDate, formatKrw, formatSize, reportStatuses, severities, type ReportDetail } from "./models";
import { useWorkspaceUser } from "./shell";
import { EmptyState, ErrorBanner, LoadingState, PageTitle, PayoutBadge, ReportBadge, SeverityBadge } from "./ui";

export function ReportView({ id }: { id: string }) {
  const user = useWorkspaceUser();
  if (user.role === "finance") {
    return <div className="ws-panel"><EmptyState title="지급 화면에서 보상을 확인해 주세요"
      action={<Link href="/workspace/payouts" className="ws-button">보상 지급</Link>} /></div>;
  }

  return <ReportContent id={id} />;
}

function ReportContent({ id }: { id: string }) {
  const user = useWorkspaceUser();
  const baseUrl = `/api/reports/${encodeURIComponent(id)}`;
  const { data, error, loading, reload } = useResource<ReportDetail>(baseUrl);
  const staff = canTriage(user.role);

  return (
    <>
      <Link className="ws-back" href="/workspace"><ArrowLeft size={15} aria-hidden /> 제보 목록</Link>
      {loading && <div className="ws-panel"><LoadingState /></div>}
      {error && <ErrorBanner message={error} retry={reload} />}
      {data && <>
        <PageTitle title={data.report.title} actions={<ReportBadge status={data.report.status} />}>
          {data.report.programName} · {formatDate(data.report.createdAt, true)} 접수
        </PageTitle>
        <div className="ws-detail-grid">
          <div className="ws-detail-main">
            <section className="ws-panel ws-section">
              <h2>제보 내용</h2>
              <p className="ws-text-body">{data.report.body}</p>
              {(data.report.selfScore != null || data.report.selfRationale) && <div className="ws-self-result">
                <h3>제보자 자체 평가</h3>
                {data.report.selfScore != null && <p className="ws-self-score">
                  {data.report.selfCvss != null && <strong>CVSS {Number(data.report.selfCvss).toFixed(1)}/10</strong>}
                  <span>{data.report.selfScore}/100점</span>
                  <SeverityBadge severity={data.report.selfSeverity} />
                </p>}
                {data.report.selfVector && <code className="ws-cvss-vector">{data.report.selfVector}</code>}
                {data.report.selfRationale && <p className="ws-text-body">{data.report.selfRationale}</p>}
              </div>}
            </section>
            <Attachments baseUrl={baseUrl} report={data} onSave={reload} />
            <Comments baseUrl={baseUrl} report={data} staff={staff} onSave={reload} />
          </div>
          <aside className="ws-detail-side">
            <section className="ws-panel ws-section">
              <h2>제보 정보</h2>
              <dl className="ws-info">
                <div><dt>대상 자산</dt><dd>{data.report.asset}</dd></div>
                <div><dt>정책 버전</dt><dd>{data.report.policyVersion}</dd></div>
                <div><dt>운영진 심각도</dt><dd><SeverityBadge severity={data.report.severity} /></dd></div>
                {staff && <>
                  <div><dt>제보자</dt><dd>{data.report.reporterName}</dd></div>
                  <div><dt>담당자</dt><dd>{data.report.assigneeName || "미배정"}</dd></div>
                </>}
              </dl>
            </section>
            {staff && <ReviewForm baseUrl={baseUrl} report={data} onSave={reload} key={
              `${data.report.id}:${data.report.status}:${data.report.severity}:${data.report.assigneeId}`
            } />}
            {(data.payout || (staff && ["accepted", "resolved"].includes(data.report.status))) &&
              <RewardForm baseUrl={baseUrl} report={data} staff={staff} onSave={reload} />}
          </aside>
        </div>
      </>}
    </>
  );
}

function useUpdate(onSave: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState(false);

  async function update(operation: () => Promise<unknown>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setSaved(false);
    try {
      await operation();
      setSaved(true);
      onSave();
    } catch (error) {
      setError(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  return { busy, error, saved, update };
}

type SectionProps = { baseUrl: string; report: ReportDetail; onSave: () => void };

function Comments({ baseUrl, report, staff, onSave }: SectionProps & { staff: boolean }) {
  const update = useUpdate(onSave);
  const [visibility, setVisibility] = useState("public");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    void update.update(async () => {
      await send(`${baseUrl}/comments`, "POST", {
        body: String(fields.get("body") ?? "").trim(),
        internal: staff && visibility === "internal",
      });
      form.reset();
    });
  }

  return (
    <section className="ws-panel ws-section">
      <h2><MessageSquare size={18} aria-hidden /> 대화</h2>
      {report.comments.length === 0
        ? <p className="ws-muted">아직 답변이 없습니다.</p>
        : <ol className="ws-comments">
          {report.comments.map((comment) => <li key={comment.id} className="ws-comment" data-internal={comment.internal}>
            <div className="ws-comment-header">
              <strong>{comment.authorName}</strong>
              <time dateTime={comment.createdAt}>{formatDate(comment.createdAt, true)}</time>
              {comment.internal && <span className="ws-badge" data-status="internal">
                <LockKeyhole size={12} aria-hidden /> 내부 메모
              </span>}
            </div>
            <p className="ws-text-body">{comment.body}</p>
          </li>)}
        </ol>}
      <form className="ws-form ws-inline-form" onSubmit={submit}>
        {staff && <label className="ws-field">
          <span>공개 범위</span>
          <select value={visibility} onChange={(event) => setVisibility(event.target.value)}>
            <option value="public">제보자와 운영진</option>
            <option value="internal">운영진만</option>
          </select>
        </label>}
        <label className="ws-field">
          <span>{staff && visibility === "internal" ? "내부 메모" : "답변"}</span>
          <textarea name="body" rows={4} required maxLength={8000}
            placeholder={staff && visibility === "internal" ? "운영진에게 남길 내용을 적어 주세요." : "추가로 알려 줄 내용을 적어 주세요."} />
        </label>
        {update.error && <ErrorBanner message={update.error} />}
        {update.saved && <p className="ws-help" role="status">등록했습니다.</p>}
        <div className="ws-form-actions">
          <button type="submit" className="ws-button ws-button-primary" disabled={update.busy}>
            {update.busy ? "등록 중…" : staff && visibility === "internal" ? "내부 메모 등록" : "답변 등록"}
          </button>
        </div>
      </form>
    </section>
  );
}

function Attachments({ baseUrl, report, onSave }: SectionProps) {
  const update = useUpdate(onSave);

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const file = fields.get("file");
    void update.update(async () => {
      if (!(file instanceof File) || !file.size) throw new ApiError("첨부할 파일을 선택해 주세요.", 400);
      if (file.size > 5 * 1024 * 1024) throw new ApiError("파일은 5MB 이하여야 합니다.", 413);
      await request(`${baseUrl}/attachments`, { method: "POST", body: fields });
      form.reset();
    });
  }

  return (
    <section className="ws-panel ws-section">
      <h2><Paperclip size={18} aria-hidden /> 첨부 파일</h2>
      {report.attachments.length > 0 && <ul className="ws-attachments">
        {report.attachments.map((file) => <li key={file.id}>
          <FileImage size={17} aria-hidden />
          <a href={`${baseUrl}/attachments/${encodeURIComponent(file.id)}`} download={file.name}>
            {file.name}
          </a>
          <span className="ws-muted">{formatSize(file.size)}</span>
          <ArrowDownToLine size={16} aria-hidden />
        </li>)}
      </ul>}
      {report.attachments.length < 8
        ? <form className="ws-form" onSubmit={submit}>
          <label className="ws-field">
            <span className="ws-sr-only">첨부 파일 선택</span>
            <input type="file" name="file" accept="image/png,image/jpeg,image/webp" required aria-describedby="attachment-help" />
          </label>
          <p className="ws-help" id="attachment-help">PNG, JPEG, WebP 파일을 개당 5MB, 최대 8개까지 첨부할 수 있습니다.</p>
          {update.error && <ErrorBanner message={update.error} />}
          {update.saved && <p className="ws-help" role="status">첨부했습니다.</p>}
          <div className="ws-form-actions">
            <button className="ws-button" type="submit" disabled={update.busy}>{update.busy ? "첨부 중…" : "첨부 추가"}</button>
          </div>
        </form>
        : <p className="ws-help">첨부 파일을 8개 추가했습니다.</p>}
    </section>
  );
}

function ReviewForm({ baseUrl, report: { report }, onSave }: SectionProps) {
  const user = useWorkspaceUser();
  const update = useUpdate(onSave);
  const [status, setStatus] = useState(report.status);
  const [severity, setSeverity] = useState(report.severity ?? "");
  const [assignToSelf, setAssignToSelf] = useState(false);
  const changed = status !== report.status || severity !== (report.severity ?? "") || assignToSelf;
  const statuses = Array.from(new Set([report.status, ...(report.allowedStatuses ?? [])]));
  const requiresSeverity = status === "accepted" && !severity;

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!changed || requiresSeverity) return;
    void update.update(() => send(baseUrl, "PATCH", {
      ...(status !== report.status ? { status } : {}),
      ...(severity !== (report.severity ?? "") ? { severity: severity || null } : {}),
      ...(assignToSelf ? { assignToSelf: true } : {}),
    }));
  }

  return (
    <section className="ws-panel ws-section">
      <h2><UserRoundCheck size={18} aria-hidden /> 검토 관리</h2>
      <form className="ws-form" onSubmit={submit}>
        <label className="ws-field">
          <span>제보 상태</span>
          <select aria-label="제보 상태" value={status} onChange={(event) => setStatus(event.target.value as typeof status)}>
            {statuses.map((value) => <option key={value} value={value}>{reportStatuses[value]}</option>)}
          </select>
        </label>
        <label className="ws-field">
          <span>심각도</span>
          <select aria-label="심각도" value={severity} required={status === "accepted"} onChange={(event) => setSeverity(event.target.value as typeof severity)}>
            <option value="">미지정</option>
            {Object.entries(severities).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
        {report.assigneeId !== user.id && <label className="ws-checkbox">
          <input type="checkbox" checked={assignToSelf} onChange={(event) => setAssignToSelf(event.target.checked)} />
          이 제보를 내게 배정
        </label>}
        {update.error && <ErrorBanner message={update.error} />}
        {requiresSeverity && <p className="ws-help">유효한 제보로 처리하려면 심각도를 선택하세요.</p>}
        {update.saved && <p className="ws-help" role="status">검토 정보를 저장했습니다.</p>}
        <div className="ws-form-actions">
          <button className="ws-button ws-button-primary" type="submit" disabled={update.busy || !changed || requiresSeverity}>
            {update.busy ? "저장 중…" : "검토 정보 저장"}
          </button>
        </div>
      </form>
    </section>
  );
}

function RewardForm({ baseUrl, report: { payout, report }, staff, onSave }: SectionProps & { staff: boolean }) {
  const update = useUpdate(onSave);
  const canPropose = staff && ["accepted", "resolved"].includes(report.status) && (!payout || payout.status === "rejected");

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    void update.update(() => send(`${baseUrl}/payout`, "POST", {
      amount: Number(fields.get("amount")),
      reason: String(fields.get("reason") ?? "").trim(),
    }));
  }

  return (
    <section className="ws-panel ws-section">
      <h2><CircleDollarSign size={18} aria-hidden /> 보상</h2>
      {payout && <>
        <div className="ws-payout-summary"><strong>{formatKrw(payout.amount)}</strong><PayoutBadge status={payout.status} /></div>
        {payout.reason && <p className="ws-text-body ws-muted">{payout.reason}</p>}
      </>}
      {canPropose && <form className="ws-form" onSubmit={submit}>
        <label className="ws-field">
          <span>보상 금액 (원)</span>
          <input type="number" name="amount" required min={1} max={100000000} step={1} inputMode="numeric" />
        </label>
        <label className="ws-field">
          <span>보상 근거</span>
          <textarea name="reason" required minLength={2} maxLength={2000} rows={3} />
        </label>
        {update.error && <ErrorBanner message={update.error} />}
        {update.saved && <p className="ws-help" role="status">보상을 제안했습니다.</p>}
        <div className="ws-form-actions">
          <button className="ws-button ws-button-primary" type="submit" disabled={update.busy || update.saved}>
            {update.busy ? "등록 중…" : payout?.status === "rejected" ? "보상 다시 제안" : "보상 제안"}
          </button>
        </div>
      </form>}
    </section>
  );
}
