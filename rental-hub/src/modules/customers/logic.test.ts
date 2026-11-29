import { describe, expect, it } from "vitest";
import {
  computeSettlement, contractCodeBase, daysLeft, daysLeftLabel, foldVi, maskAddress, maskId, maskPhone,
  maskPhonesInText, monthsBetween, nextContractCode, normalizeIdNumber, normalizePhone, roomStatusForNewContract,
  serviceQuantity, settlementNoteText, tenantRentalStatus, uniqueViolation, VI_FOLD_FROM, VI_FOLD_TO,
} from "./logic";

describe("che dữ liệu nhạy cảm", () => {
  it("maskPhone giữ 4 số đầu + 3 số cuối", () => {
    expect(maskPhone("0900123456")).toBe("0900•••456");
    expect(maskPhone("0900 123 456")).toBe("0900•••456");
    expect(maskPhone(null)).toBeNull();
    expect(maskPhone("")).toBe("");
  });

  it("maskPhone với chuỗi ngắn vẫn che ít nhất một nửa", () => {
    const m = maskPhone("12345")!;
    expect(m).toContain("•••");
    expect(m.replace("•••", "").length).toBeLessThanOrEqual(2);
  });

  it("maskId giữ 3 ký tự đầu + 3 cuối", () => {
    expect(maskId("079212345678")).toBe("079•••678");
    expect(maskId("C1234567")).not.toContain("1234567");
    expect(maskId(undefined)).toBeNull();
  });

  it("maskAddress chỉ giữ tỉnh/thành", () => {
    expect(maskAddress("Xã Tân Phú, Đồng Nai")).toBe("•••, Đồng Nai");
    expect(maskAddress("Không rõ")).toBe("•••");
  });

  it("maskPhonesInText che SĐT trong văn bản tự do", () => {
    expect(maskPhonesInText("Mẹ: 0900 123 456")).toBe("Mẹ: 0900•••456");
    expect(maskPhonesInText("Phòng 302")).toBe("Phòng 302");
  });
});

describe("chuẩn hóa", () => {
  it("normalizePhone", () => {
    expect(normalizePhone("+84 900.123.456")).toBe("0900123456");
    expect(normalizePhone("84900123456")).toBe("0900123456");
    expect(normalizePhone("0900-123-456")).toBe("0900123456");
  });
  it("normalizeIdNumber", () => {
    expect(normalizeIdNumber(" 079 212.345-678 ")).toBe("079212345678");
    expect(normalizeIdNumber("c1234567")).toBe("C1234567");
  });
  it("foldVi khớp bảng translate() phía SQL", () => {
    expect(foldVi("Nguyễn Đức Ánh")).toBe("nguyen duc anh");
    expect(foldVi("TRẦN THỊ HƯƠNG")).toBe("tran thi huong");
    expect([...VI_FOLD_FROM].length).toBe(VI_FOLD_TO.length);
  });
});

describe("mã hợp đồng", () => {
  it("HĐ-{tòa}-{phòng}-{yyMMdd}", () => {
    expect(contractCodeBase("GV01", "101", "2026-12-05")).toBe("HĐ-GV01-101-261205");
  });
  it("trùng thì thêm hậu tố -2, -3", () => {
    const base = "HĐ-GV01-101-261205";
    expect(nextContractCode(base, [])).toBe(base);
    expect(nextContractCode(base, [base])).toBe(`${base}-2`);
    expect(nextContractCode(base, [base, `${base}-2`])).toBe(`${base}-3`);
    expect(nextContractCode(base, [`${base}-2`])).toBe(base);
  });
});

