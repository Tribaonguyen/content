"use server";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertCan, can, requireUser } from "@/core/auth/session";
import { toActionError, type ActionResult } from "@/core/action";
import { getDb } from "@/db";
import { users } from "@/db/schema/core";
import { leads } from "@/db/schema/sales";
import { eq } from "drizzle-orm";
import {
  FieldBusinessError, addActivity, addItemToCollection, assignLead, cancelDeal, changeLeadStage, claimLead, createDeal, createHold,
  createLead, createShareCollection, createViewing, markDealSigned, recordViewingResult, releaseHold, updateDealCommission, updateLead,
} from "./service";
import {
  LEAD_MULTI, activitySchema, addToCollectionSchema, assignSchema, cancelDealSchema, commissionSchema, dealSchema, formInput, holdSchema,
  leadSchema, policySchema, shareSchema, stageSchema, viewingResultSchema, viewingSchema,
} from "./schemas";
import { updateSalesPolicy } from "./board";
import { HOLD_DEFAULT_HOURS } from "./logic";

function fail(e: unknown): ActionResult<never> {
  if (e instanceof FieldBusinessError) return { ok: false, error: e.message, fieldErrors: e.fieldErrors };
  return toActionError(e);
}

const done = (message: string): ActionResult => {
  revalidatePath("/", "layout");
  return { ok: true, message };
};

/* ============================== Khách ============================== */

export async function createLeadAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let target: string;
  try {
    assertCan(user, "lead.manage");
    const raw = formInput(fd, LEAD_MULTI);
    const input = leadSchema.parse(raw);
    const r = await createLead(user, input, { assignTo: typeof raw.assignTo === "string" ? raw.assignTo : null });
    target = `/sales/leads/${r.id}${r.outcome === "created" ? "" : `?r=${r.outcome}`}`;
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/", "layout");
  redirect(target);
}

export async function updateLeadAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await updateLead(user, id, leadSchema.parse(formInput(fd, LEAD_MULTI)));
  } catch (e) {
    return fail(e);
  }
  return done("Đã lưu thông tin khách.");
}

export async function changeStageAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await changeLeadStage(user, id, stageSchema.parse(formInput(fd)));
  } catch (e) {
    return fail(e);
  }
  return done("Đã đổi giai đoạn.");
}

export async function addActivityAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await addActivity(user, id, activitySchema.parse(formInput(fd)));
  } catch (e) {
    return fail(e);
  }
  return done("Đã ghi hoạt động.");
}

export async function claimLeadAction(id: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await claimLead(user, id);
  } catch (e) {
    return fail(e);
  }
  return done("Đã nhận khách.");
}

export async function assignLeadAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const { ownerId } = assignSchema.parse(formInput(fd));
    await assignLead(user, id, ownerId ?? null);
  } catch (e) {
    return fail(e);
  }
  return done("Đã chuyển khách.");
}

/** Bấm gọi / Zalo từ hồ sơ khách → ghi nhanh 1 hoạt động (không chặn mở ứng dụng). */
export async function quickContactAction(id: string, type: "call" | "zalo"): Promise<void> {
  const user = await requireUser();
  try {
    await addActivity(user, id, { type, content: type === "call" ? "Gọi điện cho khách" : "Nhắn Zalo cho khách" });
    revalidatePath("/", "layout");
  } catch {
    // bỏ qua — ghi nhận phụ, không làm hỏng thao tác gọi
  }
}

/* ============================== Giữ chỗ ============================== */

export async function createHoldAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await createHold(user, holdSchema.parse(formInput(fd)));
  } catch (e) {
    return fail(e);
  }
  return done("Đã giữ chỗ.");
}

export async function releaseHoldAction(holdId: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await releaseHold(user, holdId);
  } catch (e) {
    return fail(e);
  }
  return done("Đã nhả giữ chỗ.");
}

/* ============================== Lịch xem ============================== */

export async function createViewingAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await createViewing(user, viewingSchema.parse(formInput(fd)));
  } catch (e) {
    return fail(e);
  }
  return done("Đã hẹn lịch xem.");
}

