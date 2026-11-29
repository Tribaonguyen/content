import os from "node:os";
import path from "node:path";
import fs from "node:fs/promises";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ZodError } from "zod";
import { and, eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { buildings, rooms, attachments } from "@/db/schema/core";
import { logbookEntries } from "@/db/schema/logbook";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import type { SessionUser } from "@/core/auth/session";
import {
  addLogPhotos, createLogEntry, reopenLogEntry, resolveLogEntry, startLogEntry,
} from "./service";
import {
  costThisMonth, countUnresolved, getLogEntry, listAssigneesByBuilding, listEntryPhotos, listLogEntries,
  listWorkflowEvents, listScopedBuildings,
} from "./queries";
import { parseLogFilters, type LogFilters } from "./logic";

type DB = Awaited<ReturnType<typeof setupTestDb>>;
const F = (p: Partial<LogFilters> = {}): LogFilters => ({ ...parseLogFilters({}).filters, ...p });

describe("Module Nhật ký — nghiệp vụ & phân quyền", () => {
  let db: DB;
  let bid: Record<string, string> = {};
  let roomId: (b: string, code: string) => string;
  let tech: SessionUser, investorAP: SessionUser, investorBM: SessionUser, managerBM: SessionUser, admin: SessionUser;
  let uploadDir: string;

  beforeAll(async () => {
    uploadDir = await fs.mkdtemp(path.join(os.tmpdir(), "logbook-test-"));
    process.env.UPLOAD_DIR = uploadDir;
    db = await setupTestDb();
    bid = Object.fromEntries((await db.select().from(buildings)).map((b) => [b.code, b.id]));
    const allRooms = await db.select().from(rooms);
    roomId = (b, code) => allRooms.find((r) => r.buildingId === bid[b] && r.code === code)!.id;
    [tech, investorAP, investorBM, managerBM, admin] = await Promise.all([
      userByEmail(DEMO.technician), userByEmail(DEMO.investorAP), userByEmail(DEMO.investorBM),
      userByEmail(DEMO.managerBM), userByEmail(DEMO.admin),
    ]);
  }, 120_000);

  afterAll(async () => {
    await fs.rm(uploadDir, { recursive: true, force: true });
  });

  const seedEntry = async (title: string) => {
    const [row] = await db.select().from(logbookEntries).where(eq(logbookEntries.title, title));
    return row;
  };

  it("chi phí sửa chữa tháng 11/2026 theo phạm vi", async () => {
    const nov = new Date("2026-11-20T00:00:00+07:00");
    expect((await costThisMonth(investorAP, nov)).total).toBe(350_000 + 1_200_000 + 800_000);
    expect((await costThisMonth(investorBM, nov)).total).toBe(0);
  });

  it("kỹ thuật (phạm vi An Phát) ghi nhật ký ở GV01 được", async () => {
    const id = await createLogEntry(tech, {
      buildingId: bid.GV01, roomId: roomId("GV01", "201"), category: "incident", severity: "high",
      title: "Chập ổ cắm", content: "Ổ cắm đầu giường cháy đen", cost: "350k", occurredAt: "2026-10-15T09:00",
    });
    const [row] = await db.select().from(logbookEntries).where(eq(logbookEntries.id, id));
    expect(row).toMatchObject({
      buildingId: bid.GV01, category: "incident", severity: "high", status: "open", cost: 350_000,
      isSystem: false, createdBy: tech.id,
    });
    expect(row.occurredAt.toISOString()).toBe("2026-10-15T02:00:00.000Z");
  });

  it("nhật ký cấp tòa (không phòng), loại không theo dõi → status null", async () => {
    const id = await createLogEntry(tech, { buildingId: bid.GV01, category: "cleaning", title: "Vệ sinh hành lang", status: "open" });
    const [row] = await db.select().from(logbookEntries).where(eq(logbookEntries.id, id));
    expect(row.roomId).toBeNull();
    expect(row.status).toBeNull();
  });

  it("kỹ thuật ghi ở TD01 (ngoài phạm vi) → ForbiddenError", async () => {
    await expect(createLogEntry(tech, { buildingId: bid.TD01, category: "incident", title: "Thử" }))
      .rejects.toBeInstanceOf(ForbiddenError);
  });

  it("phòng không thuộc tòa đã chọn → lỗi", async () => {
    await expect(createLogEntry(tech, { buildingId: bid.GV01, roomId: roomId("BT01", "201"), category: "incident", title: "Thử" }))
      .rejects.toBeInstanceOf(BusinessError);
  });

  it("không tạo được loại hệ thống (move_in, move_out, payment, system)", async () => {
    for (const category of ["move_in", "move_out", "payment", "system"]) {
      await expect(createLogEntry(tech, { buildingId: bid.GV01, category, title: "Giả mạo" })).rejects.toBeInstanceOf(ZodError);
    }
  });

  it("CĐT An Phát không ghi được (thiếu logbook.write)", async () => {
    await expect(createLogEntry(investorAP, { buildingId: bid.GV01, category: "note", title: "Thử" }))
      .rejects.toBeInstanceOf(ForbiddenError);
    const e = await seedEntry("Rò nước ống cấp WC");
    await expect(startLogEntry(investorAP, e.id)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("người phụ trách phải là kỹ thuật/quản lý có quyền với tòa", async () => {
    const list = (await listAssigneesByBuilding((await listScopedBuildings(admin))))[bid.GV01];
    expect(list.map((a) => a.id)).toContain(tech.id);
    expect(list.map((a) => a.id)).not.toContain(managerBM.id);
    await expect(createLogEntry(tech, { buildingId: bid.GV01, category: "incident", title: "Thử", assignedTo: managerBM.id }))
      .rejects.toBeInstanceOf(BusinessError);
    const id = await createLogEntry(tech, { buildingId: bid.GV01, category: "maintenance", title: "Thay vòi sen", assignedTo: tech.id });
    expect((await getLogEntry(tech, id))?.entry.assignedTo).toBe(tech.id);
  });

  it("quy trình: bắt đầu → hoàn tất (bắt buộc ghi chú) → mở lại", async () => {
    const e = await seedEntry("Rò nước ống cấp WC");
    expect(e.status).toBe("open");

    await startLogEntry(tech, e.id);
    expect((await getLogEntry(tech, e.id))?.entry.status).toBe("in_progress");
    await expect(startLogEntry(tech, e.id)).rejects.toBeInstanceOf(BusinessError);

    await expect(resolveLogEntry(tech, e.id, {})).rejects.toBeInstanceOf(ZodError);
    await expect(resolveLogEntry(tech, e.id, { resolutionNote: "   " })).rejects.toBeInstanceOf(ZodError);
    expect((await getLogEntry(tech, e.id))?.entry.status).toBe("in_progress");

    const before = Date.now();
    await resolveLogEntry(tech, e.id, { resolutionNote: "Thay ống cấp mới, hết rò", cost: "1tr2" });
    const d = (await getLogEntry(tech, e.id))!;
    expect(d.entry.status).toBe("resolved");
    expect(d.entry.resolvedBy).toBe(tech.id);
    expect(d.entry.resolvedAt!.getTime()).toBeGreaterThanOrEqual(before - 1000);
    expect(d.entry.resolutionNote).toBe("Thay ống cấp mới, hết rò");
    expect(d.entry.cost).toBe(1_200_000);
    expect(d.resolvedByName).toBe(tech.name);

    await reopenLogEntry(tech, e.id, { reason: "Khách báo rỉ lại" });
    const r = (await getLogEntry(tech, e.id))!.entry;
    expect(r).toMatchObject({ status: "open", resolvedAt: null, resolvedBy: null });

    // Lịch xử lý giữ đủ các mốc; các mốc không lọt vào dòng thời gian
    const events = await listWorkflowEvents(tech, e.id);
    expect(events.map((x) => x.title)).toEqual(["Bắt đầu xử lý", "Hoàn tất xử lý", "Mở lại"]);
    const { items } = await listLogEntries(tech, F({ buildingId: bid.GV01 }), 500);
    expect(items.some((i) => i.title === "Bắt đầu xử lý" || i.title === "Mở lại")).toBe(false);
  });

  it("nhật ký hệ thống chỉ đọc", async () => {
    const [sys] = await db.select().from(logbookEntries)
      .where(and(eq(logbookEntries.buildingId, bid.GV01), eq(logbookEntries.category, "move_in"))).limit(1);
    await expect(resolveLogEntry(tech, sys.id, { resolutionNote: "x" })).rejects.toBeInstanceOf(BusinessError);
    await expect(addLogPhotos(tech, sys.id, [new File([new Uint8Array([1])], "a.jpg", { type: "image/jpeg" })]))
      .rejects.toBeInstanceOf(BusinessError);
  });

  it("id ngoài phạm vi → không tìm thấy", async () => {
    const td = await seedEntry("Kiểm tra PCCC tháng 11");
    expect(await getLogEntry(tech, td.id)).toBeNull();
    expect(await getLogEntry(managerBM, td.id)).not.toBeNull();
    await expect(resolveLogEntry(tech, td.id, { resolutionNote: "x" })).rejects.toBeInstanceOf(NotFoundError);
    expect(await getLogEntry(tech, "khong-phai-uuid")).toBeNull();
  });

  it("CĐT Bình Minh chỉ thấy nhật ký TD01", async () => {
    const { items } = await listLogEntries(investorBM, F(), 1000);
    expect(items.length).toBeGreaterThan(0);
    expect(new Set(items.map((i) => i.buildingId))).toEqual(new Set([bid.TD01]));
    const counts = await countUnresolved(investorBM);
    expect(counts.high.open).toBe(1); // "Kiểm tra PCCC tháng 11" (TD01)
    expect(counts.normal.in_progress).toBe(0);
    // Lọc theo tòa ngoài phạm vi cũng không lộ dữ liệu
    expect((await listLogEntries(investorBM, F({ buildingId: bid.GV01 }), 50)).items).toHaveLength(0);
  });

  it("lọc status=open trả đúng", async () => {
    const { items } = await listLogEntries(admin, F({ status: "open" }), 1000);
    expect(items.length).toBeGreaterThan(0);
    expect(items.every((i) => i.status === "open")).toBe(true);
    expect(items.map((i) => i.title)).toEqual(expect.arrayContaining(["Kiểm tra PCCC tháng 11", "Chập ổ cắm"]));
    const unresolved = await listLogEntries(admin, F({ status: "unresolved" }), 1000);
    expect(unresolved.items.some((i) => i.status === "in_progress")).toBe(true);
    expect(unresolved.items.every((i) => i.status === "open" || i.status === "in_progress")).toBe(true);
  });

  it("lọc theo loại, mức độ, phòng, tìm chữ, ẩn hệ thống; phân trang", async () => {
    const inc = await listLogEntries(admin, F({ category: "incident", severity: "critical" }), 100);
    expect(inc.items.every((i) => i.category === "incident" && i.severity === "critical")).toBe(true);
    const room = await listLogEntries(admin, F({ roomId: roomId("GV01", "104") }), 100);
    expect(room.items.every((i) => i.roomId === roomId("GV01", "104"))).toBe(true);
    expect(room.items.map((i) => i.title)).toContain("Máy lạnh không lạnh");
    const q = await listLogEntries(admin, F({ q: "bình chữa cháy" }), 100);
    expect(q.items.map((i) => i.title)).toEqual(expect.arrayContaining(["Kiểm tra PCCC định kỳ tháng 11", "Kiểm tra PCCC tháng 11"]));
    const manual = await listLogEntries(admin, F({ hideSystem: true }), 1000);
    expect(manual.items.every((i) => !i.isSystem)).toBe(true);
    const page = await listLogEntries(admin, F(), 5);
    expect(page.items).toHaveLength(5);
    expect(page.hasMore).toBe(true);
    // Sắp xếp mới nhất trước
    const times = page.items.map((i) => i.occurredAt.getTime());
    expect([...times].sort((a, b) => b - a)).toEqual(times);
  });

  it("tạo kèm ảnh và thêm ảnh sau", async () => {
    const jpg = () => new File([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])], "hien-truong.jpg", { type: "image/jpeg" });
    const id = await createLogEntry(tech, { buildingId: bid.BT01, category: "incident", title: "Nứt kính cửa sổ" }, [jpg(), jpg()]);
    expect(await listEntryPhotos(tech, id)).toHaveLength(2);
    await addLogPhotos(tech, id, [jpg()]);
    const photos = await listEntryPhotos(tech, id);
    expect(photos).toHaveLength(3);
    expect(photos[0].uploadedByName).toBe(tech.name);
    const [att] = await db.select().from(attachments).where(eq(attachments.id, photos[0].id));
    expect(att).toMatchObject({ entityType: "logbook_entry", buildingId: bid.BT01 });
    // File sai loại bị chặn trước khi lưu
    await expect(addLogPhotos(tech, id, [new File(["x"], "a.pdf", { type: "application/pdf" })])).rejects.toBeInstanceOf(BusinessError);
    // CĐT (chỉ xem) không thêm được ảnh
    await expect(addLogPhotos(investorAP, id, [jpg()])).rejects.toBeInstanceOf(ForbiddenError);
    const listed = await listLogEntries(tech, F({ q: "Nứt kính" }), 10);
    expect(listed.items[0].photoCount).toBe(3);
  });
});
