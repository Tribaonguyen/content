import { describe, expect, it } from "vitest";
import type { InventoryItem } from "@/core/inventory-logic";
import {
  advanceStage, canSeeLead, canSeeLeadPhone, chipsToNeeds, clampHoldHours, computeCommission, computeSalesShare, countRejectReasons,
  dayLabel, decideRetention, deriveCommissionStatus, displayPhone, groupByDay, isHoldActive, isProtected, isValidPhone, normalizePhone,
  parseInventoryParams, parseItemRef, parseLocalDateTime, retentionUntil, shareMessage, stageAfterViewing, startOfWeek, toInventoryFilter,
  toLocalDateTimeInput, type LeadOwnership,
} from "./logic";
import { passesHardFilter, scoreItem, suggestItems, type LeadNeedsInput } from "./matching";
import { PUBLIC_ITEM_FIELDS, toPublicItem } from "./public-item";

const NOW = new Date("2026-11-29T10:00:00+07:00");
const daysAgo = (n: number) => new Date(NOW.getTime() - n * 86_400_000);

describe("chuẩn hóa SĐT", () => {
  it("bỏ ký tự, +84 → 0", () => {
    expect(normalizePhone("+84 900.456-001")).toBe("0900456001");
    expect(normalizePhone("(+84) 90 045 6001")).toBe("0900456001");
    expect(normalizePhone("0084900456001")).toBe("0900456001");
    expect(normalizePhone("84900456001")).toBe("0900456001");
    expect(normalizePhone("0900 456 001")).toBe("0900456001");
    expect(normalizePhone("900456001")).toBe("0900456001");
    expect(normalizePhone("028 3822 1234")).toBe("02838221234");
    expect(normalizePhone("abc")).toBe("");
    expect(normalizePhone(null)).toBe("");
  });
  it("kiểm tra hợp lệ & che", () => {
    expect(isValidPhone("0900456001")).toBe(true);
    expect(isValidPhone("12345")).toBe(false);
    expect(displayPhone("0900456001", true)).toBe("0900456001");
    expect(displayPhone("0900456001", false)).toBe("0900•••001");
  });
});

describe("luật giữ khách 14 ngày", () => {
  const lead = (o: Partial<LeadOwnership>): LeadOwnership => ({
    id: "L1", ownerId: "S1", ownerName: "Ngô Gia Bán", stage: "contacted", archivedAt: null, lastActivityAt: daysAgo(1), ...o,
  });

  it("không trùng → tạo mới; lead lưu trữ / thất bại bị bỏ qua", () => {
    expect(decideRetention([], "S2", NOW)).toEqual({ kind: "create" });
    expect(decideRetention([lead({ stage: "lost" }), lead({ id: "L2", archivedAt: daysAgo(2) })], "S2", NOW)).toEqual({ kind: "create" });
  });

  it("sale khác còn trong 14 ngày → chặn, kèm tên sale và hạn", () => {
    const d = decideRetention([lead({ lastActivityAt: daysAgo(13) })], "S2", NOW);
    expect(d.kind).toBe("blocked");
    if (d.kind === "blocked") {
      expect(d.ownerName).toBe("Ngô Gia Bán");
      expect(d.until.getTime()).toBe(daysAgo(13).getTime() + 14 * 86_400_000);
    }
    // Lead đã chốt (won) vẫn tính là đang hoạt động
    expect(decideRetention([lead({ stage: "won" })], "S2", NOW).kind).toBe("blocked");
  });

  it("quá 14 ngày không tương tác → cho nhận lại", () => {
    const d = decideRetention([lead({ lastActivityAt: daysAgo(15) })], "S2", NOW);
    expect(d).toMatchObject({ kind: "reclaim", leadId: "L1", previousOwnerId: "S1" });
    expect(isProtected(lead({ lastActivityAt: daysAgo(14.01) }), NOW)).toBe(false);
    expect(isProtected(lead({ lastActivityAt: daysAgo(13.99) }), NOW)).toBe(true);
    expect(retentionUntil(daysAgo(0)).getTime()).toBe(NOW.getTime() + 14 * 86_400_000);
  });

  it("lead pool → ai cũng nhận; lead của chính mình → mở lại lead đó", () => {
    expect(decideRetention([lead({ ownerId: null, ownerName: null })], "S2", NOW)).toEqual({ kind: "claim_pool", leadId: "L1" });
    expect(decideRetention([lead({})], "S1", NOW)).toEqual({ kind: "mine", leadId: "L1" });
    // Ưu tiên chặn nếu có cả lead pool lẫn lead đang được bảo vệ
    expect(decideRetention([lead({ id: "P", ownerId: null }), lead({ id: "G" })], "S2", NOW).kind).toBe("blocked");
  });

  it("quyền thấy lead & SĐT", () => {
    const sale = { id: "S2", viewAll: false };
    const mgr = { id: "M", viewAll: true };
    expect(canSeeLead(sale, { ownerId: "S1" })).toBe(false);
    expect(canSeeLead(sale, { ownerId: null })).toBe(true);
    expect(canSeeLead(sale, { ownerId: "S2" })).toBe(true);
    expect(canSeeLead(mgr, { ownerId: "S1" })).toBe(true);
    expect(canSeeLeadPhone(sale, { ownerId: null })).toBe(false); // pool: che SĐT tới khi nhận khách
    expect(canSeeLeadPhone(sale, { ownerId: "S2" })).toBe(true);
    expect(canSeeLeadPhone(mgr, { ownerId: "S1" })).toBe(true);
  });
});

