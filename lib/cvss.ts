export const cvssMetrics = [
  { key: "AV", label: "접근 경로", options: [
    { value: "N", label: "네트워크" }, { value: "A", label: "인접 네트워크" },
    { value: "L", label: "로컬" }, { value: "P", label: "물리 접근" },
  ] },
  { key: "AC", label: "공격 복잡도", options: [
    { value: "L", label: "추가 조건 없음" }, { value: "H", label: "추가 조건 필요" },
  ] },
  { key: "PR", label: "필요한 권한", options: [
    { value: "N", label: "없음" }, { value: "L", label: "일반 사용자" }, { value: "H", label: "높은 권한" },
  ] },
  { key: "UI", label: "사용자 상호 작용", options: [
    { value: "N", label: "없음" }, { value: "R", label: "사용자 행동 필요" },
  ] },
  { key: "S", label: "영향 범위", options: [
    { value: "U", label: "같은 보안 권한 범위" }, { value: "C", label: "다른 보안 권한 범위" },
  ] },
  { key: "C", label: "기밀성", options: [
    { value: "H", label: "높음" }, { value: "L", label: "낮음" }, { value: "N", label: "없음" },
  ] },
  { key: "I", label: "무결성", options: [
    { value: "H", label: "높음" }, { value: "L", label: "낮음" }, { value: "N", label: "없음" },
  ] },
  { key: "A", label: "가용성", options: [
    { value: "H", label: "높음" }, { value: "L", label: "낮음" }, { value: "N", label: "없음" },
  ] },
] as const;

export type CvssMetric = typeof cvssMetrics[number]["key"];
export type CvssSelection = Partial<Record<CvssMetric, string>>;

export function cvssVector(selection: CvssSelection): string | null {
  const parts = ["CVSS:3.1"];
  for (const metric of cvssMetrics) {
    const value = selection[metric.key];
    if (!metric.options.some((option) => option.value === value)) return null;
    parts.push(`${metric.key}:${value}`);
  }
  return parts.join("/");
}

export function parseCvssVector(vector: string): Record<CvssMetric, string> | null {
  const [version, ...parts] = vector.split("/");
  if (version !== "CVSS:3.1" || parts.length !== cvssMetrics.length) return null;
  const selection: CvssSelection = {};
  for (const part of parts) {
    const [key, value, ...extra] = part.split(":");
    const metric = cvssMetrics.find((item) => item.key === key);
    if (!metric || extra.length || Object.hasOwn(selection, metric.key) ||
        !metric.options.some((option) => option.value === value)) return null;
    selection[metric.key] = value;
  }
  return selection as Record<CvssMetric, string>;
}

const attackVector: Record<string, number> = { N: 0.85, A: 0.62, L: 0.55, P: 0.2 };
const attackComplexity: Record<string, number> = { L: 0.77, H: 0.44 };
const unchangedPrivileges: Record<string, number> = { N: 0.85, L: 0.62, H: 0.27 };
const changedPrivileges: Record<string, number> = { N: 0.85, L: 0.68, H: 0.50 };
const interaction: Record<string, number> = { N: 0.85, R: 0.62 };
const consequence: Record<string, number> = { H: 0.56, L: 0.22, N: 0 };

export function cvssBaseScore(vector: string): number | null {
  const metrics = parseCvssVector(vector);
  if (!metrics) return null;

  const changed = metrics.S === "C";
  const iss = 1 - (1 - consequence[metrics.C]) * (1 - consequence[metrics.I]) * (1 - consequence[metrics.A]);
  const impact = changed ? 7.52 * (iss - 0.029) - 3.25 * (iss - 0.02) ** 15 : 6.42 * iss;
  if (impact <= 0) return 0;

  const privileges = changed ? changedPrivileges : unchangedPrivileges;
  const exploitability = 8.22 * attackVector[metrics.AV] * attackComplexity[metrics.AC] *
    privileges[metrics.PR] * interaction[metrics.UI];
  const raw = Math.min((impact + exploitability) * (changed ? 1.08 : 1), 10);

  // FIRST CVSS 3.1 Appendix A uses integer arithmetic to avoid rounding IEEE 754 noise up.
  return Math.ceil(Math.round(raw * 100_000) / 10_000) / 10;
}
