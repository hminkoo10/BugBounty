import { redirect } from "next/navigation";

import { ReportsDashboard } from "@/components/workspace/reports-dashboard";

export default async function WorkspaceHome({ searchParams }: {
  searchParams: Promise<{ program?: string | string[] }>;
}) {
  const { program } = await searchParams;

  if (typeof program === "string" && /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(program)) {
    redirect(`/workspace/new?program=${encodeURIComponent(program)}`);
  }

  return <ReportsDashboard />;
}
