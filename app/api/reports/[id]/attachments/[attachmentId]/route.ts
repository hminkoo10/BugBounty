import { query } from "@/lib/db";
import { actorFor, api, HttpError, uuid } from "@/lib/http";
import { requireReport } from "@/lib/reports";

export async function GET(_request: Request, context: { params: Promise<{ id: string; attachmentId: string }> }) {
  return api(async () => {
    const actor = await actorFor();
    const { id, attachmentId } = await context.params;
    await requireReport(actor, uuid(id));
    const result = await query<{ name: string; data: Buffer }>(
      "SELECT name, data FROM report_attachments WHERE report_id = $1 AND id = $2",
      [id, uuid(attachmentId)],
    );
    const attachment = result.rows[0];
    if (!attachment) throw new HttpError(404, "첨부 파일을 찾을 수 없습니다.");
    const name = encodeURIComponent(attachment.name.toWellFormed()).replace(/['()*]/g, (char) => `%${char.charCodeAt(0).toString(16)}`);
    return new Response(new Uint8Array(attachment.data), {
      headers: {
        "Content-Type": "application/octet-stream",
        "Content-Disposition": `attachment; filename*=UTF-8''${name}`,
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy": "default-src 'none'; sandbox",
      },
    });
  });
}
