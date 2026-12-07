import { query } from "@/lib/db";
import { json } from "@/lib/http";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const result = await query(
      "SELECT 1 FROM schema_migrations WHERE filename = '004-cvss-vector.sql'",
    );
    if (!result.rowCount) return json({ status: "unavailable" }, 503);
    return json({ status: "ok", release: process.env.APP_RELEASE ?? null });
  } catch {
    return json({ status: "unavailable" }, 503);
  }
}
