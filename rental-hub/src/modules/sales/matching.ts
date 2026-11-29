/**
 * GỢI Ý PHÒNG HỢP KHÁCH — logic thuần.
 *  1) Lọc cứng: tiêu chí bắt buộc (needs.mustHave), loại phòng (nếu có), giá ≤ budgetMax × 1,1, quận/khu vực (nếu có).
 *  2) Chấm điểm /100: 40 ngân sách + 25 khu vực + 20 tiêu chí ưu tiên + 15 ngày trống so với ngày dọn vào.
 * HOA HỒNG KHÔNG ĐƯỢC VÀO ĐIỂM hay thứ hạng (chỉ hiển thị cột riêng) — tránh sale ưu tiên phòng lợi cho mình thay vì hợp khách.
 */
import { diffDays } from "@/core/format";
import { foldVietnamese, normalizeDistrict, type InventoryItem } from "@/core/inventory-logic";
import { ROOM_TYPES } from "@/core/labels";
import { BUDGET_TOLERANCE, featureLabel, moneyDelta } from "./logic";

export type LeadNeedsInput = {
  budgetMin: number | null;
  budgetMax: number | null;
  desiredAreas: string[];
  roomTypes: string[];
  moveInDate: string | null;
  needs: { mustHave?: Record<string, string>; niceToHave?: Record<string, string> } | null;
};

/** Trường của mặt hàng dùng để chấm — cố ý KHÔNG có commission*. */
export type MatchableItem = Pick<InventoryItem, "key" | "price" | "roomType" | "districtOld" | "marketZone" | "availableFrom" | "features">;

export type MatchReason = { text: string; tone: "good" | "bad" | "neutral" };
export type MatchBreakdown = { budget: number; area: number; niceToHave: number; availability: number };
export type MatchResult<T> = { item: T; score: number; breakdown: MatchBreakdown; reasons: MatchReason[] };

const W = { budget: 40, area: 25, niceToHave: 20, availability: 15 } as const;

/** Khu vực khách mong muốn khớp với mặt hàng: ưu tiên khớp quận, sau đó khớp khu vực thị trường. */
function areaMatchIndex(item: MatchableItem, areas: string[]): { label: string; by: "district" | "zone" } | null {
  const d = normalizeDistrict(item.districtOld);
  const z = foldVietnamese(item.marketZone);
  if (d) for (const a of areas) if (normalizeDistrict(a) === d) return { label: item.districtOld ?? a, by: "district" };
  if (z) for (const a of areas) if (foldVietnamese(a) === z) return { label: item.marketZone ?? a, by: "zone" };
  return null;
}

/** Lọc cứng. */
export function passesHardFilter(item: MatchableItem, lead: LeadNeedsInput): boolean {
  for (const [k, v] of Object.entries(lead.needs?.mustHave ?? {})) {
    if (!v) continue;
    if (String(item.features?.[k] ?? "") !== v) return false;
  }
  if (lead.roomTypes.length && !lead.roomTypes.includes(item.roomType)) return false;
  if (lead.budgetMax && lead.budgetMax > 0 && item.price > Math.round(lead.budgetMax * BUDGET_TOLERANCE)) return false;
  if (lead.desiredAreas.length && !areaMatchIndex(item, lead.desiredAreas)) return false;
  return true;
}

