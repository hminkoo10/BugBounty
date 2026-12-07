import type { Metadata } from "next";
import { ProgramDetail } from "@/components/public/programs";
import { SiteShell } from "@/components/public/site-shell";

export const metadata: Metadata = { title: "프로그램 안내" };

export default async function ProgramPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  return (
    <SiteShell>
      <div className="bb-wrap bb-content-page">
        <ProgramDetail key={slug} slug={slug} />
      </div>
    </SiteShell>
  );
}
