import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { buildings, rooms } from "@/db/schema/core";
import { contracts } from "@/db/schema/customers";
import { logbookEntries } from "@/db/schema/logbook";
import { ForbiddenError } from "@/core/errors";
import type { DB } from "@/db/client";
import {
  getBuilding, getOccupancySummary, getRoomDetail, listBuildingRooms, listBuildings, listInvestorOptions,
} from "./queries";
import {
  FieldError, bulkCreateRoomsService, changeRoomStatusService, createBuildingService, createRoomService, updateRoomService,
} from "./service";
import { buildingSchema, bulkRoomsSchema, roomSchema } from "./schemas";

let db: DB;
let ids: Record<string, string> = {};

const roomOf = async (buildingCode: string, code: string) => {
  const [r] = await db.select().from(rooms).where(and(eq(rooms.buildingId, ids[buildingCode]), eq(rooms.code, code)));
  return r;
};

beforeAll(async () => {
  db = await setupTestDb();
  const rows = await db.select().from(buildings);
  ids = Object.fromEntries(rows.map((r) => [r.code, r.id]));
}, 120_000);

describe("Phạm vi dữ liệu tòa/phòng", () => {
  it("Quản lý Bình Minh KHÔNG lấy được tòa GV01 qua các hàm query", async () => {
    const u = await userByEmail(DEMO.managerBM);
    expect(await getBuilding(u, ids.GV01)).toBeNull();
    expect(await listBuildingRooms(u, ids.GV01)).toEqual([]);
    const list = await listBuildings(u);
    expect(list.map((b) => b.code)).toEqual(["TD01"]);
    const gvRoom = await roomOf("GV01", "101");
    expect(await getRoomDetail(u, gvRoom.id)).toBeNull();
    // Tòa của mình thì lấy được
    expect((await getBuilding(u, ids.TD01))?.code).toBe("TD01");
  });

  it("CĐT An Phát thấy đúng 2 tòa của mình, có số phòng & CĐT", async () => {
    const u = await userByEmail(DEMO.investorAP);
    const list = await listBuildings(u);
    expect(list.map((b) => b.code).sort()).toEqual(["BT01", "GV01"]);
    expect(list.every((b) => b.investorName === "CĐT An Phát")).toBe(true);
    const gv = list.find((b) => b.code === "GV01")!;
    expect(gv.counts.total).toBe(20);
    expect(gv.counts.maintenance).toBeGreaterThanOrEqual(1);
    expect((await listInvestorOptions(u)).map((i) => i.code)).toEqual(["AP"]);
  });

  it("tìm kiếm không dấu & lọc theo CĐT", async () => {
    const admin = await userByEmail(DEMO.admin);
    expect((await listBuildings(admin, { q: "go vap" })).map((b) => b.code)).toEqual(["GV01"]);
    expect((await listBuildings(admin, { q: "thu duc" })).map((b) => b.code)).toEqual(["TD01"]);
    const bm = (await listInvestorOptions(admin)).find((i) => i.code === "BM")!;
    expect((await listBuildings(admin, { investorId: bm.id })).map((b) => b.code)).toEqual(["TD01"]);
    expect(await getBuilding(admin, "khong-phai-uuid")).toBeNull();
  });

  it("sơ đồ phòng: tên khách chỉ hiện khi có quyền tenant.view", async () => {
    const mgr = await userByEmail(DEMO.managerAP);
    const tiles = await listBuildingRooms(mgr, ids.GV01);
    expect(tiles).toHaveLength(20);
    expect(tiles.some((t) => t.status === "occupied" && t.tenantName)).toBe(true);
    expect(tiles[0]).not.toHaveProperty("floorPrice");
    const tech = await userByEmail(DEMO.technician); // không có tenant.view
    expect((await listBuildingRooms(tech, ids.GV01)).every((t) => t.tenantName === null)).toBe(true);
  });

  it("tổng hợp dashboard theo phạm vi", async () => {
    const s = await getOccupancySummary(await userByEmail(DEMO.investorAP));
    expect(s.byBuilding.map((b) => b.code)).toEqual(["BT01", "GV01"]);
    expect(s.total.total).toBe(20 + 16);
    expect(s.total.total).toBe(s.total.vacant + s.total.reserved + s.total.occupied + s.total.notice + s.total.maintenance);
  });
});

