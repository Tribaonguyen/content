import { describe, expect, it } from "vitest";
import {
  canTransition, dayKeyVN, dayLabel, excerpt, formatAge, groupByDay, incidentAgeDays, initialStatus, likePattern,
  logbookHref, monthRangeVN, parseLogFilters, parseVNLocalInput, refLink, sortUnresolved, toVNLocalInput, validatePhotos,
} from "./logic";
import { createEntrySchema, resolveSchema } from "./validation";

const vn = (s: string) => new Date(`${s}+07:00`);
const UUID = "0b7f6a52-1c1d-4d3a-9d7e-3f1b2c4d5e6f";

describe("Nhóm theo ngày (giờ VN)", () => {
  it("ranh giới nửa đêm tính theo giờ VN, không theo UTC", () => {
    // 27/11 17:30 UTC = 28/11 00:30 giờ VN
    expect(dayKeyVN(new Date("2026-11-27T17:30:00Z"))).toBe("2026-11-28");
    // 27/11 16:59 UTC = 27/11 23:59 giờ VN
    expect(dayKeyVN(new Date("2026-11-27T16:59:00Z"))).toBe("2026-11-27");
  });

  it("gom đúng nhóm, giữ thứ tự", () => {
    const items = [
      { id: "a", occurredAt: vn("2026-11-28T08:00:00") },
      { id: "b", occurredAt: vn("2026-11-28T00:10:00") },
      { id: "c", occurredAt: vn("2026-11-27T23:50:00") },
      { id: "d", occurredAt: vn("2026-11-20T10:00:00") },
    ];
    const g = groupByDay(items);
    expect(g.map((x) => x.day)).toEqual(["2026-11-28", "2026-11-27", "2026-11-20"]);
    expect(g[0].items.map((x) => x.id)).toEqual(["a", "b"]);
    expect(g[1].items.map((x) => x.id)).toEqual(["c"]);
  });

  it("nhãn ngày: Hôm nay / Hôm qua / thứ", () => {
    expect(dayLabel("2026-11-28", "2026-11-28")).toEqual({ title: "Hôm nay", date: "Thứ Bảy, 28/11/2026" });
    expect(dayLabel("2026-11-27", "2026-11-28").title).toBe("Hôm qua");
    expect(dayLabel("2026-11-22", "2026-11-28")).toEqual({ title: "Chủ nhật", date: "22/11/2026" });
  });
});

describe("Tuổi sự cố", () => {
  const now = vn("2026-11-28T08:00:00");
  it("tính theo ngày lịch giờ VN", () => {
    expect(incidentAgeDays(vn("2026-11-28T07:00:00"), now)).toBe(0);
    expect(incidentAgeDays(vn("2026-11-27T23:00:00"), now)).toBe(1);
    expect(incidentAgeDays(vn("2026-11-18T09:30:00"), now)).toBe(10);
    expect(incidentAgeDays(vn("2026-10-29T09:30:00"), now)).toBe(30);
  });
  it("thời điểm tương lai → 0", () => {
    expect(incidentAgeDays(vn("2026-11-29T09:00:00"), now)).toBe(0);
  });
  it("hiển thị", () => {
    expect(formatAge(0)).toBe("Hôm nay");
    expect(formatAge(5)).toBe("5 ngày");
  });
  it("sắp xếp: nặng trước, cũ trước", () => {
    const list = sortUnresolved([
      { id: 1, severity: "normal" as const, occurredAt: vn("2026-11-01T00:00:00") },
      { id: 2, severity: "critical" as const, occurredAt: vn("2026-11-20T00:00:00") },
      { id: 3, severity: "critical" as const, occurredAt: vn("2026-11-10T00:00:00") },
    ]);
    expect(list.map((x) => x.id)).toEqual([3, 2, 1]);
  });
});

describe("Giờ VN cho ô datetime-local", () => {
  it("định dạng & đọc lại", () => {
    const d = new Date("2026-11-28T01:05:00Z");
    expect(toVNLocalInput(d)).toBe("2026-11-28T08:05");
    expect(parseVNLocalInput("2026-11-28T08:05")?.toISOString()).toBe("2026-11-28T01:05:00.000Z");
  });
  it("từ chối giá trị sai", () => {
    expect(parseVNLocalInput("28/11/2026 08:05")).toBeNull();
    expect(parseVNLocalInput("2026-02-31T08:00")).toBeNull();
  });
  it("khoảng tháng theo giờ VN", () => {
    const r = monthRangeVN(new Date("2026-11-30T18:00:00Z")); // = 01/12 01:00 giờ VN
    expect(r.period).toBe("2026-12");
    expect(r.start.toISOString()).toBe("2026-11-30T17:00:00.000Z");
    expect(r.end.toISOString()).toBe("2026-12-31T17:00:00.000Z");
  });
});

