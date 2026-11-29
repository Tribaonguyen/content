import { describe, expect, it } from "vitest";
import {
  buildReminderMessage, buildVietQRPayload, computeInvoice, crc16ccitt, dueDateFor, invoiceCodeBase, isAbnormalUsage,
  averageUsage, isContractBillable, isOverdue, nextStatus, numberToVietnameseWords, parseReading, sanitizeTransferContent,
  summarizeLines, toCsv, uniqueInvoiceCode, type ComputeInvoiceInput,
} from "./logic";

const SVC = {
  dien: { id: "s-dien", name: "Tiền điện", kind: "metered" as const, unit: "kWh", unitPrice: 3_800, sortOrder: 0 },
  nuoc: { id: "s-nuoc", name: "Tiền nước", kind: "per_person" as const, unit: "người", unitPrice: 100_000, sortOrder: 1 },
  net: { id: "s-net", name: "Internet", kind: "per_room" as const, unit: "phòng", unitPrice: 100_000, sortOrder: 2 },
  xe: { id: "s-xe", name: "Gửi xe máy", kind: "per_unit" as const, unit: "xe", unitPrice: 100_000, sortOrder: 3 },
  nuocM: { id: "s-nuocm", name: "Nước (m³)", kind: "metered" as const, unit: "m³", unitPrice: 20_000, sortOrder: 4 },
};

const base = (over: Partial<ComputeInvoiceInput> = {}): ComputeInvoiceInput => ({
  period: "2026-11",
  building: { prorateRent: true },
  contract: { startDate: "2025-03-10", moveOutDate: null, rentAmount: 4_500_000, occupants: 2 },
  services: [SVC.dien, SVC.nuoc, SVC.net, SVC.xe],
  contractServices: [
    { serviceId: SVC.dien.id, quantity: 1, unitPrice: null },
    { serviceId: SVC.nuoc.id, quantity: null, unitPrice: null },
    { serviceId: SVC.net.id, quantity: 1, unitPrice: null },
    { serviceId: SVC.xe.id, quantity: 2, unitPrice: null },
  ],
  readings: [{ serviceId: SVC.dien.id, previousValue: 1_000, currentValue: 1_120 }],
  ...over,
});

function ok(r: ReturnType<typeof computeInvoice>) {
  if (!r.ok) throw new Error(r.message);
  return r;
}