describe("giai đoạn, giữ chỗ, hoa hồng", () => {
  it("chỉ tiến giai đoạn, không lùi; won/lost giữ nguyên", () => {
    expect(advanceStage("new", "viewing")).toBe("viewing");
    expect(advanceStage("negotiating", "contacted")).toBe("negotiating");
    expect(advanceStage("won", "viewing")).toBe("won");
    expect(stageAfterViewing("viewing", "done", "interested")).toBe("negotiating");
    expect(stageAfterViewing("contacted", "done", "rejected")).toBe("viewing");
    expect(stageAfterViewing("viewing", "no_show", null)).toBe("viewing");
  });
  it("giữ chỗ 1–24h, mặc định 2h; hết giờ tự hết hiệu lực", () => {
    expect(clampHoldHours(undefined)).toBe(2);
    expect(clampHoldHours(48)).toBe(24);
    expect(clampHoldHours(0)).toBe(1);
    expect(isHoldActive({ releasedAt: null, expiresAt: new Date(NOW.getTime() + 1000) }, NOW)).toBe(true);
    expect(isHoldActive({ releasedAt: null, expiresAt: new Date(NOW.getTime() - 1000) }, NOW)).toBe(false);
    expect(isHoldActive({ releasedAt: NOW, expiresAt: new Date(NOW.getTime() + 1000) }, NOW)).toBe(false);
  });
  it("hoa hồng số nguyên VND & trạng thái tự suy ra", () => {
    expect(computeCommission(4_250_000, 50)).toBe(2_125_000);
    expect(computeCommission(3_333_333, 40)).toBe(1_333_333);
    expect(computeSalesShare(2_125_000, 60)).toBe(1_275_000);
    expect(deriveCommissionStatus(2_000_000, 0)).toBe("pending");
    expect(deriveCommissionStatus(2_000_000, 500_000)).toBe("partial");
    expect(deriveCommissionStatus(2_000_000, 2_000_000)).toBe("received");
    expect(deriveCommissionStatus(2_000_000, 2_000_000, "cancelled")).toBe("cancelled");
  });
});

