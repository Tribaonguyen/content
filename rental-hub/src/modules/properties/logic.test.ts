import { describe, expect, it } from "vitest";
import {
  checkManualStatusChange, compareRoomCode, countStatuses, describeFeatures, emptyCounts, formatPercent,
  generateRoomCodes, groupRoomsByFloor, matchesSearch, mergeFeatures, normalizeText, occupancyRate, pickFeatures,
  splitExistingCodes, sumCounts, toBankAccountName,
} from "./logic";
import { bulkRoomsSchema, buildingSchema, roomSchema } from "./schemas";

describe("Sinh mã phòng hàng loạt", () => {
  it("tầng 1, 5 phòng → 101..105", () => {
    expect(generateRoomCodes({ floorFrom: 1, floorTo: 1, perFloor: 5 }).map((r) => r.code))
      .toEqual(["101", "102", "103", "104", "105"]);
  });

  it("nhiều tầng: sắp theo tầng rồi số, gắn đúng số tầng", () => {
    const got = generateRoomCodes({ floorFrom: 2, floorTo: 3, perFloor: 2 });
    expect(got).toEqual([
      { code: "201", floor: 2 }, { code: "202", floor: 2 },
      { code: "301", floor: 3 }, { code: "302", floor: 3 },
    ]);
  });

  it("tầng ≥ 10 giữ số 2 chữ số: 1001, 1012", () => {
    const codes = generateRoomCodes({ floorFrom: 10, floorTo: 10, perFloor: 12 }).map((r) => r.code);
    expect(codes[0]).toBe("1001");
    expect(codes.at(-1)).toBe("1012");
  });

  it("tầng trệt → G01, có tiền tố khối và số bắt đầu", () => {
    expect(generateRoomCodes({ floorFrom: 0, floorTo: 0, perFloor: 2 }).map((r) => r.code)).toEqual(["G01", "G02"]);
    expect(generateRoomCodes({ floorFrom: 3, floorTo: 3, perFloor: 2, startNumber: 9, prefix: "a" }).map((r) => r.code))
      .toEqual(["A309", "A310"]);
  });

  it("tham số sai → rỗng (đảo tầng, vượt 99, quá 500 phòng, số lẻ)", () => {
    expect(generateRoomCodes({ floorFrom: 5, floorTo: 1, perFloor: 3 })).toEqual([]);
    expect(generateRoomCodes({ floorFrom: 1, floorTo: 1, perFloor: 0 })).toEqual([]);
    expect(generateRoomCodes({ floorFrom: 1, floorTo: 1, perFloor: 10, startNumber: 95 })).toEqual([]);
    expect(generateRoomCodes({ floorFrom: 1, floorTo: 99, perFloor: 99 })).toEqual([]);
    expect(generateRoomCodes({ floorFrom: 1.5, floorTo: 2, perFloor: 3 })).toEqual([]);
    expect(generateRoomCodes({ floorFrom: Number.NaN, floorTo: 2, perFloor: 3 })).toEqual([]);
  });

  it("tách mã đã tồn tại (không phân biệt hoa thường, bỏ trùng trong danh sách)", () => {
    const planned = generateRoomCodes({ floorFrom: 0, floorTo: 1, perFloor: 2 });
    const { toCreate, skipped } = splitExistingCodes(planned, ["g01", "102"]);
    expect(toCreate.map((r) => r.code)).toEqual(["G02", "101"]);
    expect(skipped.map((r) => r.code)).toEqual(["G01", "102"]);
    expect(splitExistingCodes([{ code: "101" }, { code: "101" }], []).skipped).toHaveLength(1);
  });
});

describe("Tỷ lệ lấp đầy", () => {
  it("= (đang ở + sắp trống) / tổng phòng", () => {
    const c = countStatuses([
      { status: "occupied" }, { status: "occupied" }, { status: "notice" },
      { status: "vacant" }, { status: "reserved" }, { status: "maintenance" },
    ]);
    expect(c).toEqual({ total: 6, occupied: 2, notice: 1, vacant: 1, reserved: 1, maintenance: 1 });
    expect(occupancyRate(c)).toBeCloseTo(0.5);
    expect(formatPercent(occupancyRate(c))).toBe("50%");
  });

  it("không có phòng → null / '—'", () => {
    expect(occupancyRate(emptyCounts())).toBeNull();
    expect(formatPercent(null)).toBe("—");
  });

  it("làm tròn phần trăm và cộng dồn nhiều tòa", () => {
    const a = countStatuses([{ status: "occupied" }, { status: "occupied" }, { status: "vacant" }]);
    const b = countStatuses([{ status: "notice" }, { status: "maintenance" }, { status: "vacant" }, { status: "vacant" }]);
    expect(formatPercent(occupancyRate(a))).toBe("67%");
    const all = sumCounts([a, b]);
    expect(all.total).toBe(7);
    expect(occupancyRate(all)).toBeCloseTo(3 / 7);
  });
});

