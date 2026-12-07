"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowUpRight, Banknote, Check, CircleDollarSign, ClipboardCheck } from "lucide-react";

import { describeError, send, useResource } from "./api";
import { canPay, formatDate, formatKrw, payoutStatuses, type Payout, type PayoutStatus } from "./models";
import { useWorkspaceUser } from "./shell";
import { EmptyState, ErrorBanner, LoadingState, PageTitle, Pagination, PayoutBadge } from "./ui";

export function PayoutQueue() {
  const user = useWorkspaceUser();
  if (!canPay(user.role)) {
    return <div className="ws-panel"><EmptyState title="보상 지급 화면을 열 수 없습니다"
      action={<Link href="/workspace" className="ws-button">제보 목록으로 돌아가기</Link>} /></div>;
  }

  return <PayoutList />;
}

function PayoutList() {
  const user = useWorkspaceUser();
  const [filter, setFilter] = useState<PayoutStatus | "">("");
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useResource<{ payouts: Payout[]; nextPage?: number | null }>(`/api/payouts?page=${page}`);
  const rows = data?.payouts ?? [];
  const matching = filter ? rows.filter((payout) => payout.status === filter) : rows;
  const waiting = rows.filter((payout) => payout.status === "proposed").length;
  const ready = rows.filter((payout) => payout.status === "approved").length;
  const paid = rows.filter((payout) => payout.status === "paid").length;

  return (
    <>
      <PageTitle title="보상 지급">승인한 담당자가 은행에서 송금한 뒤 지급 완료를 기록합니다.</PageTitle>
      <div className="ws-stats">
        <div className="ws-stat"><span className="ws-stat-icon"><CircleDollarSign size={19} aria-hidden /></span><span>승인 대기</span><strong>{data ? waiting : "—"}</strong></div>
        <div className="ws-stat"><span className="ws-stat-icon"><Banknote size={19} aria-hidden /></span><span>송금 대기</span><strong>{data ? ready : "—"}</strong></div>
        <div className="ws-stat"><span className="ws-stat-icon"><ClipboardCheck size={19} aria-hidden /></span><span>지급 완료</span><strong>{data ? paid : "—"}</strong></div>
      </div>
      <section className="ws-panel" aria-label="보상 목록">
        <div className="ws-toolbar">
          <span className="ws-toolbar-count">{data ? `${page > 1 || data.nextPage ? "이 페이지 " : ""}${matching.length}건` : "보상 목록"}</span>
          <label className="ws-select">
            <span className="ws-sr-only">지급 상태 필터</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value as PayoutStatus | "")}>
              <option value="">모든 상태</option>
              {Object.entries(payoutStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
        </div>
        {loading && <LoadingState />}
        {error && <ErrorBanner message={error} retry={reload} />}
        {data && matching.length === 0 && <EmptyState title={rows.length > 0
          ? "이 페이지에 해당 상태의 보상이 없습니다" : page > 1 ? "이 페이지에 보상이 없습니다" : "등록된 보상이 없습니다"} />}
        {matching.length > 0 && <ul className="ws-payout-list">
          {matching.map((payout) => <PayoutRow
            key={`${payout.id}:${payout.status}`}
            payout={payout}
            role={user.role}
            isApprover={payout.approvedById === user.id}
            reload={reload}
          />)}
        </ul>}
        {data && <Pagination page={page} nextPage={data.nextPage} onChange={setPage} />}
      </section>
    </>
  );
}

