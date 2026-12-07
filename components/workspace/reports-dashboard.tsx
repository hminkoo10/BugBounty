"use client";

import { useState } from "react";
import Link from "next/link";
import { ArrowUpRight, ClipboardCheck, Clock3, FileText, Plus, Search } from "lucide-react";

import { useResource } from "./api";
import { canTriage, formatDate, reportStatuses, type ReportStatus, type ReportSummary } from "./models";
import { PayoutQueue } from "./payout-queue";
import { useWorkspaceUser } from "./shell";
import { EmptyState, ErrorBanner, LoadingState, PageTitle, Pagination, ReportBadge, SeverityBadge } from "./ui";

export function ReportsDashboard() {
  const user = useWorkspaceUser();
  return user.role === "finance" ? <PayoutQueue /> : <ReportList />;
}

function ReportList() {
  const user = useWorkspaceUser();
  const staff = canTriage(user.role);
  const [page, setPage] = useState(1);
  const { data, error, loading, reload } = useResource<{ reports: ReportSummary[]; nextPage?: number | null }>(
    `/api/reports?page=${page}`,
  );
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<ReportStatus | "">("");
  const rows = data?.reports ?? [];
  const term = query.trim().toLocaleLowerCase("ko-KR");
  const filtered = rows.filter((report) => {
    const text = [report.title, report.id, report.programName, report.reporterName]
      .filter(Boolean).join(" ").toLocaleLowerCase("ko-KR");
    return (!status || status === report.status) && (!term || text.includes(term));
  });
  const needsAttention = rows.filter(({ status }) => staff
    ? status === "submitted" || status === "in_review"
    : status === "needs_info").length;
  const resolved = rows.filter(({ status }) => status === "resolved").length;

  return (
    <>
      <PageTitle
        title={staff ? "제보 목록" : "내 제보"}
        actions={!staff && <Link href="/workspace/new" className="ws-button ws-button-primary">
          <Plus size={18} aria-hidden /> 새 제보
        </Link>}>
        {staff ? "접수된 제보를 검토하고 담당자와 처리 상태를 관리하세요." : "제출한 제보의 처리 상태와 답변을 확인하세요."}
      </PageTitle>
      <div className="ws-stats">
        <div className="ws-stat"><span className="ws-stat-icon"><FileText size={19} aria-hidden /></span><span>{page > 1 || data?.nextPage ? "이 페이지 제보" : "전체 제보"}</span><strong>{data ? rows.length : "—"}</strong></div>
        <div className="ws-stat"><span className="ws-stat-icon"><Clock3 size={19} aria-hidden /></span><span>{staff ? "접수·검토 중" : "보완 요청"}</span><strong>{data ? needsAttention : "—"}</strong></div>
        <div className="ws-stat"><span className="ws-stat-icon"><ClipboardCheck size={19} aria-hidden /></span><span>수정 완료</span><strong>{data ? resolved : "—"}</strong></div>
      </div>
      <section className="ws-panel" aria-label="제보 목록">
        <div className="ws-toolbar">
          <span className="ws-toolbar-count">{data ? `${page > 1 || data.nextPage ? "이 페이지 " : ""}${filtered.length}건` : "제보"}</span>
          <div className="ws-filters">
            <label className="ws-search">
              <Search size={16} aria-hidden />
              <span className="ws-sr-only">제보 검색</span>
              <input type="search" placeholder="제목 또는 프로그램 검색" value={query}
                onChange={(event) => setQuery(event.target.value)} />
            </label>
            <label className="ws-select">
              <span className="ws-sr-only">상태 필터</span>
              <select value={status} onChange={(event) => setStatus(event.target.value as ReportStatus | "")}>
                <option value="">모든 상태</option>
                {Object.entries(reportStatuses).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              </select>
            </label>
          </div>
        </div>
        {loading && <LoadingState />}
        {error && <ErrorBanner message={error} retry={reload} />}
        {data && filtered.length === 0 && <EmptyState
          title={rows.length > 0 ? "이 페이지에서 조건에 맞는 제보가 없습니다" : page > 1 ? "이 페이지에 제보가 없습니다" : "아직 접수된 제보가 없습니다"}
          detail={rows.length > 0 ? "검색어나 상태를 바꿔 보세요." : staff || page > 1 ? undefined : "프로그램 범위를 확인하고 첫 제보를 제출할 수 있습니다."}
          action={rows.length === 0 && page === 1 && !staff && <Link href="/programs" className="ws-button">공개 프로그램 보기</Link>}
        />}
        {filtered.length > 0 && <div className="ws-table-wrap">
          <table className="ws-table">
            <thead><tr>
              <th scope="col">제보</th>
              <th scope="col">상태</th>
              <th scope="col">심각도</th>
              {staff && <th scope="col">담당자</th>}
              <th scope="col">최근 변경</th>
            </tr></thead>
            <tbody>
              {filtered.map((report) => <tr key={report.id}>
                <td data-label="제보">
                  <Link className="ws-table-link" href={`/workspace/reports/${report.id}`}>
                    {report.title} <ArrowUpRight size={14} aria-hidden />
                  </Link>
                  <span className="ws-table-secondary">{report.programName}{staff && report.reporterName ? ` · ${report.reporterName}` : ""}</span>
                </td>
                <td data-label="상태"><ReportBadge status={report.status} /></td>
                <td data-label="심각도"><SeverityBadge severity={report.severity} /></td>
                {staff && <td data-label="담당자">{report.assigneeName || <span className="ws-muted">미배정</span>}</td>}
                <td data-label="최근 변경"><time dateTime={report.updatedAt}>{formatDate(report.updatedAt)}</time></td>
              </tr>)}
            </tbody>
          </table>
        </div>}
        {data && <Pagination page={page} nextPage={data.nextPage} onChange={setPage} />}
      </section>
    </>
  );
}
