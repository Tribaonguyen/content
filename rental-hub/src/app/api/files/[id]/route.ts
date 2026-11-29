import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments } from "@/db/schema/core";
import { getCurrentUser } from "@/core/auth/session";
import { canAccessBuilding } from "@/core/scope";
import { attachmentMeta, attachmentResponse } from "@/core/storage";

/**
 * Phục vụ file đính kèm — chỉ cho user đăng nhập có phạm vi với tòa sở hữu file.
 * storage=db → bytes (Cache-Control private + ETag); blob/drive → 302 tới externalUrl; disk → đọc ổ đĩa (bản ghi cũ).
 */
export async function GET(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [att] = await db.select(attachmentMeta).from(attachments).where(eq(attachments.id, id)).limit(1);
  if (!att || !(await canAccessBuilding(user, att.buildingId))) return new Response("Not found", { status: 404 });
  return attachmentResponse(att, req);
}