describe("Tạo nhanh nhiều phòng", () => {
  const input = (buildingId: string) => bulkRoomsSchema.parse({
    buildingId, floorFrom: "3", floorTo: "4", perFloor: "5", roomType: "phong_tro", areaM2: "18",
    listPrice: "3tr2", floorPrice: "3tr", maxOccupants: "3",
  });

  it("bỏ qua mã đã tồn tại và báo lại", async () => {
    const u = await userByEmail(DEMO.managerBM);
    const res = await bulkCreateRoomsService(u, input(ids.TD01));
    expect(res.created).toEqual(["401", "402", "403", "404", "405"]);
    expect(res.skipped).toEqual(["301", "302", "303", "304", "305"]);

    const r401 = await roomOf("TD01", "401");
    expect(r401).toMatchObject({ floor: 4, status: "vacant", listPrice: 3_200_000, floorPrice: 3_000_000, depositAmount: 3_200_000, maxOccupants: 3 });

    // Chạy lại → không tạo thêm gì
    const again = await bulkCreateRoomsService(u, input(ids.TD01));
    expect(again.created).toEqual([]);
    expect(again.skipped).toHaveLength(10);
    const all = await db.select().from(rooms).where(eq(rooms.buildingId, ids.TD01));
    expect(all).toHaveLength(15 + 5);
  });

  it("không tạo được phòng ở tòa ngoài phạm vi / khi thiếu quyền", async () => {
    await expect(bulkCreateRoomsService(await userByEmail(DEMO.managerBM), input(ids.GV01))).rejects.toBeInstanceOf(ForbiddenError);
    await expect(bulkCreateRoomsService(await userByEmail(DEMO.investorBM), input(ids.TD01))).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("Đổi trạng thái thủ công", () => {
  it("không cho chuyển phòng đang có HĐ active sang bảo trì", async () => {
    const u = await userByEmail(DEMO.managerAP);
    const [c] = await db.select().from(contracts).where(and(eq(contracts.buildingId, ids.GV01), eq(contracts.status, "active"))).limit(1);
    const [before] = await db.select().from(rooms).where(eq(rooms.id, c.roomId));
    await expect(changeRoomStatusService(u, { roomId: c.roomId, status: "maintenance", reason: null }))
      .rejects.toThrow(/hợp đồng hiệu lực/);
    const [after] = await db.select().from(rooms).where(eq(rooms.id, c.roomId));
    expect(after.status).toBe(before.status);
  });

  it("phòng không có HĐ: khóa bảo trì ↔ mở khóa, ghi nhật ký qua setRoomStatus", async () => {
    const u = await userByEmail(DEMO.managerBM);
    const r = await roomOf("TD01", "401"); // vừa tạo ở trên, đang trống
    await expect(changeRoomStatusService(u, { roomId: r.id, status: "vacant", reason: null })).rejects.toThrow(/Bảo trì/);
    await changeRoomStatusService(u, { roomId: r.id, status: "maintenance", reason: "Sơn lại tường" });
    expect((await roomOf("TD01", "401")).status).toBe("maintenance");
    const logs = await db.select().from(logbookEntries).where(eq(logbookEntries.roomId, r.id));
    expect(logs.some((l) => l.content === "Sơn lại tường")).toBe(true);
    await changeRoomStatusService(u, { roomId: r.id, status: "vacant", reason: null });
    expect((await roomOf("TD01", "401")).status).toBe("vacant");
  });

  it("không đổi được trạng thái phòng ngoài phạm vi", async () => {
    const r = await roomOf("GV01", "103");
    await expect(changeRoomStatusService(await userByEmail(DEMO.managerBM), { roomId: r.id, status: "vacant", reason: null }))
      .rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe("Tạo/sửa tòa & phòng", () => {
  const buildingInput = (code: string, investorId: string) => buildingSchema.parse({
    investorId, code, name: "Tòa thử nghiệm", propertyType: "nha_tro", address: "1 Đường số 1",
    floors: "3", billingDay: "1", dueDay: "5", prorateRent: "on",
  });

  it("trùng mã tòa → lỗi thân thiện (mã tự viết hoa)", async () => {
    const admin = await userByEmail(DEMO.admin);
    const bm = (await listInvestorOptions(admin)).find((i) => i.code === "BM")!;
    const err = await createBuildingService(admin, buildingInput("gv01", bm.id)).catch((e) => e);
    expect(err).toBeInstanceOf(FieldError);
    expect(err.message).toMatch(/GV01.*đã được dùng/);

    const id = await createBuildingService(admin, buildingInput("td02", bm.id));
    expect((await getBuilding(admin, id))?.code).toBe("TD02");
    // Quản lý BM chỉ có phạm vi theo tòa TD01 → không thấy tòa mới
    expect(await getBuilding(await userByEmail(DEMO.managerBM), id)).toBeNull();
  });

  it("chỉ vai trò có building.create mới tạo được tòa", async () => {
    const mgr = await userByEmail(DEMO.managerAP);
    await expect(createBuildingService(mgr, buildingInput("AP99", mgr.scope.investorIds[0]))).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("trùng mã phòng trong tòa → lỗi; sửa phòng giữ đặc điểm lạ", async () => {
    const u = await userByEmail(DEMO.managerBM);
    const dup = roomSchema.parse({ code: "101", floor: "1", roomType: "phong_tro", listPrice: "3tr", maxOccupants: "2" });
    await expect(createRoomService(u, ids.TD01, dup)).rejects.toThrow(/đã có trong tòa/);

    const id = await createRoomService(u, ids.TD01, roomSchema.parse({
      code: "g01", floor: "0", roomType: "phong_tro", listPrice: "2tr9", maxOccupants: "2", features: { window: "troi" },
    }));
    const [created] = await db.select().from(rooms).where(eq(rooms.id, id));
    expect(created).toMatchObject({ code: "G01", depositAmount: 2_900_000, features: { window: "troi" } });

    await db.update(rooms).set({ features: { window: "troi", custom: "x" } }).where(eq(rooms.id, id));
    await updateRoomService(u, id, roomSchema.parse({
      code: "G01", floor: "0", roomType: "phong_tro", listPrice: "3tr", depositAmount: "6tr", maxOccupants: "2", features: { pet: "co" },
    }));
    const [updated] = await db.select().from(rooms).where(eq(rooms.id, id));
    expect(updated).toMatchObject({ listPrice: 3_000_000, depositAmount: 6_000_000, features: { custom: "x", pet: "co" } });

    await expect(updateRoomService(u, (await roomOf("GV01", "101")).id, dup)).rejects.toBeInstanceOf(ForbiddenError);
  });
});
