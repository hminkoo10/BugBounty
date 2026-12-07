"use client";

import {
  ArrowLeft, ArrowUpRight, CircleAlert, FileText, FolderOpen, Search, ScanLine,
} from "lucide-react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { severityBands, type RewardSchedule, type Severity } from "@/lib/severity";

type Program = {
  id: string;
  slug: string;
  name: string;
  summary: string;
  policy: string;
  scope: string[];
  status: "open" | "closed";
  rewardSchedule: RewardSchedule;
  policyVersion: number;
  updatedAt: string;
};

type LoadResult<T> =
  | { state: "loading" }
  | { state: "ready"; value: T }
  | { state: "not-found" }
  | { state: "error" };

function usePublicData<T>(path: string) {
  const [result, setResult] = useState<LoadResult<T>>({ state: "loading" });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const abort = new AbortController();
    void (async () => {
      try {
        const response = await fetch(path, { cache: "no-store", signal: abort.signal });
        if (response.status === 404) {
          if (!abort.signal.aborted) setResult({ state: "not-found" });
          return;
        }
        if (!response.ok) throw new Error("Could not retrieve program");
        const value: T = await response.json();
        if (!abort.signal.aborted) setResult({ state: "ready", value });
      } catch {
        if (!abort.signal.aborted) setResult({ state: "error" });
      }
    })();
    return () => abort.abort();
  }, [path, attempt]);

  const retry = () => {
    setResult({ state: "loading" });
    setAttempt((number) => number + 1);
  };
  return { result, retry };
}

function StatusLabel({ status }: { status: Program["status"] }) {
  return <span className={`bb-program-status bb-program-status-${status}`}>{status === "open" ? "접수 중" : "접수 종료"}</span>;
}

function LoadMessage({ result, retry }: { result: LoadResult<unknown>; retry: () => void }) {
  if (result.state === "loading") {
    return (
      <div className="bb-program-loading">
        <p className="bb-sr" role="status">프로그램을 불러오고 있습니다.</p>
        <div className="bb-program-skeletons" aria-hidden="true">
          {[0, 1, 2].map((row) => (
            <div className="bb-program-row bb-program-skeleton" key={row}>
              <span className="bb-skeleton bb-skeleton-symbol" />
              <span className="bb-skeleton-copy"><span className="bb-skeleton bb-skeleton-title" /><span className="bb-skeleton bb-skeleton-summary" /></span>
              <span className="bb-skeleton bb-skeleton-badge" />
            </div>
          ))}
        </div>
      </div>
    );
  }
  if (result.state === "not-found") {
    return (
      <div className="bb-list-message">
        <span className="bb-empty-icon"><FolderOpen aria-hidden="true" size={22} /></span>
        <h1>프로그램을 찾을 수 없습니다.</h1>
        <Link className="bb-inline-link" href="/programs">프로그램 목록 <ArrowUpRight aria-hidden="true" size={16} /></Link>
      </div>
    );
  }
  return (
    <div className="bb-list-message bb-list-error">
      <CircleAlert aria-hidden="true" size={22} />
      <p role="alert">프로그램을 불러오지 못했습니다.</p>
      <button className="bb-button bb-button-outline" onClick={retry} type="button">다시 불러오기</button>
    </div>
  );
}

export function ProgramDirectory() {
  const { result, retry } = usePublicData<{ programs: Program[] }>("/api/programs");
  const [search, setSearch] = useState("");
  if (result.state !== "ready") return <LoadMessage result={result} retry={retry} />;
  const { programs } = result.value;
  if (programs.length === 0) {
    return (
      <div className="bb-list-message">
        <span className="bb-empty-icon"><FolderOpen aria-hidden="true" size={24} strokeWidth={1.6} /></span>
        <h2>현재 공개된 프로그램이 없습니다.</h2>
        <p>프로그램이 열리면 이곳에서 범위와 보상 기준을 확인할 수 있습니다.</p>
      </div>
    );
  }
  const term = search.trim().toLowerCase();
  const visible = programs.filter((program) =>
    [program.name, program.summary, ...program.scope].some((value) => value.toLowerCase().includes(term)),
  );
  return (
    <section aria-label="공개 프로그램 목록">
      <div className="bb-program-toolbar">
        <p role="status">프로그램 {visible.length}개</p>
        <label className="bb-search">
          <Search size={18} aria-hidden="true" />
          <span className="bb-sr">프로그램 검색</span>
          <input type="search" value={search} placeholder="프로그램 검색" onChange={(event) => setSearch(event.target.value)} />
        </label>
      </div>
      {visible.length > 0 ? (
        <ul className="bb-program-list">
          {visible.map((program) => (
            <li key={program.id}>
              <Link className="bb-program-row" href={`/programs/${encodeURIComponent(program.slug)}`}>
                <span className="bb-program-symbol"><ScanLine aria-hidden="true" size={25} strokeWidth={1.55} /></span>
                <span className="bb-program-name"><strong>{program.name}</strong><span>{program.summary}</span></span>
                <StatusLabel status={program.status} />
                <ArrowUpRight className="bb-program-arrow" size={21} aria-hidden="true" />
              </Link>
            </li>
          ))}
        </ul>
      ) : <div className="bb-list-message"><span className="bb-empty-icon"><Search aria-hidden="true" size={22} /></span><p>검색 조건에 맞는 프로그램이 없습니다.</p></div>}
    </section>
  );
}

