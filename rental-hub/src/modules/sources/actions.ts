"use server";
/**
 * Server Actions của module Nguồn nhà ngoài — lớp mỏng: đọc FormData → gọi service (đã kiểm tra quyền).
 */
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { assertCan, requireUser } from "@/core/auth/session";
import { formToObject, toActionError, type ActionResult } from "@/core/action";
import { BusinessError } from "@/core/errors";
import { formatVND } from "@/core/format";
import { ROOM_FEATURES } from "@/core/labels";
import { isFieldKey, type FieldKey } from "./normalize";
import { decodeText, parseDelimited } from "./parse-input";
import { fetchGoogleSheetCsv } from "./fetch-sheet";
import { readWorkbook } from "./xlsx";
import {
  cancelImportBatch, commitImportBatch, createImportBatch, createPartner, reanalyzeImportBatch, rememberPartnerSheetUrl,
  setListingPrice, setListingStatus, setPartnerArchived, updateImportRow, updateListing, updatePartner, type ImportSourceType,
} from "./service";

const done = () => revalidatePath("/", "layout");
const MAX_FILE = 5 * 1024 * 1024;
const bool = (v: string | undefined) => v === "on" || v === "1" || v === "true";

// ============================================================================
// Đối tác
// ============================================================================

const partnerInput = (f: Record<string, string | undefined>) => ({
  name: f.name ?? "", contactName: f.contactName, phone: f.phone, zalo: f.zalo, sheetUrl: f.sheetUrl,
  defaultCommissionText: f.defaultCommissionText, defaultCommissionPct: f.defaultCommissionPct, policyNote: f.policyNote, note: f.note,
});

export async function createPartnerAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    id = await createPartner(user, partnerInput(formToObject(fd)));
  } catch (e) {
    return toActionError(e);
  }
  done();
  redirect(`/sources/partners/${id}?created=1`);
}

export async function updatePartnerAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const f = formToObject(fd);
    await updatePartner(user, f.partnerId ?? "", partnerInput(f));
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message: "Đã lưu thông tin đối tác." };
}

export async function archivePartnerAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  const archived = fd.get("archived") === "1";
  try {
    await setPartnerArchived(user, String(fd.get("partnerId") ?? ""), archived);
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message: archived ? "Đã lưu trữ đối tác — tin của đối tác không còn hiện trong kho bán." : "Đã khôi phục đối tác." };
}

// ============================================================================
// Nhập dữ liệu
// ============================================================================

/** Liệt kê các tab trong file .xlsx (để chọn tab trước khi nhập). */
export async function inspectWorkbookAction(fd: FormData): Promise<{ ok: true; sheets: { name: string; rows: number }[] } | { ok: false; error: string }> {
  const user = await requireUser();
  try {
    assertCan(user, "source.manage");
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new BusinessError("Chưa chọn file.");
    if (file.size > MAX_FILE) throw new BusinessError("File quá lớn (tối đa 5MB).");
    const sheets = await readWorkbook(new Uint8Array(await file.arrayBuffer()));
    return { ok: true, sheets: sheets.map((s) => ({ name: s.name, rows: s.rows })) };
  } catch (e) {
    const r = toActionError(e);
    return { ok: false, error: r.error };
  }
}

async function gridFromForm(fd: FormData, f: Record<string, string | undefined>): Promise<{ grid: string[][]; sourceType: ImportSourceType; sourceName: string | null; sheetName: string | null }> {
  const mode = f.mode ?? "paste";
  if (mode === "paste") {
    const text = String(fd.get("text") ?? "");
    if (!text.trim()) throw new BusinessError("Chưa dán dữ liệu. Mở Google Sheet/Excel, chọn vùng dữ liệu (kể cả dòng tiêu đề), Ctrl+C rồi dán vào ô.");
    if (text.length > MAX_FILE) throw new BusinessError("Dữ liệu dán quá lớn (tối đa 5MB) — hãy chia nhỏ.");
    return { grid: parseDelimited(text, text.includes("\t") ? "\t" : undefined), sourceType: "paste", sourceName: "Dán từ Google Sheet/Excel", sheetName: null };
  }
  if (mode === "file") {
    const file = fd.get("file");
    if (!(file instanceof File) || file.size === 0) throw new BusinessError("Chưa chọn file .xlsx hoặc .csv.");
    if (file.size > MAX_FILE) throw new BusinessError("File quá lớn (tối đa 5MB).");
    const name = file.name || "file";
    const lower = name.toLowerCase();
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (lower.endsWith(".csv") || lower.endsWith(".tsv") || lower.endsWith(".txt") || file.type === "text/csv") {
      return { grid: parseDelimited(decodeText(bytes)), sourceType: "csv", sourceName: name, sheetName: null };
    }
    if (lower.endsWith(".xls")) throw new BusinessError("File .xls (Excel cũ) chưa hỗ trợ — mở bằng Excel và Lưu thành .xlsx, hoặc dán trực tiếp.");
    const sheets = await readWorkbook(bytes);
    const wanted = f.sheetName;
    const sheet = (wanted ? sheets.find((s) => s.name === wanted) : undefined) ?? sheets.find((s) => s.rows > 0);
    if (!sheet) throw new BusinessError("File không có tab nào chứa dữ liệu.");
    return { grid: sheet.grid, sourceType: "xlsx", sourceName: `${name} · ${sheet.name}`, sheetName: sheet.name };
  }
  if (mode === "gsheet") {
    const url = (f.url ?? "").trim();
    if (!url) throw new BusinessError("Nhập link Google Sheet.");
    const { text } = await fetchGoogleSheetCsv(url);
    return { grid: parseDelimited(text, ","), sourceType: "gsheet", sourceName: url.slice(0, 300), sheetName: null };
  }
  throw new BusinessError("Chọn cách nhập dữ liệu.");
}

