/**
 * Test bộ chuẩn hóa với 3 kiểu sheet thật (dữ liệu GIẢ, SĐT 0900xxxxxx).
 */
import { describe, expect, it } from "vitest";
import {
  applyRowEdit, canonicalDistrict, detectHeaderRow, finalizeRows, inferDate, matchHeader, normalizeGrid, parseAddress,
  parseArea, parseAvailability, parsePolicy, parsePrice, parseRoomFeatures, parseRoomType, resolveAgainstExisting, splitCodes,
  type NormalizedRow,
} from "./normalize";
import { decodeText, detectDelimiter, parseDelimited, parseGoogleSheetUrl } from "./parse-input";
import { POLICY_A, SHEET_A, SHEET_B, SHEET_C, toTsv as tsv } from "./test-fixtures";

const byCode = (rows: NormalizedRow[], code: string) => {
  const r = rows.find((x) => x.listing.externalCode === code);
  if (!r) throw new Error(`Không thấy mã ${code} trong: ${rows.map((x) => x.listing.externalCode).join(", ")}`);
  return r;
};

// ---------------------------------------------------------------------------
// KIỂU A — tiêu đề sheet ở hàng 1, header hàng 2, điền xuống, tách mã, khối chính sách "Lưu ý"
// ---------------------------------------------------------------------------

describe("Kiểu A — điền xuống, tách mã, chính sách nhóm", () => {
  const res = normalizeGrid(parseDelimited(tsv(SHEET_A)), { importDate: "2026-11-20" });

  it("dò header ở hàng 2 và map đúng cột", () => {
    expect(res.headerRow).toBe(1);
    expect(res.columns.map((c) => c.field)).toEqual(["district", "address", "code", "price", "roomType", "status", "note"]);
  });

  it("tách '501, G03' thành 2 tin, tổng 6 tin, tất cả tạo mới", () => {
    expect(res.rows.map((r) => r.listing.externalCode)).toEqual(["501", "G03", "201", "302", "G01", "401"]);
    expect(res.rows.every((r) => r.action === "create")).toBe(true);
    expect(res.stats).toMatchObject({ total: 6, create: 6, review: 0 });
    const g03 = byCode(res.rows, "G03");
    expect(g03.sourceRow).toBe(3);
    expect(g03.part).toBe(1);
    expect(g03.listing.price).toBe(3_800_000);
  });

  it("điền xuống quận + địa chỉ; viết tắt BT = Bình Thạnh; khóa chống trùng", () => {
    const r201 = byCode(res.rows, "201");
    expect(r201.listing.districtOld).toBe("Bình Thạnh");
    expect(r201.listing.address).toBe("12/3 Xô Viết Nghệ Tĩnh, Bình Thạnh");
    expect(r201.dedupeKey).toBe("12 3 xo viet nghe tinh#201");
    const g01 = byCode(res.rows, "G01");
    expect(g01.listing.districtOld).toBe("Bình Thạnh");
    expect(g01.listing.address).toBe("47 Bùi Đình Túy, Bình Thạnh");
    expect(g01.listing.buildingName).toBe("47 Bùi Đình Túy");
  });

  it("tách khối chính sách và áp cho cả nhóm cùng địa chỉ", () => {
    for (const code of ["501", "G03", "201", "302"]) {
      const l = byCode(res.rows, code).listing;
      expect(l.commissionText).toBe("40–80%");
      expect(l.commissionPct).toBe(40);
      expect(l.depositMonths).toBe(1);
      expect(l.features).toMatchObject({ ev: "khong", pet: "khong", foreigner: "khong" });
      expect(l.contactNote).toBe("0900111222 Dung");
      expect(l.note).toContain("BỎ CỌC KO CHIA");
    }
    // Nhóm sau có chính sách riêng, không kế thừa nhóm trước
    const g01 = byCode(res.rows, "G01").listing;
    expect(g01.commissionText).toBe("50%");
    expect(g01.commissionPct).toBe(50);
    expect(g01.depositMonths).toBe(2);
    expect(g01.contactNote).toBe("0900111333 Hoa");
    expect(g01.features.pet).toBeUndefined();
    expect(g01.note ?? "").not.toContain("BỎ CỌC");
    expect(byCode(res.rows, "401").listing.contactNote).toBe("0900111333 Hoa");
  });

  it("loại phòng + đặc điểm từ cột ĐẶC ĐIỂM", () => {
    expect(byCode(res.rows, "501").listing.roomType).toBe("studio");
    expect(byCode(res.rows, "201").listing.roomType).toBe("duplex");
    expect(byCode(res.rows, "302").listing).toMatchObject({ roomType: "1pn", features: expect.objectContaining({ balcony: "co" }) });
    expect(byCode(res.rows, "G01").listing).toMatchObject({ roomType: "duplex", features: expect.objectContaining({ balcony: "co" }) });
    expect(byCode(res.rows, "401").listing.roomType).toBe("2pn");
    expect(byCode(res.rows, "501").listing.propertyType).toBe("chdv");
  });

  it("ngày trống '1/12' suy năm gần nhất ≥ ngày nhập; 'trống sẵn' = trống ngay", () => {
    expect(byCode(res.rows, "501").listing).toMatchObject({ status: "soon", availableFrom: "2026-12-01" });
    expect(byCode(res.rows, "302").listing).toMatchObject({ status: "available", availableFrom: null });
    expect(byCode(res.rows, "401").listing).toMatchObject({ status: "soon", availableFrom: "2026-12-15" });
    // Nhập ngày 20/12 → "1/12" đã qua (trễ < 45 ngày) = đang trống
    const late = normalizeGrid(SHEET_A, { importDate: "2026-12-20" });
    expect(byCode(late.rows, "501").listing).toMatchObject({ status: "available", availableFrom: null });
  });

  it("giữ dữ liệu gốc của dòng", () => {
    expect(byCode(res.rows, "201").raw).toMatchObject({ _dong: "4", "MÃ PHÒNG": "201", GIÁ: "4.800.000 đ" });
  });
});

