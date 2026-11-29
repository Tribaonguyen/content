import { describe, expect, it } from "vitest";
import type { InventoryItem } from "@/core/inventory-logic";
import {
  buildBoardCards, buildUpdateNotice, buildZaloText, cardSummary, cellState, commissionChip, countStates, externalGroupKey,
  groupByFloor, isPolicyEmpty, parsePolicyForm, phoneIn, policyFromLegacy, policyToForm, toPublicPolicy, type ZaloInput,
} from "./logic";

const today = "2026-11-29";

describe("cellState — màu ô theo trạng thái", () => {
  it("ưu tiên: bảo trì > đã thuê > đang giữ > sắp trống > trống", () => {
    expect(cellState({ status: "maintenance", availableFrom: null }, true, today)).toBe("maintenance");
    expect(cellState({ status: "occupied", availableFrom: null }, true, today)).toBe("occupied");
    expect(cellState({ status: "reserved", availableFrom: null }, false, today)).toBe("held");
    expect(cellState({ status: "vacant", availableFrom: null }, true, today)).toBe("held");
    expect(cellState({ status: "notice", availableFrom: "2026-12-10" }, false, today)).toBe("soon");
    expect(cellState({ status: "notice", availableFrom: "2026-11-20" }, false, today)).toBe("vacant");
    expect(cellState({ status: "vacant", availableFrom: null }, false, today)).toBe("vacant");
  });
});

describe("groupByFloor — sơ đồ phòng", () => {
  it("tầng cao ở trên, mã phòng sắp xếp tự nhiên", () => {
    const cells = [
      { floor: 1, code: "110", state: "vacant" as const }, { floor: 5, code: "506", state: "held" as const },
      { floor: 1, code: "102", state: "occupied" as const }, { floor: 5, code: "502", state: "vacant" as const },
      { floor: 0, code: "G01", state: "maintenance" as const },
    ];
    const g = groupByFloor(cells);
    expect(g.map((f) => f.label)).toEqual(["Tầng 5", "Tầng 1", "Trệt"]);
    expect(g[0].cells.map((c) => c.code)).toEqual(["502", "506"]);
    expect(g[1].cells.map((c) => c.code)).toEqual(["102", "110"]);
    expect(countStates(cells)).toEqual({ vacant: 2, soon: 0, held: 1, occupied: 1, maintenance: 1 });
  });
});

describe("hoa hồng & thẻ bảng hàng", () => {
  it("commissionChip", () => {
    expect(commissionChip({ commissionTiers: [{ term: "6 tháng", pct: 50 }, { term: "12 tháng", pct: 80 }] })).toBe("HH 50–80%");
    expect(commissionChip({ commissionTiers: [{ term: "12 tháng", pct: 60 }] })).toBe("HH 60%");
    expect(commissionChip(null, 40)).toBe("HH 40%");
    expect(commissionChip({}, null)).toBeNull();
  });

  const item = (o: Partial<InventoryItem>): InventoryItem => ({
    key: `${o.kind ?? "room"}:${o.id}`, kind: "room", id: "x", title: "t", code: "101", sourceLabel: "", buildingId: null, buildingName: null,
    partnerId: null, partnerName: null, propertyType: "chdv", roomType: "studio", areaM2: 20, price: 4_000_000, floorPrice: null,
    depositAmount: null, depositMonths: null, districtOld: "Gò Vấp", wardNew: null, wardOld: "Phường 7", marketZone: null, addressApprox: "",
    addressFull: null, availableFrom: null, availability: "now", features: {}, commissionPct: null, commissionEstimate: null, commissionText: null,
    serviceFeeNote: null, photosUrl: null, contactNote: null, salesNote: null, note: null, hold: null, updatedAt: new Date("2026-11-01"), ...o,
  });

  it("gom phòng theo tòa / nguồn ngoài theo đối tác + địa chỉ; nhiều phòng trống lên trước", () => {
    const items = [
      item({ id: "a", buildingId: "B1", buildingName: "Tòa A", price: 5_300_000 }),
      item({ id: "b", buildingId: "B1", buildingName: "Tòa A", price: 4_300_000, availability: "soon", availableFrom: "2026-12-05" }),
      item({ id: "c", buildingId: "B1", buildingName: "Tòa A", price: 3_000_000, hold: { id: "h", salesId: "s", salesName: "An", leadId: null, expiresAt: new Date() } }),
      item({ id: "d", kind: "listing", partnerId: "P1", partnerName: "Nhà Xinh", buildingName: "12/3 Xô Viết Nghệ Tĩnh", commissionText: "40–80% tháng đầu", updatedAt: new Date("2026-11-20") }),
      item({ id: "e", kind: "listing", partnerId: "P1", partnerName: "Nhà Xinh", buildingName: "12/3 Xô Viết Nghệ Tĩnh" }),
    ];
    const cards = buildBoardCards(items, { today, commissionOf: () => "HH 50–80%" });
    expect(cards).toHaveLength(2);
    // cùng 2 phòng trống → mới cập nhật lên trước (nguồn ngoài cập nhật 20/11)
    const [x, a] = cards;
    expect(a.title).toBe("Tòa A");
    expect(a.count).toBe(2);
    expect(a.heldCount).toBe(1);
    expect(a.soonCount).toBe(1);
    expect(a.minPrice).toBe(4_300_000); // phòng đang giữ không tính
    expect(a.commission).toBe("HH 50–80%");
    expect(a.href).toBe("/sales/board/B1");
    expect(cardSummary(a)).toBe("2 phòng trống · từ 4,3tr");
    expect(x.kind).toBe("external");
    expect(x.commission).toBe("HH 40–80%");
    expect(x.href).toContain(`/sales/board/nguon/P1?a=${externalGroupKey(items[3])}`);
    expect(externalGroupKey(items[3])).toBe("12-3-xo-viet-nghe-tinh");
  });
});

