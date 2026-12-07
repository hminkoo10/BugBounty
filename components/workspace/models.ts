export type WorkspaceRole = "researcher" | "triage" | "finance" | "admin";

export type WorkspaceUser = {
  id: string;
  email: string;
  displayName: string;
  role: WorkspaceRole;
  emailVerified: boolean;
};

export type ManagedUser = WorkspaceUser & {
  suspended: boolean;
  suspendedReason: string | null;
  suspendedAt: string | null;
  createdAt: string;
  reportCount: number;
  isSelf: boolean;
};

export const roleLabels: Record<WorkspaceRole, string> = {
  researcher: "연구자",
  triage: "검토 담당자",
  finance: "지급 담당자",
  admin: "관리자",
};

export const reportStatuses = {
  submitted: "접수",
  in_review: "검토 중",
  needs_info: "보완 요청",
  accepted: "유효",
  resolved: "수정 완료",
  closed: "종결",
  duplicate: "중복",
  out_of_scope: "범위 외",
} as const;

export type ReportStatus = keyof typeof reportStatuses;

export const severities = {
  info: "정보",
  low: "낮음",
  medium: "보통",
  high: "높음",
  critical: "매우 높음",
} as const;

export type Severity = keyof typeof severities;
export type RewardSchedule = Record<Severity, { min: number; max: number } | null>;

export const programStatuses = {
  draft: "초안",
  open: "접수 중",
  closed: "접수 종료",
} as const;

export type ProgramStatus = keyof typeof programStatuses;

export type Program = {
  id: string;
  slug: string;
  name: string;
  summary: string;
  policy: string;
  scope: string[];
  status: ProgramStatus;
  policyVersion: number;
  updatedAt: string;
  rewardSchedule: RewardSchedule;
};

export type ReportSummary = {
  id: string;
  title: string;
  programName: string;
  status: ReportStatus;
  severity: Severity | null;
  updatedAt: string;
  createdAt: string;
  reporterName: string;
  assigneeName: string | null;
};

export const payoutStatuses = {
  proposed: "승인 대기",
  approved: "송금 대기",
  paid: "지급 완료",
  rejected: "반려",
} as const;

export type PayoutStatus = keyof typeof payoutStatuses;

export type ReportPayout = {
  id: string;
  amount: number;
  status: PayoutStatus;
  reason: string;
};

export type Payout = ReportPayout & {
  reportId: string;
  reportTitle: string;
  recipientName: string;
  reference: string | null;
  approvedById: string | null;
  approvedByName: string | null;
  approvedAt: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ReportComment = {
  id: string;
  authorName: string;
  body: string;
  internal: boolean;
  fromStaff: boolean;
  createdAt: string;
};

export type ReportAttachment = {
  id: string;
  name: string;
  contentType: string;
  size: number;
};

export type ReportDetail = {
  report: ReportSummary & {
    body: string;
    asset: string;
    policyVersion: number;
    assigneeId: string | null;
    allowedStatuses: ReportStatus[];
    selfScore: number | null;
    selfSeverity: Severity | null;
    selfRationale: string | null;
    selfVector: string | null;
    selfCvss: number | null;
    rewardSchedule: RewardSchedule;
  };
  comments: ReportComment[];
  attachments: ReportAttachment[];
  payout: ReportPayout | null;
};

const dateOptions: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "short",
  day: "numeric",
  timeZone: "Asia/Seoul",
};

const shortDate = new Intl.DateTimeFormat("ko-KR", dateOptions);
const fullDate = new Intl.DateTimeFormat("ko-KR", {
  ...dateOptions,
  hour: "numeric",
  minute: "numeric",
});
const krw = new Intl.NumberFormat("ko-KR");

export function formatDate(value: string, withTime = false) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : (withTime ? fullDate : shortDate).format(date);
}

export function formatKrw(amount: number) {
  return `${krw.format(amount)}원`;
}

export function formatRewardBand(band: RewardSchedule[Severity] | undefined) {
  if (!band) return "미정";
  return band.min === band.max ? formatKrw(band.min) : `${formatKrw(band.min)}–${formatKrw(band.max)}`;
}

export function formatSize(bytes: number) {
  return bytes < 1024 ? `${bytes} B` : bytes < 1048576
    ? `${Math.round(bytes / 1024)} KB`
    : `${(bytes / 1048576).toFixed(1)} MB`;
}

export function canTriage(role: WorkspaceRole) {
  return role === "triage" || role === "admin";
}

export function canPay(role: WorkspaceRole) {
  return role === "finance" || role === "admin";
}
