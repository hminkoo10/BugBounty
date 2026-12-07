import { ReportComposer } from "@/components/workspace/report-composer";

export default async function NewReportPage({ searchParams }: {
  searchParams: Promise<{ program?: string | string[] }>;
}) {
  const { program } = await searchParams;
  return <ReportComposer initialProgram={typeof program === "string" ? program : undefined} />;
}