describe("form chính sách", () => {
  it("đọc danh sách mỗi dòng, phí 'Tên | Giá', hoa hồng 'Kỳ hạn | %'", () => {
    const { policy, errors } = parsePolicyForm({
      fees: "Điện | 4.000đ/kWh\n- Nước | 100.000đ/người\n\n",
      amenities: "Máy giặt chung\nCamera\nmáy giặt chung",
      furniture: "", deposit: " Cọc 1 tháng ", occupancy: "3 người/phòng – 2 xe/phòng",
      rules: "Không thú cưng", commission: "6 tháng | 50\n12 tháng | 80%", note: "",
    });
    expect(errors).toEqual({});
    expect(policy.fees).toEqual([{ label: "Điện", price: "4.000đ/kWh" }, { label: "Nước", price: "100.000đ/người" }]);
    expect(policy.amenities).toEqual(["Máy giặt chung", "Camera"]);
    expect(policy.furniture).toBeUndefined();
    expect(policy.deposit).toBe("Cọc 1 tháng");
    expect(policy.commissionTiers).toEqual([{ term: "6 tháng", pct: 50 }, { term: "12 tháng", pct: 80 }]);
    expect(policy.note).toBeUndefined();
    // khứ hồi
    expect(parsePolicyForm(policyToForm(policy)).policy).toEqual(policy);
  });

  it("báo lỗi dòng sai định dạng", () => {
    const r = parsePolicyForm({ fees: "Điện 4k", commission: "12 tháng | nhiều" });
    expect(r.errors.fees).toContain("Tên | Giá");
    expect(r.errors.commission).toContain("Kỳ hạn | %");
    expect(parsePolicyForm({ commission: "6 tháng | 500" }).errors.commission).toBeTruthy();
  });

  it("rỗng / gợi ý từ cột cũ / phần công khai", () => {
    expect(isPolicyEmpty(null)).toBe(true);
    expect(isPolicyEmpty({ rules: ["x"] })).toBe(false);
    expect(policyFromLegacy(50, "Cọc 1 tháng")).toEqual({ commissionTiers: [{ term: "Tháng đầu", pct: 50 }], note: "Cọc 1 tháng" });
    const pub = toPublicPolicy({ fees: [{ label: "Điện", price: "4k" }], rules: ["A"], commissionTiers: [{ term: "6 tháng", pct: 50 }], note: "nội bộ" });
    expect(pub).toEqual({ fees: [{ label: "Điện", price: "4k" }], rules: ["A"] });
    expect(JSON.stringify(pub)).not.toContain("nội bộ");
    expect(toPublicPolicy({ commissionTiers: [{ term: "x", pct: 1 }] })).toBeNull();
  });
});