describe("computeInvoice", () => {
  it("tháng đầy đủ: tiền phòng + điện + nước theo người + internet + xe", () => {
    const r = ok(computeInvoice(base()));
    const by = Object.fromEntries(r.lines.map((l) => [l.serviceId ?? l.kind, l]));
    expect(by.rent.amount).toBe(4_500_000);
    expect(by.rent.meta).toBeNull();
    expect(by["s-dien"]).toMatchObject({ quantity: 120, unitPrice: 3_800, amount: 456_000, meta: { previous: 1_000, current: 1_120 } });
    expect(by["s-nuoc"]).toMatchObject({ quantity: 2, amount: 200_000 }); // mặc định = số người
    expect(by["s-net"]).toMatchObject({ quantity: 1, amount: 100_000 });
    expect(by["s-xe"]).toMatchObject({ quantity: 2, amount: 200_000 });
    expect(r.total).toBe(4_500_000 + 456_000 + 200_000 + 100_000 + 200_000);
    expect(r.subtotal).toBe(r.total);
    expect(r.discount).toBe(0);
    expect(r.lines.map((l) => l.sortOrder)).toEqual([0, 1, 2, 3, 4]);
  });

  it("vào giữa tháng → tiền phòng lẻ ngày", () => {
    const r = ok(computeInvoice(base({ contract: { startDate: "2026-11-16", moveOutDate: null, rentAmount: 4_500_000, occupants: 1 } })));
    const rent = r.lines[0];
    expect(rent.kind).toBe("rent");
    expect(rent.amount).toBe(Math.round((4_500_000 * 15) / 30)); // 2.250.000
    expect(rent.meta).toMatchObject({ days: 15, daysInMonth: 30 });
    expect(rent.description).toContain("15/30 ngày");
  });

  it("ra giữa tháng → tiền phòng lẻ ngày (tính cả ngày trả phòng)", () => {
    const r = ok(computeInvoice(base({ period: "2026-10", contract: { startDate: "2025-01-01", moveOutDate: "2026-10-10", rentAmount: 4_200_000, occupants: 1 } })));
    expect(r.lines[0].amount).toBe(Math.round((4_200_000 * 10) / 31)); // 1.354.839
    expect(r.lines[0].meta).toMatchObject({ days: 10, daysInMonth: 31 });
  });

  it("vào & ra trong cùng tháng", () => {
    const r = ok(computeInvoice(base({ contract: { startDate: "2026-11-05", moveOutDate: "2026-11-20", rentAmount: 3_000_000, occupants: 1 } })));
    expect(r.lines[0].meta).toMatchObject({ days: 16 });
    expect(r.lines[0].amount).toBe(1_600_000);
  });

  it("tòa không tính lẻ ngày → thu đủ tháng", () => {
    const r = ok(computeInvoice(base({ building: { prorateRent: false }, contract: { startDate: "2026-11-16", moveOutDate: null, rentAmount: 4_500_000, occupants: 1 } })));
    expect(r.lines[0].amount).toBe(4_500_000);
    expect(r.lines[0].meta).toBeNull();
  });

  it("metered có số lẻ (m³) và làm tròn tiền", () => {
    const r = ok(computeInvoice(base({
      services: [SVC.nuocM],
      contractServices: [{ serviceId: SVC.nuocM.id, quantity: 1 }],
      readings: [{ serviceId: SVC.nuocM.id, previousValue: 100.5, currentValue: 112.75 }],
    })));
    expect(r.lines[1]).toMatchObject({ quantity: 12.25, amount: 245_000 });
    const r2 = ok(computeInvoice(base({
      services: [SVC.dien],
      contractServices: [{ serviceId: SVC.dien.id }],
      readings: [{ serviceId: SVC.dien.id, previousValue: 1200.12, currentValue: 1234.56 }],
    })));
    expect(r2.lines[1].quantity).toBe(34.44);
    expect(r2.lines[1].amount).toBe(130_872);
    expect(Number.isInteger(r2.total)).toBe(true);
  });

  it("per_person theo quantity của HĐ, per_unit = quantity", () => {
    const r = ok(computeInvoice(base({
      contractServices: [
        { serviceId: SVC.dien.id },
        { serviceId: SVC.nuoc.id, quantity: 3 },
        { serviceId: SVC.xe.id, quantity: 1 },
      ],
    })));
    expect(r.lines.find((l) => l.serviceId === SVC.nuoc.id)?.amount).toBe(300_000);
    expect(r.lines.find((l) => l.serviceId === SVC.xe.id)?.amount).toBe(100_000);
  });

  it("bỏ dòng có số lượng 0 (không gửi xe, điện không dùng)", () => {
    const r = ok(computeInvoice(base({
      contractServices: [{ serviceId: SVC.dien.id }, { serviceId: SVC.xe.id, quantity: 0 }],
      readings: [{ serviceId: SVC.dien.id, previousValue: 500, currentValue: 500 }],
    })));
    expect(r.lines.map((l) => l.kind)).toEqual(["rent"]);
  });

  it("dịch vụ bị tắt trong HĐ (quantity = 0) không tính tiền, kể cả điện theo đồng hồ và không đòi chỉ số", () => {
    const r = ok(computeInvoice(base({
      contractServices: [{ serviceId: SVC.dien.id, quantity: 0 }, { serviceId: SVC.net.id, quantity: 1 }],
      readings: [],
    })));
    expect(r.lines.map((l) => l.serviceId ?? l.kind)).toEqual(["rent", SVC.net.id]);
  });

  it("giá riêng theo HĐ ưu tiên hơn giá tòa", () => {
    const r = ok(computeInvoice(base({
      contractServices: [{ serviceId: SVC.dien.id, unitPrice: 3_500 }, { serviceId: SVC.net.id, unitPrice: 0 }],
    })));
    expect(r.lines.find((l) => l.serviceId === SVC.dien.id)).toMatchObject({ unitPrice: 3_500, amount: 420_000 });
    expect(r.lines.find((l) => l.serviceId === SVC.net.id)).toMatchObject({ unitPrice: 0, amount: 0 });
  });

  it("dịch vụ đã tắt hoặc không thuộc HĐ thì không tính", () => {
    const r = ok(computeInvoice(base({
      services: [SVC.dien, { ...SVC.net, active: false }, SVC.xe],
      contractServices: [{ serviceId: SVC.dien.id }, { serviceId: SVC.net.id }],
    })));
    expect(r.lines.map((l) => l.serviceId)).toEqual([null, SVC.dien.id]);
  });

  it("thiếu chỉ số → lỗi, không lập hóa đơn", () => {
    const r = computeInvoice(base({ readings: [] }));
    expect(r.ok).toBe(false);
    if (r.ok) return;
    expect(r.error).toBe("missing_readings");
    expect(r.missing).toEqual([{ serviceId: SVC.dien.id, name: "Tiền điện", reason: "missing" }]);
    expect(r.message).toContain("Thiếu chỉ số");
  });

  it("chỉ số mới nhỏ hơn cũ → lỗi", () => {
    const r = computeInvoice(base({ readings: [{ serviceId: SVC.dien.id, previousValue: 1_000, currentValue: 900 }] }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.missing[0].reason).toBe("invalid");
  });

  it("skipMetered: không đòi chỉ số, không tính điện", () => {
    const r = ok(computeInvoice(base({ readings: [], skipMetered: true })));
    expect(r.lines.some((l) => l.serviceId === SVC.dien.id)).toBe(false);
  });

  it("HĐ không hiệu lực trong kỳ", () => {
    const r = computeInvoice(base({ contract: { startDate: "2026-12-05", moveOutDate: null, rentAmount: 1, occupants: 1 } }));
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.error).toBe("not_in_period");
  });
});

