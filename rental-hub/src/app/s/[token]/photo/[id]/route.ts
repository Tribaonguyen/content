import { attachmentResponse } from "@/core/storage";
import { resolvePublicPhoto } from "@/modules/media/service";

/**
 * Ảnh CÔNG KHAI qua link gửi khách: chỉ trả ảnh nếu token hợp lệ, chưa hết hạn và ảnh thuộc phòng
 * (hoặc tòa của phòng) trong bộ sưu tập. Sai bất kỳ điều kiện nào → 404 như nhau (không lộ thông tin).
 */
export async function GET(req: Request, ctx: { params: Promise<{ token: string; id: string }> }) {
  const { token, id } = await ctx.params;
  const att = await resolvePublicPhoto(token, id);
  if (!att) return new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });
  return attachmentResponse(att, req, { cacheControl: "private, max-age=86400" });
}
