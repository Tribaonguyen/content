"use server";
/**
 * Server Actions module Kế hoạch đầu tư — lớp mỏng: đọc FormData → gọi service (đã kiểm tra quyền + phạm vi).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { can, requireUser } from "@/core/auth/session";
import { formToObject, toActionError, type ActionResult } from "@/core/action";
import { suggestRent } from "@/core/market";
import { INVESTMENT_STATUS } from "@/core/labels";
import { addExpense, changeProjectStatus, duplicateProject, InputsError, saveProject } from "./service";

function fail(e: unknown) {
  if (e instanceof InputsError) return { ok: false as const, error: e.message, fieldErrors: e.fieldErrors };
  return toActionError(e);
}
const done = () => revalidatePath("/", "layout");

/** Lưu dự án: các ô thông tin + `inputs` (JSON thông số mô hình). */
export async function saveProjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    const f = formToObject(fd);
    let inputs: unknown;
    try {
      inputs = JSON.parse(f.inputs ?? "null");
    } catch {
      return { ok: false, error: "Thông số mô hình bị lỗi định dạng, vui lòng tải lại trang." };
    }
    id = await saveProject(user, {
      id: f.id,
      meta: {
        name: f.name ?? "", model: f.model, status: f.status, investorId: f.investorId, buildingId: f.buildingId,
        address: f.address, districtOld: f.districtOld, marketZone: f.marketZone, scaleNote: f.scaleNote, note: f.note,
      },
      inputs,
    });
  } catch (e) {
    return fail(e);
  }
  done();
  redirect(`/investment/${id}`);
}

export async function duplicateProjectAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = await duplicateProject(user, String(fd.get("id") ?? ""));
  } catch (e) {
    return fail(e);
  }
  done();
  redirect(`/investment/${id}/edit`);
}

export async function changeStatusAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let message: string;
  try {
    const status = await changeProjectStatus(user, { id: String(fd.get("id") ?? ""), status: String(fd.get("status") ?? "") });
    message = `Đã chuyển trạng thái: ${INVESTMENT_STATUS[status]?.label ?? status}.`;
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message };
}

export async function addExpenseAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let message: string;
  try {
    const f = formToObject(fd);
    await addExpense(user, {
      projectId: f.projectId ?? "", category: f.category ?? "", description: f.description ?? "", amount: f.amount,
      spentAt: f.spentAt ?? "", vendor: f.vendor, note: f.note,
    });
    message = "Đã ghi khoản chi.";
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message };
}

export type RentSuggestion =
  | { ok: true; area: string; closed: { count: number; p25: number | null; median: number | null; p75: number | null; hidden?: boolean }; asking: { count: number; p25: number | null; median: number | null; p75: number | null } }
  | { ok: false; error: string };

/** Gợi ý giá thuê thị trường cho 1 loại phòng (cần quyền market.view). */
export async function suggestRentAction(q: { district?: string; zone?: string; roomType: string }): Promise<RentSuggestion> {
  const user = await requireUser();
  if (!can(user, "investment.view") || !can(user, "market.view")) return { ok: false, error: "Bạn không có quyền xem giá thị trường." };
  const district = q.district?.trim() || undefined;
  const zone = q.zone?.trim() || undefined;
  if (!district && !zone) return { ok: false, error: "Nhập quận (cũ) hoặc khu vực thị trường ở phần Thông tin dự án." };
  if (!q.roomType) return { ok: false, error: "Chọn loại phòng." };
  try {
    const row = await suggestRent(user, { district, zone, roomType: q.roomType });
    if (!row || (row.closed.count + row.asking.count === 0)) return { ok: false, error: "Chưa đủ dữ liệu thị trường cho khu vực / loại phòng này." };
    const pick = (s: typeof row.closed) => ({ count: s.count, p25: s.p25, median: s.median, p75: s.p75, hidden: s.hidden });
    return { ok: true, area: row.area, closed: pick(row.closed), asking: pick(row.asking) };
  } catch (e) {
    console.error("[suggestRent]", e);
    return { ok: false, error: "Không lấy được giá thị trường, vui lòng thử lại." };
  }
}