describe("tiện ích ngày & URL", () => {
  it("datetime-local theo giờ VN", () => {
    const d = parseLocalDateTime("2026-11-30T14:05")!;
    expect(d.toISOString()).toBe("2026-11-30T07:05:00.000Z");
    expect(toLocalDateTimeInput(d)).toBe("2026-11-30T14:05");
    expect(parseLocalDateTime("30/11")).toBeNull();
  });
  it("nhãn ngày, nhóm theo ngày, đầu tuần", () => {
    expect(dayLabel("2026-11-29", "2026-11-29")).toBe("Hôm nay");
    expect(dayLabel("2026-11-30", "2026-11-29")).toBe("Ngày mai");
    expect(dayLabel("2026-12-02", "2026-11-29")).toBe("Thứ 4, 02/12");
    const g = groupByDay([new Date("2026-11-29T23:30:00+07:00"), new Date("2026-11-29T08:00:00+07:00"), new Date("2026-11-30T01:00:00+07:00")], (d) => d);
    expect(g.map((x) => [x.day, x.items.length])).toEqual([["2026-11-29", 2], ["2026-11-30", 1]]);
    expect(startOfWeek("2026-11-29")).toBe("2026-11-23"); // CN → thứ 2 tuần đó
    expect(startOfWeek("2026-11-23")).toBe("2026-11-23");
  });
  it("tham số kho phòng: giá '4tr5', chip tiêu chí, nhiều quận", () => {
    const p = parseInventoryParams({ pmin: "3tr", pmax: "4tr5", d: ["Bình Thạnh", "Gò Vấp"], f: ["window", "pet", "hack"], hh: "1", sort: "x", source: "external" });
    const f = toInventoryFilter(p);
    expect(f.priceMin).toBe(3_000_000);
    expect(f.priceMax).toBe(4_500_000);
    expect(f.districts).toEqual(["Bình Thạnh", "Gò Vấp"]);
    expect(f.features).toEqual({ window: "troi", pet: "co" });
    expect(f.hideHeld).toBe(true);
    expect(f.sort).toBe("price_asc");
    expect(f.source).toBe("external");
    expect(chipsToNeeds(["furniture", "ev"])).toEqual({ furniture: "full", ev: "co" });
  });
  it("tham chiếu mặt hàng & lý do từ chối & tin nhắn", () => {
    expect(parseItemRef("room:5B3C1D2E-1111-4222-8333-944455556666")).toEqual({ kind: "room", id: "5b3c1d2e-1111-4222-8333-944455556666" });
    expect(parseItemRef("room:abc")).toBeNull();
    expect(countRejectReasons([{ rejectReasons: ["gia", "cua_so"] }, { rejectReasons: ["gia"] }, { rejectReasons: [] }]))
      .toEqual([{ reason: "gia", count: 2 }, { reason: "cua_so", count: 1 }]);
    const msg = shareMessage({ customerName: "Phạm Minh Khoa", title: "Studio Bình Thạnh", url: "https://x/s/abc", count: 3, salesName: "Bán", salesPhone: "0900", expiresAt: NOW });
    expect(msg).toContain("Chào anh/chị Khoa");
    expect(msg).toContain("https://x/s/abc");
  });
});

/* ============================== Gợi ý phòng ============================== */