function PayoutRow({ payout, role, isApprover, reload }: {
  payout: Payout;
  role: string;
  isApprover: boolean;
  reload: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [action, setAction] = useState<"approve" | "reject" | "record_paid">();
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState("");
  const canManage = payout.status === "proposed" || (payout.status === "approved" && isApprover);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!action || busy || saved || !canManage) return;

    const fields = new FormData(event.currentTarget);
    const reference = String(fields.get("reference") ?? "").trim();
    setBusy(true);
    setError("");
    try {
      await send(`/api/payouts/${encodeURIComponent(payout.id)}`, "PATCH", {
        action,
        ...(action === "record_paid" && reference ? { reference } : {}),
      });
      setSaved(true);
      reload();
    } catch (error) {
      setError(describeError(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <li className="ws-payout-row">
      <div className="ws-payout-main">
        <div>
          {role === "admin"
            ? <Link className="ws-table-link" href={`/workspace/reports/${payout.reportId}`}>
              {payout.reportTitle} <ArrowUpRight size={14} aria-hidden />
            </Link>
            : <strong>{payout.reportTitle}</strong>}
          <span className="ws-table-secondary">{payout.recipientName} · {formatDate(payout.createdAt)}</span>
        </div>
        <strong className="ws-payout-amount">{formatKrw(payout.amount)}</strong>
        <PayoutBadge status={payout.status} />
        <button type="button" className="ws-button ws-button-small" aria-expanded={open}
          aria-controls={`payout-${payout.id}`} onClick={() => setOpen((previous) => !previous)}>
          {open ? "닫기" : "상세 보기"}
          <span className="ws-sr-only"> · {payout.reportTitle}</span>
        </button>
      </div>
      {open && <div id={`payout-${payout.id}`} className="ws-payout-detail">
        <dl className="ws-info">
          <div><dt>보상 근거</dt><dd>{payout.reason}</dd></div>
          {payout.approvedByName && <div><dt>승인 담당자</dt><dd>{payout.approvedByName}</dd></div>}
          {payout.approvedAt && <div><dt>승인 시각</dt><dd>{formatDate(payout.approvedAt, true)}</dd></div>}
          {payout.paidAt && <div><dt>지급 기록 시각</dt><dd>{formatDate(payout.paidAt, true)}</dd></div>}
          {payout.reference && <div><dt>이체 참조 번호</dt><dd>{payout.reference}</dd></div>}
        </dl>
        {payout.status === "approved" && !isApprover &&
          <p className="ws-help">승인한 담당자가 송금하고 지급 완료를 기록합니다.</p>}
        {canManage && !action && <div className="ws-form-actions">
          {payout.status === "proposed" ? <>
            <button type="button" className="ws-button" onClick={() => setAction("reject")}>반려</button>
            <button type="button" className="ws-button ws-button-primary" onClick={() => setAction("approve")}>승인</button>
          </> : <button type="button" className="ws-button ws-button-primary"
            onClick={() => setAction("record_paid")}>지급 완료 기록</button>}
        </div>}
        {canManage && action && <form className="ws-form ws-inline-form" onSubmit={submit}>
          {action === "approve" && <p>승인하면 이 건의 송금 담당자가 됩니다. 은행에서 송금한 뒤 지급 완료를 기록해 주세요.</p>}
          {action === "reject" && <p>이 보상 제안을 반려하시겠습니까?</p>}
          {action === "record_paid" && <>
            <label className="ws-checkbox">
              <input type="checkbox" required />
              은행에서 {payout.recipientName} 님에게 {formatKrw(payout.amount)}을 송금했습니다.
            </label>
            <label className="ws-field">
              <span>이체 참조 번호 (선택)</span>
              <input name="reference" maxLength={120} aria-describedby={`payout-reference-${payout.id}`} />
            </label>
            <p className="ws-help" id={`payout-reference-${payout.id}`}>계좌번호 대신 거래 내역을 찾을 때 쓰는 참조 번호를 입력해 주세요.</p>
          </>}
          {error && <ErrorBanner message={error} />}
          {saved && <p className="ws-help" role="status"><Check size={16} aria-hidden /> 저장했습니다.</p>}
          <div className="ws-form-actions">
            <button type="button" className="ws-button" disabled={busy || saved} onClick={() => {
              setError("");
              setAction(undefined);
            }}>취소</button>
            <button type="submit" className="ws-button ws-button-primary" disabled={busy || saved}>
              {busy ? "저장 중…" : action === "approve" ? "보상 승인" : action === "reject" ? "보상 반려" : "지급 완료 저장"}
            </button>
          </div>
        </form>}
      </div>}
    </li>
  );
}