const formatDate = new Intl.DateTimeFormat("ko-KR", { dateStyle: "long", timeZone: "Asia/Seoul" });
const formatAmount = new Intl.NumberFormat("ko-KR");

const impactExamples: Record<Severity, string> = {
  info: "보안상 영향이 입증되지 않은 설정 정보",
  low: "민감하지 않은 정보의 제한적 노출",
  medium: "일부 계정의 비공개 정보 노출",
  high: "다수 계정의 민감 정보 노출 또는 주요 권한 침해",
  critical: "서비스 전체의 관리 권한 침해 또는 광범위한 개인정보 노출",
};

function rewardText(reward: RewardSchedule[Severity] | undefined) {
  if (!reward) return "미정";
  if (reward.min === reward.max) return `${formatAmount.format(reward.min)}원`;
  return `${formatAmount.format(reward.min)}–${formatAmount.format(reward.max)}원`;
}

function RewardGrid({ schedule }: { schedule: RewardSchedule }) {
  return (
    <section className="bb-program-policy bb-rewards" aria-labelledby="reward-heading">
      <div className="bb-detail-title"><span className="bb-won-icon" aria-hidden="true">₩</span><h2 id="reward-heading">심각도와 보상 기준</h2></div>
      <p className="bb-rewards-description">운영진이 제보로 확인한 피해 범위와 영향에 따라 심각도와 보상을 결정합니다.</p>
      <div className="bb-reward-table-head" aria-hidden="true"><span>등급 · 점수</span><span>영향 예시</span><span>보상</span></div>
      <ul className="bb-reward-bands">
        {severityBands.map((band) => (
          <li className={`bb-reward-band bb-reward-band-${band.key}`} key={band.key}>
            <div className="bb-reward-grade">
              <strong><i aria-hidden="true" />{band.label}</strong>
              <span>{band.min}–{band.max}점</span>
            </div>
            <div className="bb-reward-impact">
              <p>{band.description}</p>
              <small>예시 · {impactExamples[band.key]}</small>
            </div>
            <div className="bb-reward-amount"><span className="bb-sr">보상 </span>{rewardText(schedule?.[band.key])}</div>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function ProgramDetail({ slug }: { slug: string }) {
  const { result, retry } = usePublicData<{ program: Program }>(`/api/programs/${encodeURIComponent(slug)}`);
  if (result.state !== "ready") return <LoadMessage result={result} retry={retry} />;
  const { program } = result.value;
  const date = new Date(program.updatedAt);
  return (
    <>
      <Link className="bb-back-link" href="/programs"><ArrowLeft size={17} aria-hidden="true" /> 모든 프로그램</Link>
      <header className="bb-page-heading bb-program-heading">
        <StatusLabel status={program.status} />
        <h1>{program.name}</h1>
        <p>{program.summary}</p>
      </header>
      <div className="bb-program-detail">
        <div className="bb-program-main">
          <RewardGrid schedule={program.rewardSchedule} />
          <section className="bb-program-policy" aria-labelledby="policy-heading">
            <div className="bb-detail-title"><FileText size={20} aria-hidden="true" /><h2 id="policy-heading">프로그램 정책</h2></div>
            <div className="bb-program-version">
              <span>버전 {program.policyVersion}</span>
              {!Number.isNaN(date.getTime()) && <time dateTime={program.updatedAt}>{formatDate.format(date)} 수정</time>}
            </div>
            <p className="bb-policy-copy">{program.policy}</p>
          </section>
        </div>
        <aside className="bb-program-scope" aria-labelledby="scope-heading">
          <div className="bb-detail-title"><ScanLine size={20} aria-hidden="true" /><h2 id="scope-heading">대상 자산</h2></div>
          {program.scope.length > 0 ? (
            <ul>{program.scope.map((item, index) => <li key={`${index}:${item}`}>{item}</li>)}</ul>
          ) : <p>등록된 대상 자산이 없습니다.</p>}
          {program.status === "open" ? (
            <Link className="bb-button bb-button-primary" href={`/workspace?program=${encodeURIComponent(program.slug)}`}>제보하기 <ArrowUpRight aria-hidden="true" size={19} /></Link>
          ) : <p className="bb-program-closed">이 프로그램은 제보 접수를 종료했습니다.</p>}
        </aside>
      </div>
    </>
  );
}
