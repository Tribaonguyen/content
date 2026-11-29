import { eq } from "drizzle-orm";
import { getDb } from "@/db";
import { attachments } from "@/db/schema/core";
import { getCurrentUser } from "@/core/auth/session";
import { canAccessBuilding } from "@/core/scope";
import { readAttachmentFile } from "@/core/storage";

/** Phục vụ file đính kèm — chỉ cho user có quyền với tòa nhà sở hữu file. */
export async function GET(_req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) return new Response("Not found", { status: 404 });
  const db = await getDb();
  const [att] = await db.select().from(attachments).where(eq(attachments.id, id)).limit(1);
  if (!att || !(await canAccessBuilding(user, att.buildingId))) return new Response("Not found", { status: 404 });
  const buf = await readAttachmentFile(att.storagePath ?? "");
  return new Response(new Uint8Array(buf), {
    headers: {
      "Content-Type": att.mimeType,
      "Cache-Control": "private, max-age=3600",
      "Content-Disposition": `inline; filename="${encodeURIComponent(att.fileName)}"`,
    },
  });
}