describe("Bộ lọc URL", () => {
  it("đọc & bỏ qua giá trị lạ", () => {
    const { filters, invalidId } = parseLogFilters({ category: "incident", status: "unresolved", severity: "xx", system: "0", page: "3", q: "  rò  " });
    expect(invalidId).toBe(false);
    expect(filters).toEqual({
      buildingId: undefined, roomId: undefined, category: "incident", status: "unresolved",
      severity: undefined, q: "rò", hideSystem: true, page: 3,
    });
  });
  it("id sai định dạng → invalidId", () => {
    expect(parseLogFilters({ roomId: "1 OR 1=1" }).invalidId).toBe(true);
    expect(parseLogFilters({ buildingId: UUID }).filters.buildingId).toBe(UUID);
  });
  it("dựng URL, đổi bộ lọc về trang 1", () => {
    const f = parseLogFilters({ buildingId: UUID, status: "open", page: "2" }).filters;
    expect(logbookHref(f)).toBe(`/logbook?buildingId=${UUID}&status=open`);
    expect(logbookHref(f, { page: 2 })).toBe(`/logbook?buildingId=${UUID}&status=open&page=2`);
    expect(logbookHref(f, { status: undefined, buildingId: undefined })).toBe("/logbook");
  });
  it("escape ký tự đặc biệt khi tìm kiếm", () => {
    expect(likePattern("50%_a")).toBe("%50\\%\\_a%");
  });
});

describe("Quy trình & hiển thị", () => {
  it("trạng thái ban đầu", () => {
    expect(initialStatus("incident")).toBe("open");
    expect(initialStatus("maintenance", "resolved")).toBe("resolved");
    expect(initialStatus("cleaning", "open")).toBeNull();
  });
  it("chuyển trạng thái", () => {
    expect(canTransition("open", "start")).toBe(true);
    expect(canTransition("in_progress", "start")).toBe(false);
    expect(canTransition("in_progress", "resolve")).toBe(true);
    expect(canTransition("resolved", "resolve")).toBe(false);
    expect(canTransition("resolved", "reopen")).toBe(true);
    expect(canTransition(null, "resolve")).toBe(false);
  });
  it("liên kết đối tượng gốc", () => {
    expect(refLink("contract", UUID)?.href).toBe(`/contracts/${UUID}`);
    expect(refLink("invoice", UUID)?.href).toBe(`/invoices/${UUID}`);
    expect(refLink("room", UUID)?.href).toBe(`/rooms/${UUID}`);
    expect(refLink("payment", UUID)).toBeNull();
    expect(refLink("contract", "../../x")).toBeNull();
  });
  it("trích nội dung", () => {
    expect(excerpt("  a \n b ")).toBe("a b");
    expect(excerpt("một hai ba bốn năm sáu", 12)).toBe("một hai ba…");
  });
  it("kiểm tra ảnh", () => {
    expect(validatePhotos([{ size: 1000, type: "image/jpeg" }])).toBeNull();
    expect(validatePhotos([{ size: 1000, type: "application/pdf" }])).toMatch(/Chỉ nhận ảnh/);
    expect(validatePhotos([{ size: 2 * 1024 * 1024, type: "image/png" }])).toMatch(/1,5MB/);
    expect(validatePhotos(Array.from({ length: 11 }, () => ({ size: 10, type: "image/png" })))).toMatch(/Tối đa/);
  });
});

describe("Validate form", () => {
  const base = { buildingId: UUID, category: "incident", title: "Rò nước" };
  it("đọc tiền kiểu Việt & mặc định", () => {
    const r = createEntrySchema.parse({ ...base, cost: "1tr2", roomId: "" });
    expect(r.cost).toBe(1_200_000);
    expect(r.severity).toBe("normal");
    expect(r.roomId).toBeUndefined();
    expect(createEntrySchema.parse({ ...base, cost: "350k" }).cost).toBe(350_000);
  });
  it("từ chối tiền sai, loại hệ thống, tương lai", () => {
    expect(createEntrySchema.safeParse({ ...base, cost: "abc" }).success).toBe(false);
    expect(createEntrySchema.safeParse({ ...base, category: "move_in" }).success).toBe(false);
    expect(createEntrySchema.safeParse({ ...base, category: "payment" }).success).toBe(false);
    expect(createEntrySchema.safeParse({ ...base, occurredAt: "2099-01-01T08:00" }).success).toBe(false);
    expect(createEntrySchema.safeParse({ ...base, title: "   " }).success).toBe(false);
  });
  it("đọc thời điểm giờ VN", () => {
    expect(createEntrySchema.parse({ ...base, occurredAt: "2026-10-15T09:00" }).occurredAt?.toISOString()).toBe("2026-10-15T02:00:00.000Z");
  });
  it("hoàn tất bắt buộc ghi chú", () => {
    expect(resolveSchema.safeParse({}).success).toBe(false);
    expect(resolveSchema.safeParse({ resolutionNote: "  " }).success).toBe(false);
    expect(resolveSchema.parse({ resolutionNote: "Đã thay ống", cost: "" })).toEqual({ resolutionNote: "Đã thay ống", cost: undefined });
  });
});