export async function recordViewingAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await recordViewingResult(user, id, viewingResultSchema.parse(formInput(fd, ["rejectReasons"])));
  } catch (e) {
    return fail(e);
  }
  return done("Đã ghi kết quả xem.");
}

/* ============================== Bộ sưu tập ============================== */

export type ShareCreated = {
  token: string; path: string; expiresAt: string; count: number; title: string; message: string | null;
  customerName: string | null; customerPhone: string | null; salesName: string; salesPhone: string | null;
};

export async function createShareAction(_prev: ActionResult<ShareCreated>, fd: FormData): Promise<ActionResult<ShareCreated>> {
  const user = await requireUser();
  let data: ShareCreated;
  try {
    const input = shareSchema.parse(formInput(fd, ["items"]));
    const r = await createShareCollection(user, input);
    const db = await getDb();
    const [me] = await db.select({ phone: users.phone }).from(users).where(eq(users.id, user.id)).limit(1);
    let customerName: string | null = null;
    let customerPhone: string | null = null;
    if (input.leadId) {
      const [l] = await db.select({ fullName: leads.fullName, phone: leads.phone, ownerId: leads.ownerId }).from(leads).where(eq(leads.id, input.leadId)).limit(1);
      customerName = l?.fullName ?? null;
      customerPhone = l && (l.ownerId === user.id || can(user, "lead.view_all")) ? l.phone : null;
    }
    data = {
      token: r.token, path: `/s/${r.token}`, expiresAt: r.expiresAt.toISOString(), count: input.items.length, title: input.title,
      message: input.message ?? null, customerName, customerPhone, salesName: user.name, salesPhone: me?.phone ?? null,
    };
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã tạo link gửi khách.", data };
}

export async function addToCollectionAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const { collectionId, item } = addToCollectionSchema.parse(formInput(fd));
    await addItemToCollection(user, collectionId, item);
  } catch (e) {
    return fail(e);
  }
  return done("Đã thêm vào bộ sưu tập.");
}

/* ============================== Chốt & hoa hồng ============================== */

export async function createDealAction(_prev: ActionResult<{ dealId: string; roomId: string | null }>, fd: FormData): Promise<ActionResult<{ dealId: string; roomId: string | null }>> {
  const user = await requireUser();
  let data: { dealId: string; roomId: string | null };
  try {
    const input = dealSchema.parse(formInput(fd));
    const dealId = await createDeal(user, input);
    data = { dealId, roomId: input.item.kind === "room" ? input.item.id : null };
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/", "layout");
  return { ok: true, message: "Đã ghi nhận chốt phòng.", data };
}

export async function updateCommissionAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await updateDealCommission(user, id, commissionSchema.parse(formInput(fd)));
  } catch (e) {
    return fail(e);
  }
  return done("Đã cập nhật hoa hồng.");
}

export async function markSignedAction(id: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await markDealSigned(user, id);
  } catch (e) {
    return fail(e);
  }
  return done("Đã chuyển sang Đã ký HĐ.");
}

export async function cancelDealAction(id: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const { reason } = cancelDealSchema.parse(formInput(fd));
    await cancelDeal(user, id, reason);
  } catch (e) {
    return fail(e);
  }
  return done("Đã hủy chốt phòng.");
}

/* ============================== Bảng hàng ============================== */

/** Lưu chính sách sale của tòa (quản lý tòa/admin — quyền building.manage). */
export async function updateSalesPolicyAction(buildingId: string, _prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    assertCan(user, "building.manage");
    const policy = policySchema.parse(formInput(fd));
    await updateSalesPolicy(user, buildingId, policy);
  } catch (e) {
    return fail(e);
  }
  revalidatePath("/", "layout");
  redirect(`/sales/board/${buildingId}?saved=1`);
}

/** Lock nhanh 1 phòng từ sơ đồ (giữ 2 giờ, chưa gắn khách). */
export async function quickLockAction(itemRef: string): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await createHold(user, holdSchema.parse({ item: itemRef, hours: String(HOLD_DEFAULT_HOURS) }));
  } catch (e) {
    return fail(e);
  }
  return done(`Đã lock ${HOLD_DEFAULT_HOURS} giờ.`);
}