describe("isContractBillable", () => {
  it.each([
    [{ status: "active", startDate: "2025-01-01", moveOutDate: null }, true],
    [{ status: "active", startDate: "2026-11-30", moveOutDate: null }, true],
    [{ status: "active", startDate: "2026-12-05", moveOutDate: null }, false], // giữ chỗ, chưa vào
    [{ status: "ended", startDate: "2025-01-01", moveOutDate: "2026-11-15" }, true],
    [{ status: "ended", startDate: "2025-01-01", moveOutDate: "2026-10-31" }, false],
    [{ status: "ended", startDate: "2025-01-01", moveOutDate: null }, false],
    [{ status: "cancelled", startDate: "2025-01-01", moveOutDate: null }, false],
  ])("%o → %s", (c, expected) => expect(isContractBillable(c, "2026-11")).toBe(expected));
});

describe("trạng thái, hạn, mã", () => {
  it("nextStatus", () => {
    expect(nextStatus(5_000_000, 0)).toBe("issued");
    expect(nextStatus(5_000_000, 1_000_000)).toBe("partially_paid");
    expect(nextStatus(5_000_000, 5_000_000)).toBe("paid");
    expect(nextStatus(0, 0)).toBe("paid");
  });
  it("dueDateFor", () => {
    expect(dueDateFor("2026-11", 5)).toBe("2026-12-05");
    expect(dueDateFor("2026-12", 10)).toBe("2027-01-10");
    expect(dueDateFor("2027-01", 31)).toBe("2027-02-28");
  });
  it("mã hóa đơn + hậu tố khi trùng", () => {
    const base = invoiceCodeBase("GV01", "2026-11", "101");
    expect(base).toBe("HD-GV01-202611-101");
    const taken = new Set([base]);
    expect(uniqueInvoiceCode(base, taken)).toBe("HD-GV01-202611-101-2");
    expect(uniqueInvoiceCode(base, taken)).toBe("HD-GV01-202611-101-3");
    expect(uniqueInvoiceCode("HD-X-202611-1", new Set())).toBe("HD-X-202611-1");
  });
  it("summarizeLines với phụ thu & giảm trừ", () => {
    expect(summarizeLines([
      { kind: "rent", amount: 4_000_000 }, { kind: "other", amount: 50_000 }, { kind: "discount", amount: -200_000 },
    ])).toEqual({ subtotal: 4_050_000, discount: 200_000, total: 3_850_000 });
  });
  it("isOverdue", () => {
    expect(isOverdue({ status: "issued", dueDate: "2026-11-05", total: 10, paidAmount: 0 }, "2026-11-28")).toBe(true);
    expect(isOverdue({ status: "partially_paid", dueDate: "2026-11-05", total: 10, paidAmount: 5 }, "2026-11-28")).toBe(true);
    expect(isOverdue({ status: "paid", dueDate: "2026-11-05", total: 10, paidAmount: 10 }, "2026-11-28")).toBe(false);
    expect(isOverdue({ status: "issued", dueDate: "2026-11-28", total: 10, paidAmount: 0 }, "2026-11-28")).toBe(false);
    expect(isOverdue({ status: "draft", dueDate: null, total: 10, paidAmount: 0 }, "2026-11-28")).toBe(false);
  });
});

