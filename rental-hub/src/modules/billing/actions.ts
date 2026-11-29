"use server";
/**
 * Server Actions của module Chỉ số & Hóa đơn — lớp mỏng: đọc FormData → gọi service (đã kiểm tra quyền + phạm vi).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/core/auth/session";
import { formToObject, toActionError, type ActionResult } from "@/core/action";
import { formatVND, formatDate } from "@/core/format";
import {
  FieldsError, addInvoiceLine, generateInvoices, issueAllDrafts, issueInvoice, recordPayment, saveReadings, saveService,
  voidInvoice, type GenerateReport,
} from "./service";

function fail(e: unknown) {
  if (e instanceof FieldsError) return { ok: false as const, error: e.message, fieldErrors: e.fieldErrors };
  return toActionError(e);
}

const done = () => revalidatePath("/", "layout");

/** Lưới chỉ số: ô `cur:{roomId}:{serviceId}` và `prev:{roomId}:{serviceId}`. */
export async function saveReadingsAction(_prev: ActionResult<{ saved: number }>, fd: FormData): Promise<ActionResult<{ saved: number }>> {
  const user = await requireUser();
  let message: string;
  let saved = 0;
  try {
    const f = formToObject(fd);
    const entries = new Map<string, { roomId: string; serviceId: string; current?: string; previous?: string }>();
    for (const [k, v] of Object.entries(f)) {
      const m = k.match(/^(cur|prev):([0-9a-f-]{36}):([0-9a-f-]{36})$/i);
      if (!m) continue;
      const key = `${m[2]}:${m[3]}`;
      const e = entries.get(key) ?? { roomId: m[2], serviceId: m[3] };
      if (m[1] === "cur") e.current = v; else e.previous = v;
      entries.set(key, e);
    }
    const res = await saveReadings(user, { buildingId: f.buildingId ?? "", period: f.period ?? "", entries: [...entries.values()] });
    saved = res.saved;
    message = res.saved ? `Đã lưu ${res.saved} chỉ số${res.unchanged ? ` (${res.unchanged} ô không đổi)` : ""}.` : "Không có thay đổi nào để lưu.";
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message, data: { saved } };
}

export async function generateInvoicesAction(_prev: ActionResult<GenerateReport>, fd: FormData): Promise<ActionResult<GenerateReport>> {
  const user = await requireUser();
  let report: GenerateReport;
  try {
    const f = formToObject(fd);
    report = await generateInvoices(user, { buildingId: f.buildingId ?? "", period: f.period ?? "" });
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, data: report };
}

export async function issueAllDraftsAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let message: string;
  try {
    const f = formToObject(fd);
    const res = await issueAllDrafts(user, { buildingId: f.buildingId ?? "", period: f.period ?? "" });
    message = res.issued
      ? `Đã phát hành ${res.issued} hóa đơn · tổng ${formatVND(res.total)} · hạn ${formatDate(res.dueDate)}.`
      : "Không có hóa đơn nháp nào để phát hành.";
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message };
}

export async function issueInvoiceAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await issueInvoice(user, { invoiceId: String(fd.get("invoiceId") ?? "") });
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message: "Đã phát hành hóa đơn." };
}

export async function addInvoiceLineAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const f = formToObject(fd);
    await addInvoiceLine(user, { invoiceId: f.invoiceId ?? "", kind: (f.kind ?? "") as "other", description: f.description ?? "", amount: f.amount ?? "" });
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message: "Đã thêm khoản vào hóa đơn nháp." };
}

export async function voidInvoiceAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let code: string;
  try {
    const f = formToObject(fd);
    ({ code } = await voidInvoice(user, { invoiceId: f.invoiceId ?? "", reason: f.reason }));
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message: `Đã hủy hóa đơn ${code}. Có thể lập lại ở trang Chỉ số & Hóa đơn.` };
}

export async function recordPaymentAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let message: string;
  try {
    const f = formToObject(fd);
    const res = await recordPayment(user, {
      invoiceId: f.invoiceId ?? "", amount: f.amount ?? "", method: f.method ?? "", paidAt: f.paidAt,
      reference: f.reference, note: f.note,
    });
    message = res.remaining > 0 ? `Đã ghi nhận thu tiền. Còn nợ ${formatVND(res.remaining)}.` : "Đã ghi nhận thu tiền — hóa đơn đã thu đủ.";
  } catch (e) {
    return fail(e);
  }
  done();
  return { ok: true, message };
}

export async function saveServiceAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let buildingId: string;
  try {
    const f = formToObject(fd);
    const row = await saveService(user, {
      id: f.id, buildingId: f.buildingId ?? "", name: f.name ?? "", code: f.code ?? "", kind: (f.kind ?? "") as "metered",
      unit: f.unit ?? "", unitPrice: f.unitPrice ?? "", active: f.active ?? "", sortOrder: f.sortOrder ?? "",
    });
    buildingId = row.buildingId;
  } catch (e) {
    return fail(e);
  }
  done();
  redirect(`/billing/services?buildingId=${buildingId}&saved=1`);
}
