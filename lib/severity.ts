export const severityBands = [
  { key: "info", label: "Info", min: 0, max: 19, description: "직접적인 피해가 확인되지 않았으나 검토할 만한 정보입니다." },
  { key: "low", label: "Low", min: 20, max: 39, description: "영향이나 발생 조건이 제한적인 문제입니다." },
  { key: "medium", label: "Medium", min: 40, max: 69, description: "일부 계정이나 서비스 기능에 의미 있는 영향을 줄 수 있습니다." },
  { key: "high", label: "High", min: 70, max: 89, description: "중요한 데이터나 계정, 서비스 운영에 큰 피해를 줄 수 있습니다." },
  { key: "critical", label: "Critical", min: 90, max: 100, description: "많은 사용자나 핵심 시스템에 즉각적이고 광범위한 피해를 줄 수 있습니다." },
] as const;

export type Severity = typeof severityBands[number]["key"];
export type RewardSchedule = Record<Severity, { min: number; max: number } | null>;

export function severityForScore(score: number): Severity | null {
  if (!Number.isInteger(score)) return null;
  return severityBands.find((band) => score >= band.min && score <= band.max)?.key ?? null;
}

export const emptyRewardSchedule: RewardSchedule = {
  info: null, low: null, medium: null, high: null, critical: null,
};

export const exampleRewardSchedule: RewardSchedule = {
  info: { min: 0, max: 0 },
  low: { min: 100_000, max: 300_000 },
  medium: { min: 500_000, max: 1_500_000 },
  high: { min: 1_700_000, max: 3_000_000 },
  critical: { min: 3_000_000, max: 4_000_000 },
};