function item(o: Partial<InventoryItem>): InventoryItem {
  return {
    key: `listing:${o.id ?? "x"}`, kind: "listing", id: "x", title: "T", code: "101", sourceLabel: "Nguồn ngoài · Đối tác A",
    buildingId: null, buildingName: "12 Đường bí mật", partnerId: "P1", partnerName: "Đối tác A", propertyType: "chdv", roomType: "studio",
    areaM2: 22, price: 4_500_000, floorPrice: 4_100_000, depositAmount: 4_500_000, depositMonths: 1,
    districtOld: "Bình Thạnh", wardNew: "Phường Thạnh Mỹ Tây", wardOld: null, marketZone: null,
    addressApprox: "Phường Thạnh Mỹ Tây, Bình Thạnh", addressFull: "12 Đường bí mật, Phường Thạnh Mỹ Tây, Bình Thạnh",
    availableFrom: null, availability: "now", features: { window: "troi", furniture: "full" },
    commissionPct: 50, commissionEstimate: 2_250_000, commissionText: "50% tháng đầu", serviceFeeNote: "Điện 4k",
    photosUrl: "https://example.com/album", contactNote: "Chị Hạnh 0900123001", salesNote: "Không chia hoa hồng nếu bỏ cọc",
    note: "ghi chú nội bộ", hold: { id: "h", salesId: "s", salesName: "Sale X", leadId: null, expiresAt: NOW }, updatedAt: NOW,
    ...o,
  };
}

const LEAD: LeadNeedsInput = {
  budgetMin: 4_000_000, budgetMax: 5_000_000, desiredAreas: ["Bình Thạnh", "Phú Nhuận"], roomTypes: ["studio"],
  moveInDate: "2026-12-05", needs: { mustHave: { window: "troi" }, niceToHave: { balcony: "co" } },
};
const TODAY = "2026-11-29";

describe("gợi ý phòng", () => {
  it("lọc cứng: tiêu chí bắt buộc, loại phòng, giá ≤ 110% ngân sách, khu vực", () => {
    expect(passesHardFilter(item({}), LEAD)).toBe(true);
    expect(passesHardFilter(item({ features: { window: "khong" } }), LEAD)).toBe(false);
    expect(passesHardFilter(item({ roomType: "1pn" }), LEAD)).toBe(false);
    expect(passesHardFilter(item({ price: 5_500_000 }), LEAD)).toBe(true); // = 110%
    expect(passesHardFilter(item({ price: 5_500_001 }), LEAD)).toBe(false);
    expect(passesHardFilter(item({ districtOld: "Quận 3" }), LEAD)).toBe(false);
    expect(passesHardFilter(item({ districtOld: "Q. Phú Nhuận" }), LEAD)).toBe(true);
    expect(passesHardFilter(item({ districtOld: "Quận 3" }), { ...LEAD, desiredAreas: [] })).toBe(true);
  });

  it("chấm điểm 40/25/20/15 + lý do khớp/lệch", () => {
    const perfect = scoreItem(item({ features: { window: "troi", furniture: "full", balcony: "co" } }), LEAD, TODAY);
    expect(perfect.score).toBe(100);
    expect(perfect.reasons.map((r) => r.text)).toEqual(expect.arrayContaining(["Trong ngân sách", "Đúng quận Bình Thạnh", "Trống kịp ngày dọn vào"]));

    const over = scoreItem(item({ price: 5_300_000 }), LEAD, TODAY);
    expect(over.breakdown.budget).toBe(28); // vượt 6% → 40 − 12
    expect(over.reasons.some((r) => r.text === "Vượt ngân sách 300k" && r.tone === "bad")).toBe(true);
    expect(over.breakdown.niceToHave).toBe(0);
    expect(over.reasons.some((r) => r.text === "Thiếu ban công")).toBe(true);

    const second = scoreItem(item({ districtOld: "Phú Nhuận" }), LEAD, TODAY);
    expect(second.breakdown.area).toBe(25);
    const zone = scoreItem(item({ districtOld: "Quận 12", marketZone: "Gò Vấp – quanh ĐH Công nghiệp" }), { ...LEAD, desiredAreas: ["Gò Vấp – quanh ĐH Công nghiệp"] }, TODAY);
    expect(zone.breakdown.area).toBe(22);
    expect(zone.reasons.some((r) => r.text === "Đúng khu vực Gò Vấp – quanh ĐH Công nghiệp")).toBe(true);

    const late = scoreItem(item({ availableFrom: "2026-12-15" }), LEAD, TODAY);
    expect(late.breakdown.availability).toBe(5); // trễ 10 ngày
    expect(late.reasons.some((r) => r.text === "Trống sau ngày dọn vào 10 ngày")).toBe(true);
  });

  it("HOA HỒNG KHÔNG ảnh hưởng điểm hay thứ hạng", () => {
    const a = item({ id: "a", key: "listing:a", price: 4_800_000, commissionPct: 10, commissionEstimate: 480_000 });
    const b = item({ id: "b", key: "listing:b", price: 4_600_000, commissionPct: 100, commissionEstimate: 4_600_000 });
    const c = item({ id: "c", key: "listing:c", price: 4_200_000, features: { window: "troi", balcony: "co" }, commissionPct: null, commissionEstimate: null });
    const base = suggestItems([a, b, c], LEAD, TODAY).map((r) => [r.item.id, r.score]);
    // Đảo hoa hồng giữa các phòng → điểm & thứ tự y hệt
    const swapped = suggestItems([
      { ...a, commissionPct: 200, commissionEstimate: 9_600_000 },
      { ...b, commissionPct: 0, commissionEstimate: 0 },
      { ...c, commissionPct: 300, commissionEstimate: 12_600_000 },
    ], LEAD, TODAY).map((r) => [r.item.id, r.score]);
    expect(swapped).toEqual(base);
    expect(base[0][0]).toBe("c");
    // Hai phòng chỉ khác hoa hồng → cùng điểm
    expect(scoreItem(item({ commissionPct: 0 }), LEAD, TODAY)).toEqual(scoreItem(item({ commissionPct: 99, commissionEstimate: 9e6 }), LEAD, TODAY));
  });

  it("giới hạn top N", () => {
    const many = Array.from({ length: 15 }, (_, i) => item({ id: String(i), key: `listing:${i}`, price: 4_000_000 + i * 10_000 }));
    expect(suggestItems(many, LEAD, TODAY, 10)).toHaveLength(10);
  });
});