describe("tin Zalo", () => {
  const base: Omit<ZaloInput, "audience"> = {
    title: "Nhà demo Hàng Xanh", area: "Thủ Đức · Phường Linh Trung", addressFull: "45 Đường số 9, Phường Linh Xuân",
    rooms: [
      { code: "504", roomType: "studio", price: 5_300_000, availableFrom: null, areaM2: 25 },
      { code: "203", roomType: "1pn", price: 4_300_000, availableFrom: "2026-12-05" },
    ],
    policy: {
      fees: [{ label: "Điện", price: "4.000đ/kWh" }, { label: "Nước", price: "100.000đ/người" }],
      deposit: "Cọc 1 tháng", occupancy: "3 người/phòng – 2 xe/phòng", rules: ["Không nuôi thú cưng", "Không bếp gas"],
      commissionTiers: [{ term: "6 tháng", pct: 50 }, { term: "12 tháng", pct: 80 }], note: "Hủy cọc chia 50/50",
    },
    contact: "Chị Hà 0900777888",
    today,
  };

  it("bản NHÓM SALE: có địa chỉ đầy đủ, phòng (rẻ trước), phí, cọc, quy định, hoa hồng, ghi chú", () => {
    const t = buildZaloText({ ...base, audience: "team" });
    expect(t.split("\n")[0]).toBe("🏢 NHÀ DEMO HÀNG XANH — Thủ Đức · Phường Linh Trung");
    expect(t).toContain("📍 45 Đường số 9");
    expect(t).toContain("🔑 Phòng trống (2):");
    expect(t.indexOf("P.203")).toBeLessThan(t.indexOf("P.504"));
    expect(t).toContain("• P.203 · 1PN · 4,3tr · trống 05/12");
    expect(t).toContain("• P.504 · Studio · 25m² · 5,3tr · trống ngay");
    expect(t).toContain("💡 Phí DV: Điện 4.000đ/kWh · Nước 100.000đ/người");
    expect(t).toContain("💰 Cọc: Cọc 1 tháng");
    expect(t).toContain("⛔ Không nuôi thú cưng · Không bếp gas");
    expect(t).toContain("🎁 Hoa hồng: HĐ 6 tháng 50% · HĐ 12 tháng 80%");
    expect(t).toContain("Hủy cọc chia 50/50");
    expect(t).toContain("0900777888");
    expect(t).not.toMatch(/\n{3,}/);
  });

  it("bản KHÁCH: không hoa hồng, không ghi chú/địa chỉ chi tiết/liên hệ quản lý; có link", () => {
    const t = buildZaloText({ ...base, audience: "customer", shareUrl: "https://app.vn/s/abc" });
    expect(t).not.toContain("Hoa hồng");
    expect(t).not.toContain("50%");
    expect(t).not.toContain("Hủy cọc chia");
    expect(t).not.toContain("45 Đường số 9");
    expect(t).not.toContain("0900777888");
    expect(t).toContain("Thủ Đức");
    expect(t).toContain("💰 Cọc: Cọc 1 tháng");
    expect(t).toContain("👉 Xem ảnh & đặt lịch xem: https://app.vn/s/abc");
    expect(buildZaloText({ ...base, audience: "customer" })).toContain("Nhắn em");
  });

  it("nguồn ngoài: dùng phí & hoa hồng dạng chữ", () => {
    const t = buildZaloText({ ...base, policy: null, serviceFeeNote: "Điện 4k", commissionText: "40–80% tháng đầu", audience: "team", rooms: [] });
    expect(t).toContain("Hiện đã hết phòng trống");
    expect(t).toContain("💡 Phí DV: Điện 4k");
    expect(t).toContain("🎁 Hoa hồng: 40–80% tháng đầu");
  });
});

describe("Thông báo cập nhật", () => {
  it("🔒 Lock P.104 — cập nhật phòng trống <tòa> @All + danh sách còn trống", () => {
    const t = buildUpdateNotice({
      title: "Nhà demo",
      events: [
        { kind: "lock", code: "104", at: new Date("2026-11-29T08:00:00Z") },
        { kind: "vacant", code: "203", at: new Date("2026-11-29T07:00:00Z") },
        { kind: "unlock", code: "104", at: new Date("2026-11-29T06:00:00Z") }, // cũ hơn → bị thay bằng lock
      ],
      vacantCodes: ["301", "203"],
    });
    expect(t.split("\n")[0]).toBe("✅ Trống P.203, 🔒 Lock P.104 — cập nhật phòng trống Nhà demo @All");
    expect(t).toContain("Còn trống (2): P.203, P.301");
    expect(buildUpdateNotice({ title: "X", events: [], vacantCodes: [] })).toBe("📣 Cập nhật — cập nhật phòng trống X @All\nHiện đã kín phòng.");
  });

  it("phoneIn lấy SĐT trong chuỗi liên hệ", () => {
    expect(phoneIn("Chị Hạnh, 0900123001")).toBe("0900123001");
    expect(phoneIn("Anh Tùng +84 900 123 002")).toBe("0900123002");
    expect(phoneIn("không có")).toBeNull();
  });
});