export async function createImportAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let batchId: string;
  try {
    assertCan(user, "source.manage");
    const f = formToObject(fd);
    const src = await gridFromForm(fd, f);
    ({ batchId } = await createImportBatch(user, {
      partnerId: f.partnerId ?? "", sourceType: src.sourceType, sourceName: src.sourceName ?? undefined, sheetName: src.sheetName ?? undefined,
      grid: src.grid, includeRented: bool(f.includeRented), markMissingRented: bool(f.markMissingRented), defaultRoomType: f.defaultRoomType,
    }));
    if (src.sourceType === "gsheet" && f.url) await rememberPartnerSheetUrl(user, f.partnerId ?? "", f.url.trim());
  } catch (e) {
    return toActionError(e);
  }
  done();
  redirect(`/sources/import/${batchId}`);
}

export async function reanalyzeAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let message: string;
  try {
    const f = formToObject(fd);
    const mapping: Record<string, FieldKey | null> = {};
    for (const [k, v] of fd.entries()) {
      const m = k.match(/^map_(\d+)$/);
      if (!m || typeof v !== "string") continue;
      mapping[m[1]] = v === "" ? null : isFieldKey(v) ? v : null;
    }
    const headerRaw = f.headerRow;
    const headerRow = headerRaw === undefined || headerRaw === "auto" ? null : Number(headerRaw) - 1;
    const stats = await reanalyzeImportBatch(user, f.batchId ?? "", {
      mapping, headerRow: headerRow !== null && Number.isFinite(headerRow) ? Math.max(-1, headerRow) : null,
      includeRented: bool(f.includeRented), markMissingRented: bool(f.markMissingRented), defaultRoomType: f.defaultRoomType ?? null,
      resetEdits: bool(f.resetEdits),
    });
    message = `Đã phân tích lại: ${stats.total} dòng · ${stats.create} tạo mới · ${stats.update} cập nhật · ${stats.skip} bỏ qua · ${stats.review} cần duyệt.`;
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message };
}

export async function updateRowAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let message: string;
  try {
    const f = formToObject(fd);
    const res = await updateImportRow(user, f.rowId ?? "", {
      price: f.price, roomType: f.roomType, districtOld: fd.has("districtOld") ? f.districtOld ?? null : undefined,
      externalCode: fd.has("externalCode") ? f.externalCode ?? null : undefined,
      action: (f.action as "auto" | "import" | "skip" | undefined) ?? undefined,
    });
    message = res.issues.length ? `Đã lưu — còn ${res.issues.length} cảnh báo.` : "Đã lưu — dòng hợp lệ.";
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message };
}

export async function commitImportAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let message: string;
  try {
    const r = await commitImportBatch(user, String(fd.get("batchId") ?? ""));
    message = `Đã nhập: ${r.created} tin mới · ${r.updated} cập nhật · ${r.skipped} bỏ qua · ${r.review} chưa nhập (cần duyệt)${r.markedRented ? ` · ${r.markedRented} tin vắng mặt → Đã cho thuê` : ""}.`;
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message };
}

export async function cancelImportAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    await cancelImportBatch(user, String(fd.get("batchId") ?? ""));
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message: "Đã hủy lần nhập." };
}

// ============================================================================
// Tin phòng
// ============================================================================

export async function updateListingAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const f = formToObject(fd);
    const features: Record<string, string> = {};
    for (const k of Object.keys(ROOM_FEATURES)) if (f[`feature_${k}`]) features[k] = f[`feature_${k}`]!;
    await updateListing(user, f.listingId ?? "", {
      externalCode: f.externalCode, buildingName: f.buildingName, address: f.address, wardNew: f.wardNew, wardOld: f.wardOld,
      districtOld: f.districtOld, marketZone: f.marketZone, propertyType: f.propertyType ?? "", roomType: f.roomType ?? "",
      areaM2: f.areaM2, price: f.price ?? "", priceNote: f.priceNote, depositMonths: f.depositMonths, serviceFeeNote: f.serviceFeeNote,
      status: f.status ?? "", availableFrom: f.availableFrom, commissionText: f.commissionText, commissionPct: f.commissionPct,
      photosUrl: f.photosUrl, contactNote: f.contactNote, note: f.note, features,
    });
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message: "Đã lưu tin phòng." };
}

export async function setListingStatusAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  try {
    const f = formToObject(fd);
    await setListingStatus(user, f.listingId ?? "", f.status ?? "", f.availableFrom ?? null);
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message: "Đã đổi trạng thái." };
}

export async function setListingPriceAction(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let price: number;
  try {
    const f = formToObject(fd);
    price = await setListingPrice(user, f.listingId ?? "", f.price ?? "");
  } catch (e) {
    return toActionError(e);
  }
  done();
  return { ok: true, message: `Giá mới ${formatVND(price)}` };
}