/** Chấm điểm 1 mặt hàng (giả định đã qua lọc cứng). */
export function scoreItem(item: MatchableItem, lead: LeadNeedsInput, today: string): { score: number; breakdown: MatchBreakdown; reasons: MatchReason[] } {
  const reasons: MatchReason[] = [];

  // 1) Ngân sách — 40
  let budget: number = W.budget;
  const min = lead.budgetMin && lead.budgetMin > 0 ? lead.budgetMin : null;
  const max = lead.budgetMax && lead.budgetMax > 0 ? lead.budgetMax : null;
  if (max !== null && item.price > max) {
    const over = item.price - max;
    budget = Math.max(0, W.budget - (over / max) * 200); // vượt 5% → 30đ, vượt 10% → 20đ
    reasons.push({ text: `Vượt ngân sách ${moneyDelta(over)}`, tone: "bad" });
  } else if (min !== null && item.price < min) {
    const under = min - item.price;
    budget = Math.max(20, W.budget - (under / min) * 100);
    reasons.push({ text: `Rẻ hơn mức tối thiểu ${moneyDelta(under)}`, tone: "neutral" });
  } else if (min !== null || max !== null) {
    reasons.push({ text: "Trong ngân sách", tone: "good" });
  }

  // 2) Khu vực — 25 (đúng quận: đủ điểm; chỉ khớp khu vực thị trường: 22 vì kém chính xác hơn)
  let area: number = W.area;
  if (lead.desiredAreas.length) {
    const m = areaMatchIndex(item, lead.desiredAreas);
    if (m) {
      area = m.by === "district" ? W.area : 22;
      reasons.push({ text: m.by === "district" ? `Đúng quận ${m.label}` : `Đúng khu vực ${m.label}`, tone: "good" });
    } else {
      area = 0;
      reasons.push({ text: "Ngoài khu vực mong muốn", tone: "bad" });
    }
  }
  if (lead.roomTypes.length && lead.roomTypes.includes(item.roomType)) {
    reasons.push({ text: `Đúng loại ${ROOM_TYPES[item.roomType] ?? item.roomType}`, tone: "good" });
  }
  for (const [k, v] of Object.entries(lead.needs?.mustHave ?? {})) {
    if (v && String(item.features?.[k] ?? "") === v) reasons.push({ text: featureLabel(k, v), tone: "good" });
  }

  // 3) Tiêu chí ưu tiên — 20
  let nice: number = W.niceToHave;
  const wants = Object.entries(lead.needs?.niceToHave ?? {}).filter(([, v]) => !!v);
  if (wants.length) {
    let hit = 0;
    for (const [k, v] of wants) {
      if (String(item.features?.[k] ?? "") === v) {
        hit++;
        reasons.push({ text: `Có ${featureLabel(k, v).toLowerCase()}`, tone: "good" });
      } else {
        reasons.push({ text: `Thiếu ${featureLabel(k, v).toLowerCase()}`, tone: "bad" });
      }
    }
    nice = (W.niceToHave * hit) / wants.length;
  }

  // 4) Ngày trống so với ngày dọn vào — 15
  let avail: number = W.availability;
  const freeOn = item.availableFrom && item.availableFrom > today ? item.availableFrom : today;
  const target = lead.moveInDate && lead.moveInDate > today ? lead.moveInDate : today;
  const late = diffDays(target, freeOn);
  if (late > 0) {
    avail = Math.max(0, W.availability - late);
    reasons.push({ text: `Trống sau ngày dọn vào ${late} ngày`, tone: "bad" });
  } else if (lead.moveInDate) {
    reasons.push({ text: "Trống kịp ngày dọn vào", tone: "good" });
  }

  const breakdown = { budget: Math.round(budget), area: Math.round(area), niceToHave: Math.round(nice), availability: Math.round(avail) };
  const score = Math.max(0, Math.min(100, breakdown.budget + breakdown.area + breakdown.niceToHave + breakdown.availability));
  return { score, breakdown, reasons };
}

/**
 * Gợi ý phòng: lọc cứng → chấm điểm → xếp hạng (điểm giảm dần, cùng điểm → giá thấp hơn, rồi theo key).
 * Thứ hạng chỉ phụ thuộc điểm/giá/key — hoa hồng không tham gia.
 */
export function suggestItems<T extends MatchableItem>(items: T[], lead: LeadNeedsInput, today: string, limit = 10): MatchResult<T>[] {
  return items
    .filter((it) => passesHardFilter(it, lead))
    .map((item) => ({ item, ...scoreItem(item, lead, today) }))
    .sort((a, b) => b.score - a.score || a.item.price - b.item.price || a.item.key.localeCompare(b.item.key))
    .slice(0, limit);
}