/* ============================== Trang công khai ============================== */

describe("toPublicItem — chỉ trường được phép", () => {
  const src = item({ id: "abc", kind: "room", key: "room:abc", buildingId: "B1", buildingName: "An Phát Gò Vấp", partnerId: null, partnerName: null, features: { window: "troi", secret: "0900999888", pet: "co" } as InventoryItem["features"] });
  const pub = toPublicItem(src, "share-item-1");
  const json = JSON.stringify(pub);

  it("chỉ có các khóa trong danh sách trắng", () => {
    expect(Object.keys(pub).sort()).toEqual([...PUBLIC_ITEM_FIELDS].sort());
    for (const k of ["addressFull", "floorPrice", "contactNote", "salesNote", "commissionPct", "commissionEstimate", "commissionText", "partnerName", "partnerId", "hold", "buildingName", "title", "code", "sourceLabel", "note", "id", "key", "buildingId"]) {
      expect(pub).not.toHaveProperty(k);
    }
  });

  it("không lộ giá trị nhạy cảm trong dữ liệu trả ra", () => {
    for (const secret of ["12 Đường bí mật", "4100000", "Chị Hạnh", "0900123001", "Không chia hoa hồng", "50% tháng đầu", "Đối tác A", "Sale X", "An Phát Gò Vấp", "ghi chú nội bộ", "0900999888"]) {
      expect(json).not.toContain(secret);
    }
    expect(pub.addressApprox).toBe("Phường Thạnh Mỹ Tây, Bình Thạnh");
    expect(pub.features).toEqual({ window: "troi", pet: "co" });
    expect(pub.ref).toBe("share-item-1");
  });

  it("link ảnh chỉ nhận http(s)", () => {
    expect(toPublicItem(item({ photosUrl: "javascript:alert(1)" }), "r").photosUrl).toBeNull();
    expect(toPublicItem(item({ photosUrl: "https://drive.google.com/x" }), "r").photosUrl).toBe("https://drive.google.com/x");
  });
});