// ---------------------------------------------------------------------------
// KIỂU B — 2 dòng mô tả tòa, header hàng 3, 2 cột giá, "Đang thuê", cột cửa sổ không tên
// ---------------------------------------------------------------------------

describe("Kiểu B — mô tả tòa phía trên, 2 cột giá, phòng đang thuê", () => {
  const res = normalizeGrid(SHEET_B, { importDate: "2026-11-20" });

  it("header ở hàng 3; ưu tiên 'Giá thuê', cột ưu đãi → priceNote; cột không tên = cửa sổ", () => {
    expect(res.headerRow).toBe(2);
    const f = res.columns.map((c) => c.field);
    expect(f).toEqual(["stt", "floor", "code", "roomType", "area", "priceAlt", "price", "priceNote", "status", "photos", "furniture", "window"]);
    const r106 = byCode(res.rows, "106").listing;
    expect(r106.price).toBe(5_800_000);
    expect(r106.priceNote).toContain("HĐ 12 tháng Giảm 5%: 5.510.000");
    expect(r106.priceNote).toContain("Giá gốc: 6.000.000");
  });

  it("địa chỉ/phường/quận/hotline lấy từ dòng mô tả tòa", () => {
    const l = byCode(res.rows, "106").listing;
    expect(l.districtOld).toBe("Bình Chánh");
    expect(l.wardOld).toBe("Xã Bình Hưng");
    expect(l.wardNew).toBe("Bình Hưng");
    expect(l.address).toBe("1269 Văn Tiến Dũng, Bình Hưng, Bình Chánh");
    expect(l.buildingName).toBe("1269 Văn Tiến Dũng");
    expect(l.contactNote).toBe("0900123002");
    expect(l.note).toContain("Bản đồ: https://maps.app.goo.gl/demoXyz123");
    expect(l.note).toContain("Tầng 1");
    expect(byCode(res.rows, "106").dedupeKey).toBe("1269 van tien dung#106"); // khớp khóa seed demo
  });

  it("loại phòng, diện tích, nội thất, cửa sổ + ban công", () => {
    expect(byCode(res.rows, "106").listing).toMatchObject({ roomType: "1pn", areaM2: 23, features: expect.objectContaining({ furniture: "full", window: "troi" }) });
    expect(byCode(res.rows, "208").listing).toMatchObject({ roomType: "studio", areaM2: 18, features: expect.objectContaining({ window: "troi", balcony: "co" }) });
    expect(byCode(res.rows, "MB01").listing).toMatchObject({ roomType: "mat_bang", propertyType: "mat_bang", areaM2: 40, price: 15_000_000 });
    expect(byCode(res.rows, "106").listing.propertyType).toBe("chdv");
    expect(byCode(res.rows, "106").infos.join(" ")).toContain("Bấm để xem");
  });

  it("'Đang thuê' → rented, mặc định bỏ qua; bật tùy chọn → nhập làm dữ liệu giá", () => {
    const r105 = byCode(res.rows, "105");
    expect(r105.listing.status).toBe("rented");
    expect(r105.action).toBe("skip");
    expect(byCode(res.rows, "106").action).toBe("create");
    const withRented = normalizeGrid(SHEET_B, { importDate: "2026-11-20", includeRented: true });
    expect(byCode(withRented.rows, "105")).toMatchObject({ action: "create", listing: expect.objectContaining({ status: "rented", price: 5_600_000 }) });
  });

  it("header 2 tầng (ô gộp GIÁ phía trên Giá thuê | HĐ 12 tháng)", () => {
    const two: string[][] = [
      SHEET_B[0], SHEET_B[1],
      ["STT", "TẦNG", "MÃ", "LOẠI PHÒNG", "DIỆN TÍCH", "GIÁ", "", "TÌNH TRẠNG", "Hình ảnh", "NỘI THẤT", ""],
      ["", "", "", "", "", "Giá thuê", "HĐ 12 tháng Giảm 5%", "", "", "", ""],
      ["1", "1", "106", "1 Phòng ngủ", "23m²", "5.800.000", "5.510.000", "Trống", "", "Full nội thất", "Cửa sổ"],
    ];
    const r = normalizeGrid(two, { importDate: "2026-11-20" });
    expect(r.headerRow).toBe(2);
    expect(r.dataStart).toBe(4);
    expect(r.rows).toHaveLength(1);
    expect(r.rows[0].listing).toMatchObject({ price: 5_800_000, externalCode: "106" });
    expect(r.rows[0].listing.priceNote).toContain("5.510.000");
  });
});