describe("chỉ số", () => {
  it.each([
    ["1234", 1234], ["1234,5", 1234.5], ["1234.56", 1234.56], [" 12 ", 12], ["0", 0],
    ["", undefined], ["abc", null], ["-5", null], ["1.234.567", null], ["5.234", null],
  ])("parseReading(%s) = %s", (input, expected) => expect(parseReading(input)).toBe(expected));

  it("cảnh báo tiêu thụ > 2,5 lần trung bình 3 kỳ trước", () => {
    const avg = averageUsage([100, 120, 110]);
    expect(avg).toBe(110);
    expect(isAbnormalUsage(275, avg)).toBe(false);
    expect(isAbnormalUsage(276, avg)).toBe(true);
    expect(isAbnormalUsage(1000, averageUsage([]))).toBe(false);
    expect(isAbnormalUsage(5, 0)).toBe(false);
  });
});

describe("VietQR", () => {
  it("CRC16-CCITT-FALSE chuẩn", () => {
    expect(crc16ccitt("123456789")).toBe("29B1");
    expect(crc16ccitt("")).toBe("FFFF");
  });

  it("payload đúng cấu trúc EMVCo và CRC tự kiểm", () => {
    const p = buildVietQRPayload({ bin: "970436", accountNo: "0071000123456", amount: 5_123_000, addInfo: "HD-GV01-202611-101" });
    expect(p.startsWith("000201010212")).toBe(true);
    expect(p).toContain("38570010A00000072701270006970436011300710001234560208QRIBFTTA");
    expect(p).toContain("5303704");
    expect(p).toContain("54075123000");
    expect(p).toContain("5802VN");
    expect(p).toContain("62220818HD-GV01-202611-101");
    expect(p.slice(-8, -4)).toBe("6304");
    expect(crc16ccitt(p.slice(0, -4))).toBe(p.slice(-4));
    expect(p.slice(-4)).toMatch(/^[0-9A-F]{4}$/);
  });

  it("nội dung CK bỏ dấu, ≤ 25 ký tự", () => {
    expect(sanitizeTransferContent("Tiền phòng tháng 11 – Đặng Văn Ơn P.302")).toBe("Tien phong thang 11 Dang");
    expect(sanitizeTransferContent("Tiền phòng tháng 11 – Đặng Văn Ơn P.302").length).toBeLessThanOrEqual(25);
    const p = buildVietQRPayload({ bin: "970422", accountNo: "1234567899", amount: 100_000, addInfo: "Đóng tiền phòng 302 tháng mười một năm" });
    const m = p.match(/62(\d{2})08(\d{2})(.*)6304/);
    expect(m).not.toBeNull();
    expect(Number(m![2])).toBeLessThanOrEqual(25);
    expect(m![3]).toBe("Dong tien phong 302 thang");
  });

  it("từ chối BIN / STK sai", () => {
    expect(() => buildVietQRPayload({ bin: "123", accountNo: "1", amount: 1 })).toThrow();
    expect(() => buildVietQRPayload({ bin: "970436", accountNo: "abc-123", amount: 1 })).toThrow();
  });
});

