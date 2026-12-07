import Link from "next/link";
import {
  ArrowDown, ArrowRight, ArrowUpRight, Check, ChevronsUpDown, FileText,
  FolderOpen, Inbox, LockKeyhole, ScanLine, Send, ShieldCheck,
} from "lucide-react";
import { SiteShell } from "@/components/public/site-shell";

const steps = [
  { number: "01", title: "범위 확인", description: "프로그램의 대상 자산과 허용된 테스트, 보상 기준을 읽어 보세요.", icon: ScanLine },
  { number: "02", title: "제보 제출", description: "발견한 문제와 확인에 필요한 자료를 제출하세요. 제보는 비공개로 접수됩니다.", icon: Send },
  { number: "03", title: "검토 결과 확인", description: "담당자의 질문에 답하고, 검토 결과와 보상 상태를 확인할 수 있습니다.", icon: ShieldCheck },
];

function ExampleReport() {
  return (
    <figure className="bb-example" aria-label="제보 작업 공간 예시">
      <div className="bb-example-caption">
        <div><span className="bb-example-indicator" /> 제보 작업 공간</div>
        <span>예시 화면</span>
      </div>
      <div className="bb-example-shell">
        <aside className="bb-example-sidebar" aria-hidden="true">
          <div className="bb-example-sidebar-title"><LockKeyhole size={15} /> BugBounty <ChevronsUpDown size={12} /></div>
          <div className="bb-example-side-item bb-example-side-active"><Inbox size={14} /> 내 제보</div>
          <div className="bb-example-side-item"><FolderOpen size={14} /> 프로그램</div>
        </aside>
        <div className="bb-example-main">
          <div className="bb-example-path">내 제보 <span>/</span> 보고서 상세</div>
          <div className="bb-example-report">
            <div className="bb-example-report-label"><FileText size={14} aria-hidden="true" /> 보고서</div>
            <strong>프로필 화면 접근 권한</strong>
            <div className="bb-example-status">검토 중</div>
          </div>
          <div className="bb-example-timeline">
            <strong>진행 상황</strong>
            <ol>
              <li><span><Check size={13} aria-hidden="true" /></span><div>제보 접수<small>담당자가 제보를 받았습니다.</small></div></li>
              <li><span><ScanLine size={13} aria-hidden="true" /></span><div>검토 중<small>제보 내용을 확인하고 있습니다.</small></div></li>
            </ol>
          </div>
        </div>
      </div>
      <div className="bb-example-bottom"><LockKeyhole aria-hidden="true" size={12} /> 비공개 제보</div>
    </figure>
  );
}

export default function HomePage() {
  return (
    <SiteShell>
      <section className="bb-hero" aria-labelledby="bb-hero-heading" data-type="software">
        <div className="bb-wrap bb-hero-grid" data-enter>
          <div className="bb-hero-copy">
            <div className="bb-kicker"><span /> 공개 버그바운티</div>
            <h1 id="bb-hero-heading">취약점을 발견했다면<br />여기서 제보하세요.</h1>
            <p>테스트 범위를 확인하고 취약점을 제보하세요. 작업 공간에서 검토 결과와 보상 상태를 볼 수 있습니다.</p>
            <div className="bb-actions">
              <Link className="bb-button bb-button-primary" href="/programs">프로그램 찾기 <ArrowUpRight aria-hidden="true" size={19} /></Link>
              <a className="bb-inline-link" href="#how">제보 절차 <ArrowDown aria-hidden="true" size={16} /></a>
            </div>
          </div>
          <ExampleReport />
        </div>
      </section>

      <section className="bb-how" id="how" aria-labelledby="bb-how-heading">
        <div className="bb-wrap">
          <div className="bb-how-head">
            <h2 id="bb-how-heading">제보 절차</h2>
            <Link className="bb-inline-link" href="/programs">프로그램 보기 <ArrowRight aria-hidden="true" size={17} /></Link>
          </div>
          <ol className="bb-steps">
            {steps.map(({ number, title, description, icon: Icon }) => (
              <li key={number}>
                <div className="bb-step-marker"><span className="bb-step-number">{number}</span><span className="bb-step-icon"><Icon size={22} aria-hidden="true" strokeWidth={1.65} /></span></div>
                <h3>{title}</h3>
                <p>{description}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </SiteShell>
  );
}