describe("thời hạn", () => {
  it("daysLeft / nhãn", () => {
    expect(daysLeft("2026-12-28", "2026-11-28")).toBe(30);
    expect(daysLeft(null, "2026-11-28")).toBeNull();
    expect(daysLeftLabel(5)).toBe("Còn 5 ngày");
    expect(daysLeftLabel(0)).toBe("Hết hạn hôm nay");
    expect(daysLeftLabel(-3)).toBe("Quá hạn 3 ngày");
  });
  it("monthsBetween", () => {
    expect(monthsBetween("2026-01-15", "2027-01-15")).toBe(12);
    expect(monthsBetween("2026-01-15", "2027-01-14")).toBe(11);
  });
  it("trạng thái phòng khi lập HĐ", () => {
    expect(roomStatusForNewContract("2026-12-05", "2026-11-28")).toBe("reserved");
    expect(roomStatusForNewContract("2026-11-28", "2026-11-28")).toBe("occupied");
    expect(roomStatusForNewContract("2026-11-01", "2026-11-28")).toBe("occupied");
  });
  it("số lượng dịch vụ theo loại", () => {
    expect(serviceQuantity("per_person", 3)).toBe(3);
    expect(serviceQuantity("per_unit", 3, 2)).toBe(2);
    expect(serviceQuantity("per_unit", 3, 0)).toBe(1);
    expect(serviceQuantity("per_room", 3, 5)).toBe(1);
    expect(serviceQuantity("metered", 3)).toBe(1);
  });
});

describe("quyết toán cọc", () => {
  it("không khấu trừ → hoàn đủ", () => {
    const s = computeSettlement(4_200_000, []);
    expect(s).toMatchObject({ refund: 4_200_000, owed: 0, totalDeduction: 0, depositStatus: "refunded" });
  });
  it("khấu trừ một phần → partially_refunded", () => {
    const s = computeSettlement(4_200_000, [{ amount: 300_000, note: "Vệ sinh" }, { amount: 500_000, note: "Hư rèm" }]);
    expect(s).toMatchObject({ totalDeduction: 800_000, refund: 3_400_000, owed: 0, balance: 3_400_000, depositStatus: "partially_refunded" });
  });
  it("khấu trừ bằng cọc → forfeited, hoàn 0", () => {
    expect(computeSettlement(3_000_000, [{ amount: 3_000_000, note: "Bỏ cọc" }])).toMatchObject({ refund: 0, owed: 0, depositStatus: "forfeited" });
  });
  it("khấu trừ vượt cọc → khách còn nợ", () => {
    const s = computeSettlement(3_000_000, [{ amount: 3_500_000, note: "Nợ tiền phòng" }, { amount: 200_000, note: "Vệ sinh" }]);
    expect(s).toMatchObject({ balance: -700_000, refund: 0, owed: 700_000, depositStatus: "forfeited" });
  });
  it("số tiền được làm tròn về số nguyên", () => {
    expect(computeSettlement(1_000_000.4, [{ amount: 100_000.6, note: "x" }]).refund).toBe(899_999);
  });
  it("ghi chú quyết toán liệt kê khoản trừ", () => {
    const d = [{ amount: 3_500_000, note: "Nợ tiền phòng" }];
    const text = settlementNoteText(computeSettlement(3_000_000, d), d, "Đã bàn giao chìa khóa");
    expect(text).toContain("Nợ tiền phòng");
    expect(text).toContain("Khách còn nợ: 500000");
    expect(text).toContain("Đã bàn giao chìa khóa");
  });
});

describe("khác", () => {
  it("tenantRentalStatus", () => {
    expect(tenantRentalStatus(1, 2)).toBe("renting");
    expect(tenantRentalStatus(0, 2)).toBe("left");
    expect(tenantRentalStatus(0, 0)).toBe("none");
  });
  it("uniqueViolation dò theo chuỗi cause (DrizzleQueryError)", () => {
    const pg = Object.assign(new Error("dup"), { code: "23505", constraint: "contracts_code_uq" });
    expect(uniqueViolation(new Error("Failed query", { cause: pg }))).toBe("contracts_code_uq");
    expect(uniqueViolation(new Error("other"))).toBeNull();
  });
});