describe("numberToVietnameseWords", () => {
  it.each([
    [0, "Không đồng"],
    [5_123_000, "Năm triệu một trăm hai mươi ba nghìn đồng"],
    [1_005_000, "Một triệu không trăm linh năm nghìn đồng"],
    [21_000_000, "Hai mươi mốt triệu đồng"],
    [1_234_567_000, "Một tỷ hai trăm ba mươi tư triệu năm trăm sáu mươi bảy nghìn đồng"],
    [15, "Mười lăm đồng"],
    [105, "Một trăm linh năm đồng"],
    [115, "Một trăm mười lăm đồng"],
    [110, "Một trăm mười đồng"],
    [25_000, "Hai mươi lăm nghìn đồng"],
    [11_000, "Mười một nghìn đồng"],
    [3_280_000, "Ba triệu hai trăm tám mươi nghìn đồng"],
    [1_000_005, "Một triệu không trăm linh năm đồng"],
    [2_000_000_000, "Hai tỷ đồng"],
    [1_005_000_000, "Một tỷ không trăm linh năm triệu đồng"],
    [1_000_000_000_000, "Một nghìn tỷ đồng"],
  ])("%d → %s", (n, expected) => expect(numberToVietnameseWords(n)).toBe(expected));
});

describe("tin nhắn & CSV", () => {
  it("tin nhắn nhắc phí có đủ thông tin chính", () => {
    const msg = buildReminderMessage({
      buildingName: "An Phát Gò Vấp", roomCode: "101", period: "2026-11", tenantName: "Nguyễn Văn A",
      lines: [
        { kind: "rent", description: "Tiền phòng 11/2026", quantity: 1, unit: "tháng", unitPrice: 4_200_000, amount: 4_200_000, meta: null },
        { kind: "service", description: "Tiền điện", quantity: 120, unit: "kWh", unitPrice: 3_800, amount: 456_000, meta: { previous: 1000, current: 1120 } },
      ],
      total: 4_656_000, paidAmount: 0, dueDate: "2026-12-05", code: "HD-GV01-202611-101",
      bank: { name: "Vietcombank", accountNo: "0071000123456", accountName: "CONG TY TNHH AN PHAT" },
    });
    expect(msg).toContain("Phòng 101 – An Phát Gò Vấp");
    expect(msg).toContain("Tháng 11/2026".toUpperCase());
    expect(msg).toContain("Tiền điện (1.000 → 1.120: 120 kWh): 456.000 ₫");
    expect(msg).toContain("TỔNG CỘNG: 4.656.000 ₫");
    expect(msg).toContain("Hạn thanh toán: 05/12/2026");
    expect(msg).toContain("Vietcombank – STK 0071000123456");
    expect(msg).toContain("Nội dung CK: HD-GV01-202611-101");
  });

  it("CSV có BOM, escape dấu phẩy/ngoặc kép, chặn công thức", () => {
    const csv = toCsv([["Mã", "Khách"], ["HD-1", 'Nguyễn "Tý", Q1'], ["=1+1", -5000]]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv).toContain('"Nguyễn ""Tý"", Q1"');
    expect(csv).toContain("'=1+1,-5000");
    expect(csv.endsWith("\r\n")).toBe(true);
  });
});
