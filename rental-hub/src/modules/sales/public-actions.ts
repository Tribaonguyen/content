"use server";
/**
 * Server Action CÔNG KHAI (không đăng nhập) cho trang /s/[token]. Chỉ nhận token + form đặt lịch;
 * xác thực token, chống spam và mọi kiểm tra nằm trong requestViewingViaShare().
 */
import { toActionError, type ActionResult } from "@/core/action";
import { FieldBusinessError, requestViewingViaShare } from "./service";
import { formInput, publicBookingSchema } from "./schemas";
import { isShareToken } from "./logic";

export async function publicBookingAction(token: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  try {
    if (!isShareToken(token)) return { ok: false, error: "Link không hợp lệ." };
    await requestViewingViaShare(token, publicBookingSchema.parse(formInput(fd)));
  } catch (e) {
    if (e instanceof FieldBusinessError) return { ok: false, error: e.message, fieldErrors: e.fieldErrors };
    return toActionError(e);
  }
  return { ok: true, message: "Đã gửi yêu cầu! Nhân viên tư vấn sẽ gọi lại xác nhận lịch xem trong ít phút." };
}
