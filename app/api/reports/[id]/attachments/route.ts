import { audit } from "@/lib/audit";
import { withTransaction } from "@/lib/db";
import { actorFor, api, HttpError, json, readBody, uuid } from "@/lib/http";
import { requireReport } from "@/lib/reports";

const maximum = 5 * 1024 * 1024;
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

function imageType(data: Buffer) {
  if (data.subarray(0, 8).equals(pngSignature)) return "image/png";
  if (data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff) return "image/jpeg";
  if (data.length >= 12 && data.toString("ascii", 0, 4) === "RIFF" && data.toString("ascii", 8, 12) === "WEBP") {
    return "image/webp";
  }
  return null;
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  return api(async () => {
    const actor = await actorFor(request);
    const id = uuid((await context.params).id);
    await requireReport(actor, id);
    const contentType = request.headers.get("content-type");
    if (!contentType?.startsWith("multipart/form-data;")) throw new HttpError(415, "이미지 파일을 첨부해 주세요.");
    const raw = await readBody(request, maximum + 16_384);
    let form: FormData;
    try {
      form = await new Response(new Uint8Array(raw), { headers: { "content-type": contentType } }).formData();
    } catch {
      throw new HttpError(400, "첨부 파일 형식이 올바르지 않습니다.");
    }

    const file = form.get("file");
    if (form.getAll("file").length !== 1 || !(file instanceof File) || !file.size || file.size > maximum) {
      throw new HttpError(400, "5MB 이하의 이미지 한 개를 선택해 주세요.");
    }
    const data = Buffer.from(await file.arrayBuffer());
    const detectedType = imageType(data);
    if (!detectedType || file.type !== detectedType) throw new HttpError(415, "PNG, JPEG, WebP 이미지만 첨부할 수 있습니다.");
    const name = file.name.replace(/[\u0000-\u001f\u007f/\\]/g, "_").trim().slice(0, 120) || "attachment";

    const attachment = await withTransaction(async (client) => {
      await requireReport(actor, id, client);
      const count = await client.query("SELECT count(*)::int AS total FROM report_attachments WHERE report_id = $1", [id]);
      if (count.rows[0].total >= 8) throw new HttpError(409, "제보 하나에 이미지를 8개까지 첨부할 수 있습니다.");
      const result = await client.query(`
        INSERT INTO report_attachments (report_id, author_id, name, content_type, data)
        VALUES ($1, $2, $3, $4, $5)
        RETURNING id, name, content_type AS "contentType", octet_length(data) AS size
      `, [id, actor.id, name, detectedType, data]);
      await audit(client, actor.id, "report.attachment_added", id, { attachmentId: result.rows[0].id });
      return result.rows[0];
    });
    return json({ attachment }, 201);
  });
}