describe("Sơ đồ & tìm kiếm", () => {
  it("nhóm theo tầng: tầng cao ở trên, mã sắp tự nhiên", () => {
    const g = groupRoomsByFloor([
      { code: "110", floor: 1 }, { code: "102", floor: 1 }, { code: "301", floor: 3 }, { code: "G01", floor: 0 },
    ]);
    expect(g.map((x) => x.floor)).toEqual([3, 1, 0]);
    expect(g[1].rooms.map((r) => r.code)).toEqual(["102", "110"]);
    expect(compareRoomCode("2", "10")).toBeLessThan(0);
  });

  it("tìm không dấu theo tên phường mới/cũ", () => {
    expect(normalizeText("  Phường Gò  Vấp ")).toBe("phuong go vap");
    expect(normalizeText("Đường D5")).toBe("duong d5");
    expect(matchesSearch(["An Phát Gò Vấp", "Phường 7"], "go vap")).toBe(true);
    expect(matchesSearch(["An Phát Gò Vấp", "Phường 7"], "phuong 7 phat")).toBe(true);
    expect(matchesSearch(["Nhà trọ Bình Minh"], "go vap")).toBe(false);
    expect(matchesSearch(["x"], "  ")).toBe(true);
    expect(toBankAccountName("Công ty TNHH An Phát")).toBe("CONG TY TNHH AN PHAT");
  });
});

describe("Đặc điểm phòng", () => {
  it("chỉ nhận khóa/giá trị hợp lệ, gộp giữ khóa lạ", () => {
    const f = pickFeatures({ feature_window: "troi", feature_pet: "xyz", feature_balcony: "", other: "1" });
    expect(f).toEqual({ window: "troi" });
    expect(mergeFeatures({ window: "khong", pet: "co", custom: true }, f)).toEqual({ custom: true, window: "troi" });
    expect(describeFeatures({ window: "troi", balcony: "co" }).map((x) => x.value)).toEqual(["Cửa sổ trời", "Có"]);
  });
});

describe("Đổi trạng thái thủ công", () => {
  it("chặn khi có hợp đồng active", () => {
    expect(checkManualStatusChange("occupied", "maintenance", true).ok).toBe(false);
    expect(checkManualStatusChange("vacant", "maintenance", true).ok).toBe(false);
  });
  it("vacant → maintenance → vacant; không mở khóa khi chưa bảo trì", () => {
    expect(checkManualStatusChange("vacant", "maintenance", false).ok).toBe(true);
    expect(checkManualStatusChange("maintenance", "vacant", false).ok).toBe(true);
    expect(checkManualStatusChange("vacant", "vacant", false).ok).toBe(false);
    expect(checkManualStatusChange("maintenance", "maintenance", false).ok).toBe(false);
  });
});

describe("Validate form", () => {
  it("mã tòa viết hoa, ngày chốt 1–28, checkbox", () => {
    const ok = buildingSchema.safeParse({
      code: " gv02 ", name: "Tòa mới", propertyType: "chdv", address: "1 Lê Lợi", floors: "5",
      billingDay: "1", dueDay: "5", prorateRent: "on", bankAccountName: "Nguyễn Văn Á",
    });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.code).toBe("GV02");
      expect(ok.data.prorateRent).toBe(true);
      expect(ok.data.bankAccountName).toBe("NGUYEN VAN A");
      expect(ok.data.city).toBe("TP. Hồ Chí Minh");
    }
    const bad = buildingSchema.safeParse({ code: "G", name: "x", propertyType: "chdv", address: "a", floors: "1", billingDay: "30", dueDay: "0" });
    expect(bad.success).toBe(false);
    const paths = bad.error!.issues.map((i) => i.path.join("."));
    expect(paths).toEqual(expect.arrayContaining(["code", "billingDay", "dueDay"]));
  });

  it("tiền phòng nhập kiểu 4tr2; giá sàn không cao hơn giá niêm yết", () => {
    const r = roomSchema.parse({ code: " 101 ", floor: "1", roomType: "studio", listPrice: "4tr2", maxOccupants: "2", features: {} });
    expect(r.listPrice).toBe(4_200_000);
    expect(r.depositAmount).toBeNull();
    const bad = roomSchema.safeParse({ code: "101", floor: "1", roomType: "studio", listPrice: "4tr", floorPrice: "5tr", maxOccupants: "2" });
    expect(bad.success).toBe(false);
    expect(bad.error!.issues[0].path).toEqual(["floorPrice"]);
    expect(roomSchema.safeParse({ code: "101", floor: "1", roomType: "studio", listPrice: "abc", maxOccupants: "2" }).success).toBe(false);
  });

  it("form tạo nhanh: đảo tầng và vượt 99 bị báo lỗi", () => {
    const base = { buildingId: "8f8b1c1e-2f5a-4c1e-9a3b-2b6f4f2d9c11", roomType: "studio", listPrice: "4tr", maxOccupants: "2" };
    expect(bulkRoomsSchema.safeParse({ ...base, floorFrom: "1", floorTo: "3", perFloor: "5" }).success).toBe(true);
    expect(bulkRoomsSchema.safeParse({ ...base, floorFrom: "3", floorTo: "1", perFloor: "5" }).success).toBe(false);
    expect(bulkRoomsSchema.safeParse({ ...base, floorFrom: "1", floorTo: "1", perFloor: "10", startNumber: "95" }).success).toBe(false);
  });
});
