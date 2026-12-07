import type { ReactNode } from "react";
import { AlertCircle, Inbox } from "lucide-react";

import {
  payoutStatuses, programStatuses, reportStatuses, severities,
  type PayoutStatus, type ProgramStatus, type ReportStatus, type Severity,
} from "./models";

export function PageTitle({ title, children, actions }: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="ws-page-title">
      <div>
        <h1>{title}</h1>
        {children && <p>{children}</p>}
      </div>
      {actions && <div className="ws-page-actions">{actions}</div>}
    </header>
  );
}

export function EmptyState({ title, detail, action }: {
  title: string;
  detail?: string;
  action?: ReactNode;
}) {
  return (
    <div className="ws-empty">
      <span className="ws-empty-icon"><Inbox size={22} aria-hidden /></span>
      <h2>{title}</h2>
      {detail && <p>{detail}</p>}
      {action}
    </div>
  );
}

export function LoadingState() {
  return (
    <div className="ws-loading">
      <div className="ws-skeleton" aria-hidden="true">
        <span className="ws-skeleton-bar" />
        <span className="ws-skeleton-bar" />
        <span className="ws-skeleton-bar" />
        <span className="ws-skeleton-bar" />
      </div>
      <span className="ws-sr-only" role="status">불러오는 중…</span>
    </div>
  );
}

export function ErrorBanner({ message, retry }: { message: string; retry?: () => void }) {
  return (
    <div className="ws-banner ws-banner-error" role="alert">
      <AlertCircle size={18} aria-hidden />
      <span>{message}</span>
      {retry && <button type="button" className="ws-button ws-button-small" onClick={retry}>
        다시 시도
      </button>}
    </div>
  );
}

export function ReportBadge({ status }: { status: ReportStatus }) {
  return <span className="ws-badge" data-status={status}>{reportStatuses[status]}</span>;
}

export function SeverityBadge({ severity }: { severity: Severity | null }) {
  if (!severity) return <span className="ws-muted">미지정</span>;
  return <span className="ws-badge" data-status={severity}>{severities[severity]}</span>;
}

export function PayoutBadge({ status }: { status: PayoutStatus }) {
  return <span className="ws-badge" data-status={status}>{payoutStatuses[status]}</span>;
}

export function ProgramBadge({ status }: { status: ProgramStatus }) {
  return <span className="ws-badge" data-status={status}>{programStatuses[status]}</span>;
}

export function Pagination({ page, nextPage, onChange }: {
  page: number;
  nextPage?: number | null;
  onChange: (page: number) => void;
}) {
  if (page === 1 && !nextPage) return null;
  return <nav className="ws-pagination" aria-label="페이지 이동">
    <button type="button" className="ws-button ws-button-small" onClick={() => onChange(page - 1)} disabled={page === 1}>
      이전
    </button>
    <span className="ws-muted">{page}페이지</span>
    <button type="button" className="ws-button ws-button-small" onClick={() => nextPage && onChange(nextPage)} disabled={!nextPage}>
      다음
    </button>
  </nav>;
}
