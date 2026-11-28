import { ZodError } from "zod";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";

/** Kết quả chuẩn của mọi Server Action dùng với useActionState. */
export type ActionResult<T = undefined> =
  | { ok: true; data?: T; message?: string }
  | { ok: false; error: string; fieldErrors?: Record<string, string> }
  | null;

/** Chuyển lỗi thành ActionResult thân thiện (tiếng Việt). Lỗi lạ thì log và báo chung. */
export function toActionError(err: unknown): { ok: false; error: string; fieldErrors?: Record<string, string> } {
  if (err instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of err.issues) {
      const key = issue.path.join(".");
      if (key && !fieldErrors[key]) fieldErrors[key] = issue.message;
    }
    return { ok: false, error: "Dữ liệu chưa hợp lệ, vui lòng kiểm tra lại.", fieldErrors };
  }
  if (err instanceof BusinessError || err instanceof ForbiddenError || err instanceof NotFoundError) {
    return { ok: false, error: err.message };
  }
  // Lỗi vi phạm ràng buộc unique của Postgres
  if (err && typeof err === "object" && "code" in err && (err as { code?: string }).code === "23505") {
    return { ok: false, error: "Dữ liệu bị trùng (mã đã tồn tại)." };
  }
  console.error("[action error]", err);
  return { ok: false, error: "Có lỗi xảy ra, vui lòng thử lại." };
}

/** Đọc FormData thành object string (bỏ chuỗi rỗng → undefined). */
export function formToObject(fd: FormData): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of fd.entries()) {
    if (typeof v !== "string") continue;
    const t = v.trim();
    out[k] = t === "" ? undefined : t;
  }
  return out;
}