// ---------------------------------------------------------------------------
// KIỂU C — dòng trống trước header, mã phòng trong ghi chú, phí dịch vụ nhiều dòng
// ---------------------------------------------------------------------------

describe("Kiểu C — mã trong ghi chú, phí dịch vụ điền xuống", () => {
  const res = normalizeGrid(SHEET_C, { importDate: "2026-03-20" });

  it("bỏ qua dòng trống, header hàng 3", () => {
    expect(res.headerRow).toBe(2);
    expect(res.columns.map((c) => c.field)).toEqual(["district", "address", "count", "price", "area", "note", "serviceFee", "photos"]);
  });

  it("mã phòng + ngày trống lấy từ ghi chú '502 (08/04 Trống)'", () => {
    expect(res.rows.map((r) => r.listing.externalCode)).toEqual(["502", "401", "102", "103"]);
    expect(byCode(res.rows, "502").listing).toMatchObject({ status: "soon", availableFrom: "2026-04-08", price: 10_000_000, areaM2: 40 });
    expect(byCode(res.rows, "401").listing).toMatchObject({ status: "available", availableFrom: null });
    expect(byCode(res.rows, "103").listing).toMatchObject({ status: "soon", availableFrom: "2026-04-15" });
  });

  it("quận viết hoa, phường viết tắt, phí dịch vụ điền xuống theo nhóm", () => {
    const l502 = byCode(res.rows, "502").listing;
    expect(l502.districtOld).toBe("Quận 3");
    expect(l502.wardOld).toBe("Phường 6");
    expect(l502.serviceFeeNote).toBe("Điện: 4,300đ/Kwh · Nước: 100,000đ/người · Wifi: 100,000đ/phòng");
    expect(byCode(res.rows, "401").listing.serviceFeeNote).toBe(l502.serviceFeeNote);
    expect(byCode(res.rows, "102").listing).toMatchObject({ districtOld: "Bình Thạnh", serviceFeeNote: "Điện: 4,000đ/Kwh · Nước: 120,000đ/người", photosUrl: "https://photos.app.goo.gl/demo" });
  });

  it("không có cột loại phòng → cần duyệt; có loại mặc định → tạo mới", () => {
    expect(res.rows.every((r) => r.action === "review")).toBe(true);
    expect(res.rows[0].issues.join(" ")).toContain("Loại phòng không rõ");
    const withDefault = normalizeGrid(SHEET_C, { importDate: "2026-03-20", defaultRoomType: "1pn" });
    expect(withDefault.rows.every((r) => r.action === "create" && r.listing.roomType === "1pn")).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// Ghi đè mapping · cảnh báo · sửa tay · đối chiếu tin đã có
// ---------------------------------------------------------------------------
describe("Ghi đè mapping & cảnh báo", () => {
  const GRID = [
    ["Khu", "Nhà", "Phòng số", "Tiền", "Kiểu phòng"],
    ["Gò Vấp", "9 Nguyễn Văn Bảo", "P5", "3tr2", "phòng trọ"],
    ["Gò Vấp", "9 Nguyễn Văn Bảo", "P8", "3tr5", "phòng trọ"],
  ];

  it("cột không nhận ra → ghi đè mapping thủ công → phân tích lại", () => {
    const auto = normalizeGrid(GRID, { importDate: "2026-11-20" });
    expect(auto.columns[1].field).toBeNull();
    expect(auto.columns[3].field).toBeNull();
    expect(auto.rows[0].issues).toContain("Thiếu giá");
    const fixed = normalizeGrid(GRID, { importDate: "2026-11-20", mapping: { 1: "address", 3: "price" } });
    expect(fixed.columns[1]).toMatchObject({ field: "address", auto: false });
    expect(fixed.rows.map((r) => [r.listing.externalCode, r.listing.price, r.action])).toEqual([["P5", 3_200_000, "create"], ["P8", 3_500_000, "create"]]);
    expect(fixed.rows[0].listing).toMatchObject({ districtOld: "Gò Vấp", roomType: "phong_tro", propertyType: "nha_tro" });
    // Bỏ cột bằng null
    const dropped = normalizeGrid(GRID, { importDate: "2026-11-20", mapping: { 1: "address", 3: "price", 4: null } });
    expect(dropped.rows[0].issues.join(" ")).toContain("Loại phòng không rõ");
  });

  it("cảnh báo: thiếu giá, giá không đọc được, thiếu địa chỉ, loại phòng không rõ, mã trùng trong file", () => {
    const g = [
      ["Quận", "Địa chỉ", "Mã phòng", "Giá", "Loại phòng"],
      ["Tân Bình", "21 Nguyễn Trọng Tuyển", "305", "", "studio"],
      ["Tân Bình", "21 Nguyễn Trọng Tuyển", "306", "Liên hệ", "studio"],
      ["Tân Bình", "", "", "", ""],
      ["Phú Nhuận", "", "701", "5tr", "căn góc"],
      ["Phú Nhuận", "77 Phan Xích Long", "3A", "6.200.000", "studio"],
      ["Phú Nhuận", "77 Phan Xích Long", "3A", "6.300.000", "studio"],
    ];
    const r = normalizeGrid(g, { importDate: "2026-11-20" });
    expect(byCode(r.rows, "305").issues).toContain("Thiếu giá");
    expect(byCode(r.rows, "306").issues).toContain('Giá không đọc được: "Liên hệ"');
    const r701 = byCode(r.rows, "701");
    expect(r701.issues).toContain("Thiếu địa chỉ");
    expect(r701.issues.join(" ")).toContain('Loại phòng không rõ ("căn góc")');
    const dups = r.rows.filter((x) => x.listing.externalCode === "3A");
    expect(dups).toHaveLength(2);
    expect(dups.every((x) => x.action === "review" && x.issues.some((i) => i.startsWith("Mã trùng trong cùng file")))).toBe(true);
    expect(r.rows.every((x) => x.action === "review")).toBe(true);
    expect(r.stats.review).toBe(r.rows.length);
  });

  it("sửa tay giá/loại/mã → hết cảnh báo; hành động bỏ qua", () => {
    const g = [
      ["Quận", "Địa chỉ", "Mã phòng", "Giá", "Loại phòng"],
      ["Phú Nhuận", "77 Phan Xích Long", "3A", "Liên hệ", "căn góc"],
      ["Phú Nhuận", "77 Phan Xích Long", "3A", "6.300.000", "studio"],
    ];
    const r = normalizeGrid(g, { importDate: "2026-11-20" });
    applyRowEdit(r.rows[0], { price: 6_000_000, roomType: "1pn", externalCode: "3B" });
    finalizeRows(r.rows, { includeRented: false });
    expect(r.rows[0]).toMatchObject({ action: "create", issues: [], dedupeKey: "77 phan xich long#3b" });
    expect(r.rows[1]).toMatchObject({ action: "create", issues: [] });
    // Sửa tay được áp lại khi phân tích lại
    const again = normalizeGrid(g, { importDate: "2026-11-20", edits: { [r.rows[0].key]: r.rows[0].edit!, [r.rows[1].key]: { action: "skip" } } });
    expect(again.rows.map((x) => x.action)).toEqual(["create", "skip"]);
  });

  it("đối chiếu tin đã có: create → update; đang thuê nhưng tin đã có → cập nhật trạng thái", () => {
    const res = normalizeGrid(SHEET_B, { importDate: "2026-11-20" });
    resolveAgainstExisting(res.rows, new Map([
      ["1269 van tien dung#106", { id: "L106", status: "available" }],
      ["1269 van tien dung#105", { id: "L105", status: "available" }],
    ]));
    expect(byCode(res.rows, "106")).toMatchObject({ action: "update", listingId: "L106" });
    expect(byCode(res.rows, "105")).toMatchObject({ action: "update", listingId: "L105" });
    expect(byCode(res.rows, "208")).toMatchObject({ action: "create", listingId: null });
  });
});

// ---------------------------------------------------------------------------
// Bộ đọc từng phần
// ---------------------------------------------------------------------------
describe("Bộ đọc từng phần", () => {
  it("header: không dấu, không phân biệt hoa thường, bỏ đơn vị trong ngoặc", () => {
    expect(matchHeader("ĐỊA CHỈ")?.field).toBe("address");
    expect(matchHeader("Giá (VNĐ)")?.field).toBe("price");
    expect(matchHeader("Giá thuê/tháng")?.field).toBe("price");
    expect(matchHeader("DIỆN TÍCH (m2)")?.field).toBe("area");
    expect(matchHeader("SỐ PHÒNG TRỐNG")?.field).toBe("count");
    expect(matchHeader("HĐ 12 tháng Giảm 5%")?.field).toBe("priceNote");
    expect(matchHeader("Lưu Ý")?.field).toBe("note");
    expect(matchHeader("TÒA NHÀ CĂN HỘ DỊCH VỤ\nĐịa chỉ: 1269")).toBeNull();
    expect(detectHeaderRow([["Tiêu đề"], ["a", "b"], ["Quận", "Địa chỉ", "Giá"]])).toBe(2);
  });

  it("quận: danh sách quận cũ + viết tắt", () => {
    expect(canonicalDistrict("BT")).toBe("Bình Thạnh");
    expect(canonicalDistrict("Q.3")).toBe("Quận 3");
    expect(canonicalDistrict("Q3")).toBe("Quận 3");
    expect(canonicalDistrict("QUẬN 3")).toBe("Quận 3");
    expect(canonicalDistrict("GV")).toBe("Gò Vấp");
    expect(canonicalDistrict("PN")).toBe("Phú Nhuận");
    expect(canonicalDistrict("TB")).toBe("Tân Bình");
    expect(canonicalDistrict("Huyện Bình Chánh")).toBe("Bình Chánh");
    expect(canonicalDistrict("TP. Thủ Đức")).toBe("Thủ Đức");
    expect(canonicalDistrict("BÌNH THẠNH")).toBe("Bình Thạnh");
    expect(canonicalDistrict("Quận 13")).toBeNull();
    expect(canonicalDistrict("Dĩ An")).toBeNull();
  });

  it("địa chỉ: tách quận/phường khỏi địa chỉ", () => {
    expect(parseAddress("35 Võ Văn Tần, P.6, Q.3")).toMatchObject({ street: "35 Võ Văn Tần", wardOld: "Phường 6", district: "Quận 3" });
    expect(parseAddress("120 Quang Trung, Gò Vấp, TP.HCM")).toMatchObject({ street: "120 Quang Trung", district: "Gò Vấp" });
    expect(parseAddress("47 Bùi Đình Túy BT")).toMatchObject({ street: "47 Bùi Đình Túy", district: "Bình Thạnh" });
    expect(parseAddress("88 Diên Hồng, Phường Bình Thạnh")).toMatchObject({ street: "88 Diên Hồng", wardNew: "Phường Bình Thạnh", district: null });
  });

  it("giá, diện tích, loại phòng, đặc điểm, mã", () => {
    expect(parsePrice("3.800.000 đ").value).toBe(3_800_000);
    expect(parsePrice("10,000,000").value).toBe(10_000_000);
    expect(parsePrice("4tr1").value).toBe(4_100_000);
    expect(parsePrice("6.5").value).toBe(6_500_000);
    expect(parsePrice("3.800.000đ/tháng").value).toBe(3_800_000);
    expect(parsePrice("5tr - 5tr5")).toMatchObject({ value: 5_000_000 });
    expect(parsePrice("Liên hệ").value).toBeNull();
    expect(parseArea("22m²")).toBe(22);
    expect(parseArea("22,5 m2")).toBe(22.5);
    expect(parseArea("3x5m")).toBe(15);
    expect(parseRoomType("1 Phòng ngủ")?.type).toBe("1pn");
    expect(parseRoomType("2PN")?.type).toBe("2pn");
    expect(parseRoomType("Phòng studio")?.type).toBe("studio");
    expect(parseRoomType("duplex bancol")?.type).toBe("duplex");
    expect(parseRoomType("Mặt bằng")?.type).toBe("mat_bang");
    expect(parseRoomType("gác lửng")?.type).toBe("gac_lung");
    expect(parseRoomType("căn góc")).toBeNull();
    expect(parseRoomFeatures("Cửa sổ + Bancol")).toEqual({ window: "troi", balcony: "co" });
    expect(parseRoomFeatures("không cửa sổ, máy giặt riêng")).toEqual({ window: "khong", washer: "rieng" });
    expect(parseRoomFeatures("Full nội thất + máy nước nóng", { column: "furniture" })).toEqual({ furniture: "full" });
    expect(splitCodes("501, G03").map((c) => c.code)).toEqual(["501", "G03"]);
    expect(splitCodes("P.501 / P.502").map((c) => c.code)).toEqual(["501", "502"]);
    expect(splitCodes("501 (1/12 trống)")).toEqual([{ code: "501", extra: "1/12 trống", bad: false }]);
  });

  it("chính sách: nhận / không nhận", () => {
    const p = parsePolicy("Nhận người nước ngoài, cho nuôi pet\nKhông nhận xe điện\nGiờ giấc tự do\nHH 50% tháng đầu");
    expect(p.features).toMatchObject({ foreigner: "co", pet: "co", ev: "khong", freeHours: "tu_do" });
    expect(p).toMatchObject({ commissionText: "50% tháng đầu", commissionPct: 50, policyLike: true });
  });

  it("ngày trống", () => {
    expect(inferDate(1, 12, null, "2026-11-20")).toBe("2026-12-01");
    expect(inferDate(15, 1, null, "2026-11-29")).toBe("2027-01-15");
    expect(inferDate(8, 4, null, "2026-11-29")).toBe("2027-04-08");
    expect(parseAvailability("1/12 trống", "2026-11-20")).toEqual({ status: "soon", availableFrom: "2026-12-01", known: true });
    expect(parseAvailability("trống sẵn", "2026-11-20")).toMatchObject({ status: "available", availableFrom: null });
    expect(parseAvailability("Đang thuê", "2026-11-20")).toMatchObject({ status: "rented" });
    expect(parseAvailability("Đã cọc", "2026-11-20")).toMatchObject({ status: "rented" });
    expect(parseAvailability("sắp trống", "2026-11-20")).toMatchObject({ status: "soon", availableFrom: null });
    expect(parseAvailability("đầu tháng 12", "2026-11-20")).toMatchObject({ status: "soon", availableFrom: "2026-12-01" });
  });
});

describe("Đọc dữ liệu đầu vào", () => {
  it("TSV dán từ Google Sheet: ô nhiều dòng trong ngoặc kép", () => {
    const g = parseDelimited(tsv(SHEET_A));
    expect(g[2][6]).toBe(POLICY_A);
    expect(g).toHaveLength(SHEET_A.length - 0);
  });

  it("CSV có BOM, phân cách ; hoặc ,", () => {
    const semi = "﻿Quận;Địa chỉ;Giá\nBT;\"12/3 XVNT; hẻm\";3tr8\n";
    expect(detectDelimiter(semi.slice(1))).toBe(";");
    expect(parseDelimited(semi)).toEqual([["Quận", "Địa chỉ", "Giá"], ["BT", "12/3 XVNT; hẻm", "3tr8"]]);
    expect(parseDelimited('a,"b ""x""",c\r\n1,2,3')).toEqual([["a", 'b "x"', "c"], ["1", "2", "3"]]);
    const bytes = new TextEncoder().encode("﻿Quận,Giá\nBình Thạnh,3tr8");
    expect(decodeText(bytes)).toBe("Quận,Giá\nBình Thạnh,3tr8");
  });

  it("link Google Sheet → URL xuất CSV, chỉ nhận docs.google.com", () => {
    expect(parseGoogleSheetUrl("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp_qr-st/edit#gid=123456")?.exportUrl)
      .toBe("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp_qr-st/export?format=csv&gid=123456");
    expect(parseGoogleSheetUrl("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp_qr-st/edit?usp=sharing")?.exportUrl)
      .toBe("https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOp_qr-st/export?format=csv");
    expect(parseGoogleSheetUrl("https://docs.google.com/spreadsheets/d/e/2PACX-1vAbCdEfGhIj/pubhtml?gid=7")?.exportUrl)
      .toBe("https://docs.google.com/spreadsheets/d/e/2PACX-1vAbCdEfGhIj/pub?output=csv&gid=7");
    expect(parseGoogleSheetUrl("https://evil.example.com/spreadsheets/d/1AbCdEfGhIjKlMnOp/edit")).toBeNull();
    expect(parseGoogleSheetUrl("không phải link")).toBeNull();
  });
});


describe("chống nhiễu cột quận (hồi quy)", () => {
  it("ô ghi chú nhiều dòng bị tách sai (dán không có ngoặc kép) không biến thành tên quận", () => {
    const grid = [
      ["Quận", "ĐỊA CHỈ", "MÃ PHÒNG", "GIÁ", "ĐẶC ĐIỂM", "THỜI GIAN", "Lưu Ý"],
      ["Bình Thạnh", "77/12 Nguyễn Cửu Vân, BT", "601", "4.300.000 đ", "studio", "trống sẵn", "Hoa hồng 50%"],
      ["ko pet"],
      ["", "", "701", "5.900.000 đ", "1pn", "trống sẵn", ""],
    ];
    const res = normalizeGrid(grid, { importDate: "2026-11-29" });
    const r701 = res.rows.find((r) => r.listing.externalCode === "701")!;
    expect(r701.listing.districtOld).toBe("Bình Thạnh");
    expect(r701.listing.address ?? "").not.toMatch(/ko pet/i);
  });
  it("quận lạ trong cột quận → cần duyệt, không tự nhận", () => {
    const grid = [
      ["Quận", "ĐỊA CHỈ", "MÃ PHÒNG", "GIÁ", "ĐẶC ĐIỂM"],
      ["ko pet", "15 Đinh Bộ Lĩnh", "G05", "3.900.000", "duplex"],
    ];
    const res = normalizeGrid(grid, { importDate: "2026-11-29" });
    expect(res.rows[0].action).toBe("review");
    expect(res.rows[0].issues.join(" ")).toMatch(/Quận chưa có trong danh mục/);
  });
});
