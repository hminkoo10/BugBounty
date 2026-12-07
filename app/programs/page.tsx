import type { Metadata } from "next";
import { ProgramDirectory } from "@/components/public/programs";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = { title: "프로그램" };

export default function ProgramsPage() {
  return (
    <SiteShell>
      <div className="bb-wrap bb-content-page">
        <header className="bb-page-heading">
          <h1>프로그램</h1>
          <p>제보할 프로그램의 대상 자산과 허용된 테스트 범위를 확인하세요.</p>
        </header>
        <ProgramDirectory />
      </div>
    </SiteShell>
  );
}
