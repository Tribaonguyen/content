import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { SessionUser } from "@/core/auth/session";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import { auditLogs, buildings, rooms } from "@/db/schema/core";
import { contractMembers, contractServices, contracts, tenants } from "@/db/schema/customers";
import { services } from "@/db/schema/billing";
import { logbookEntries } from "@/db/schema/logbook";
import {
  FieldBusinessError, addContractMember, cancelNotice, checkoutContract, createContract, createTenant,
  extendContract, giveNotice, removeContractMember, updateContractServices, updateTenant,
} from "./service";
import {
  getContractDetail, getDashboardAttention, getNewContractContext, getRoomContracts, getTenantDetail,
  listContracts, listTenants,
} from "./queries";
import { createContractSchema, tenantSchema, type CreateContractInput } from "./schemas";

const TODAY = "2026-11-28";
type DB = Awaited<ReturnType<typeof setupTestDb>>;

let db: DB;
let manager: SessionUser, managerBM: SessionUser, investorAP: SessionUser, investorBM: SessionUser, admin: SessionUser;
let bld: Record<string, string>;

/** Phòng chưa có HĐ hiệu lực trong tòa. */
async function freeRooms(buildingCode: string) {
  const all = await db.select().from(rooms).where(and(eq(rooms.buildingId, bld[buildingCode]), isNull(rooms.archivedAt)));
  const active = await db.select({ roomId: contracts.roomId }).from(contracts).where(eq(contracts.status, "active"));
  const busy = new Set(active.map((a) => a.roomId));
  return all.filter((r) => !busy.has(r.id)).sort((a, b) => a.code.localeCompare(b.code));
}

async function buildingServices(buildingCode: string) {
  const rows = await db.select().from(services).where(eq(services.buildingId, bld[buildingCode]));
  return Object.fromEntries(rows.map((s) => [s.code, s]));
}

/** Input lập HĐ qua đúng schema mà form gửi lên (tiền dạng "4tr2"). */
function contractInput(raw: Record<string, unknown>): CreateContractInput {
  return createContractSchema.parse({ tenantMode: "new", startDate: TODAY, termMonths: 12, occupants: 1, ...raw });
}

let phoneSeq = 0;
const newPhone = () => `0987${String(100000 + ++phoneSeq).slice(-6)}`;
const newId = () => `0799${String(10000000 + phoneSeq * 7919).slice(-8)}`;

beforeAll(async () => {
  db = await setupTestDb();
  [manager, managerBM, investorAP, investorBM, admin] = await Promise.all([
    userByEmail(DEMO.managerAP), userByEmail(DEMO.managerBM), userByEmail(DEMO.investorAP),
    userByEmail(DEMO.investorBM), userByEmail(DEMO.admin),
  ]);
  bld = Object.fromEntries((await db.select().from(buildings)).map((b) => [b.code, b.id]));
}, 120_000);

describe("khối tổng quan (dữ liệu demo ban đầu)", () => {
  it("đếm HĐ đã báo trả trong phạm vi quản lý An Phát", async () => {
    const d = await getDashboardAttention(manager, TODAY);
    expect(d.notice).toBe(4); // GV01 + BT01, mỗi tòa 2 phòng báo trả
    expect(d.top.length).toBeLessThanOrEqual(5);
    expect(d.top.every((t) => [bld.GV01, bld.BT01].includes(t.buildingId))).toBe(true);
    const bm = await getDashboardAttention(managerBM, TODAY);
    expect(bm.notice).toBe(2);
  });
});

describe("lập hợp đồng", () => {
  let contractId: string;
  let roomId: string;

  it("lập HĐ cho phòng trống → contract + members + contract_services + phòng occupied + nhật ký + audit", async () => {
    const room = (await freeRooms("GV01"))[0];
    roomId = room.id;
    const svc = await buildingServices("GV01");
    const input = contractInput({
      roomId,
      newTenant: { fullName: "Khách Thử Nghiệm", phone: newPhone(), idNumber: newId() },
      newOccupants: [{ fullName: "Người Ở Cùng" }],
      occupants: 2,
      rentAmount: "4tr2",
      depositAmount: "4.200.000",
      services: [
        { serviceId: svc.dien.id },
        { serviceId: svc.nuoc.id, quantity: 9 }, // per_person → server ép = số người
        { serviceId: svc.internet.id, unitPrice: "80k" },
        { serviceId: svc.xe.id, quantity: 2 },
      ],
    });
    const res = await createContract(manager, input, { today: TODAY });
    contractId = res.id;
    expect(res.code).toBe(`HĐ-GV01-${room.code}-261128`);

    const [c] = await db.select().from(contracts).where(eq(contracts.id, res.id));
    expect(c).toMatchObject({ status: "active", rentAmount: 4_200_000, depositAmount: 4_200_000, endDate: "2027-11-28", occupants: 2, depositStatus: "held" });

    const members = await db.select().from(contractMembers).where(eq(contractMembers.contractId, res.id));
    expect(members).toHaveLength(2);
    expect(members.filter((m) => m.role === "primary")).toHaveLength(1);

    const cs = await db.select().from(contractServices).where(eq(contractServices.contractId, res.id));
    const byId = Object.fromEntries(cs.map((x) => [x.serviceId, x]));
    expect(cs).toHaveLength(4);
    expect(byId[svc.nuoc.id].quantity).toBe(2);
    expect(byId[svc.xe.id].quantity).toBe(2);
    expect(byId[svc.internet.id].unitPrice).toBe(80_000);
    expect(byId[svc.dien.id].unitPrice).toBeNull();

    const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(r.status).toBe("occupied");

    const logs = await db.select().from(logbookEntries).where(and(eq(logbookEntries.refId, res.id), eq(logbookEntries.category, "move_in")));
    expect(logs).toHaveLength(1);
    const [audit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, res.id), eq(auditLogs.action, "contract.create")));
    expect(audit.data).toMatchObject({ rentAmount: 4_200_000, depositAmount: 4_200_000 });
  });

  it("lập HĐ thứ 2 cho cùng phòng → BusinessError", async () => {
    const input = contractInput({
      roomId, rentAmount: "4tr", depositAmount: "4tr",
      newTenant: { fullName: "Khách Thứ Hai", phone: newPhone(), idNumber: newId() },
    });
    await expect(createContract(manager, input, { today: TODAY })).rejects.toBeInstanceOf(BusinessError);
  });

  it("quản lý Bình Minh lập HĐ cho phòng ở GV01 → ForbiddenError", async () => {
    const room = (await freeRooms("GV01"))[0];
    const input = contractInput({
      roomId: room.id, rentAmount: "4tr", depositAmount: "4tr",
      newTenant: { fullName: "Khách Ngoài Phạm Vi", phone: newPhone(), idNumber: newId() },
    });
    await expect(createContract(managerBM, input, { today: TODAY })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("CĐT (chỉ xem) không được lập HĐ", async () => {
    const room = (await freeRooms("GV01"))[0];
    const input = contractInput({
      roomId: room.id, rentAmount: "4tr", depositAmount: "4tr",
      newTenant: { fullName: "Khách CĐT", phone: newPhone(), idNumber: newId() },
    });
    await expect(createContract(investorAP, input, { today: TODAY })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("vượt số người tối đa phải xác nhận", async () => {
    const room = (await freeRooms("GV01"))[0];
    const base = {
      roomId: room.id, rentAmount: "4tr", depositAmount: "4tr", occupants: room.maxOccupants + 1,
      newTenant: { fullName: "Khách Đông Người", phone: newPhone(), idNumber: newId() },
    };
    await expect(createContract(manager, contractInput(base), { today: TODAY })).rejects.toBeInstanceOf(FieldBusinessError);
  });

  it("SĐT trùng khách đã có trong cùng CĐT → lỗi kèm tên khách", async () => {
    const [existing] = await db.select().from(tenants).where(eq(tenants.buildingId, bld.GV01)).limit(1);
    const room = (await freeRooms("BT01"))[0];
    const input = contractInput({
      roomId: room.id, rentAmount: "5tr", depositAmount: "5tr",
      newTenant: { fullName: "Khách Trùng Số", phone: existing.phone, idNumber: newId() },
    });
    const err = await createContract(manager, input, { today: TODAY }).catch((e) => e);
    expect(err).toBeInstanceOf(FieldBusinessError);
    expect(err.message).toContain(existing.fullName);
    expect(err.fieldErrors).toHaveProperty("newTenant.phone");
  });

  it("ngày bắt đầu trong tương lai → phòng reserved, nhật ký 'Đặt cọc giữ phòng'", async () => {
    const room = (await freeRooms("BT01"))[0];
    const res = await createContract(manager, contractInput({
      roomId: room.id, startDate: "2026-12-10", rentAmount: "5tr", depositAmount: "5tr",
      newTenant: { fullName: "Khách Giữ Chỗ", phone: newPhone(), idNumber: newId() },
    }), { today: TODAY });
    const [r] = await db.select().from(rooms).where(eq(rooms.id, room.id));
    expect(r.status).toBe("reserved");
    const logs = await db.select().from(logbookEntries).where(eq(logbookEntries.refId, res.id));
    expect(logs.some((l) => l.category === "note" && l.title.startsWith("Đặt cọc giữ phòng"))).toBe(true);
  });

  it("báo trả → phòng notice; hủy báo trả → occupied", async () => {
    await giveNotice(manager, { contractId, noticeDate: TODAY, moveOutDate: "2026-12-31" });
    let [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(r).toMatchObject({ status: "notice", availableFrom: "2026-12-31" });
    await cancelNotice(manager, contractId, { today: TODAY });
    [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(r).toMatchObject({ status: "occupied", availableFrom: null });
    const [c] = await db.select().from(contracts).where(eq(contracts.id, contractId));
    expect(c.noticeDate).toBeNull();
  });

  it("gia hạn + đổi tiền phòng → audit contract.extend", async () => {
    await expect(extendContract(manager, { contractId, newEndDate: "2027-01-01" })).rejects.toBeInstanceOf(FieldBusinessError);
    await extendContract(manager, { contractId, newEndDate: "2028-11-28", newRent: 4_500_000 });
    const [c] = await db.select().from(contracts).where(eq(contracts.id, contractId));
    expect(c).toMatchObject({ endDate: "2028-11-28", rentAmount: 4_500_000, termMonths: 24 });
    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, contractId), eq(auditLogs.action, "contract.extend")));
    expect(audits[0].data).toMatchObject({ oldRent: 4_200_000, newRent: 4_500_000 });
  });

  it("sửa dịch vụ: số xe 3, tắt internet (quantity 0, không xóa dòng)", async () => {
    const svc = await buildingServices("GV01");
    await updateContractServices(manager, {
      contractId,
      services: [
        { serviceId: svc.xe.id, enabled: true, quantity: 3, unitPrice: undefined },
        { serviceId: svc.internet.id, enabled: false, quantity: 1, unitPrice: 80_000 },
        { serviceId: svc.quan_ly.id, enabled: true, quantity: 1, unitPrice: undefined },
      ],
    });
    const cs = await db.select().from(contractServices).where(eq(contractServices.contractId, contractId));
    const byId = Object.fromEntries(cs.map((x) => [x.serviceId, x]));
    expect(byId[svc.xe.id].quantity).toBe(3);
    expect(byId[svc.internet.id].quantity).toBe(0);
    expect(byId[svc.quan_ly.id].quantity).toBe(1);
  });

  it("thêm/bớt người ở → số người & dịch vụ theo người cập nhật", async () => {
    const svc = await buildingServices("GV01");
    await addContractMember(manager, { contractId, mode: "new", person: { fullName: "Người Thứ Ba", phone: undefined, idNumber: undefined } });
    let [c] = await db.select().from(contracts).where(eq(contracts.id, contractId));
    expect(c.occupants).toBe(3);
    let [nuoc] = await db.select().from(contractServices).where(and(eq(contractServices.contractId, contractId), eq(contractServices.serviceId, svc.nuoc.id)));
    expect(nuoc.quantity).toBe(3);

    const third = (await db.select({ tenantId: contractMembers.tenantId, fullName: tenants.fullName }).from(contractMembers)
      .innerJoin(tenants, eq(tenants.id, contractMembers.tenantId)).where(eq(contractMembers.contractId, contractId)))
      .find((m) => m.fullName === "Người Thứ Ba")!;
    await removeContractMember(manager, { contractId, tenantId: third.tenantId });
    [c] = await db.select().from(contracts).where(eq(contracts.id, contractId));
    expect(c.occupants).toBe(2);
    [nuoc] = await db.select().from(contractServices).where(and(eq(contractServices.contractId, contractId), eq(contractServices.serviceId, svc.nuoc.id)));
    expect(nuoc.quantity).toBe(2);
    await expect(removeContractMember(manager, { contractId, tenantId: c.primaryTenantId })).rejects.toBeInstanceOf(BusinessError);
  });

  it("trả phòng → contract ended, phòng vacant, hoàn cọc đúng", async () => {
    const res = await checkoutContract(manager, {
      contractId, moveOutDate: "2026-12-15", roomAfter: "vacant", note: "Bàn giao chìa khóa",
      deductions: [{ amount: 300_000, note: "Vệ sinh" }, { amount: 200_000, note: "Hư rèm" }],
    });
    expect(res).toMatchObject({ refund: 3_700_000, owed: 0, depositStatus: "partially_refunded", period: "2026-12" });
    const [c] = await db.select().from(contracts).where(eq(contracts.id, contractId));
    expect(c).toMatchObject({
      status: "ended", moveOutDate: "2026-12-15", depositRefundAmount: 3_700_000, depositDeduction: 500_000,
      depositStatus: "partially_refunded",
    });
    expect(c.settlementNote).toContain("Vệ sinh");
    const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(r.status).toBe("vacant");
    const logs = await db.select().from(logbookEntries).where(and(eq(logbookEntries.refId, contractId), eq(logbookEntries.category, "move_out")));
    expect(logs.length).toBeGreaterThan(0);
    const [audit] = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, contractId), eq(auditLogs.action, "contract.end")));
    expect(audit.data).toMatchObject({ refund: 3_700_000, totalDeduction: 500_000 });
    // Không trả phòng 2 lần
    await expect(checkoutContract(manager, { contractId, moveOutDate: "2026-12-15", roomAfter: "vacant", deductions: [] }))
      .rejects.toBeInstanceOf(BusinessError);
  });

  it("lập lại HĐ cùng phòng, cùng ngày bắt đầu → mã có hậu tố -2", async () => {
    const res = await createContract(manager, contractInput({
      roomId, rentAmount: "4tr2", depositAmount: "4tr2",
      newTenant: { fullName: "Khách Mới Sau", phone: newPhone(), idNumber: newId() },
    }), { today: TODAY });
    expect(res.code).toMatch(/-261128-2$/);
  });

  it("khấu trừ vượt cọc → mất cọc, khách còn nợ, phòng chuyển bảo trì", async () => {
    const [c] = await db.select().from(contracts).where(and(eq(contracts.roomId, roomId), eq(contracts.status, "active")));
    const res = await checkoutContract(manager, {
      contractId: c.id, moveOutDate: TODAY, roomAfter: "maintenance",
      deductions: [{ amount: 5_000_000, note: "Hư hỏng nặng" }],
    });
    expect(res).toMatchObject({ refund: 0, owed: 800_000, depositStatus: "forfeited" });
    const [r] = await db.select().from(rooms).where(eq(rooms.id, roomId));
    expect(r.status).toBe("maintenance");
  });
});

describe("phạm vi & che dữ liệu khi đọc", () => {
  it("CĐT không có tenant.view_sensitive → SĐT/CCCD/địa chỉ đã che", async () => {
    const [t] = await db.select().from(tenants).where(eq(tenants.buildingId, bld.GV01)).limit(1);
    const forInvestor = await getTenantDetail(investorAP, t.id);
    expect(forInvestor).not.toBeNull();
    expect(forInvestor!.tenant.masked).toBe(true);
    expect(forInvestor!.tenant.phone).toContain("•••");
    expect(forInvestor!.tenant.phone).not.toBe(t.phone);
    expect(forInvestor!.tenant.idNumber).toContain("•••");
    expect(forInvestor!.tenant.permanentAddress).toMatch(/^•••/);

    const forManager = await getTenantDetail(manager, t.id);
    expect(forManager!.tenant.phone).toBe(t.phone);
    expect(forManager!.tenant.masked).toBe(false);

    const list = await listTenants(investorAP, {});
    expect(list.rows.length).toBeGreaterThan(0);
    expect(list.rows.every((r) => !r.phone || r.phone.includes("•••"))).toBe(true);
    // CĐT không tìm được khách theo SĐT (tránh dò dữ liệu nhạy cảm)
    expect((await listTenants(investorAP, { q: t.phone! })).total).toBe(0);
    expect((await listTenants(manager, { q: t.phone! })).rows.map((r) => r.id)).toContain(t.id);
  });

  it("tìm theo tên không dấu", async () => {
    const [t] = await db.select().from(tenants).where(eq(tenants.buildingId, bld.GV01)).limit(1);
    const folded = t.fullName.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[đĐ]/g, "d").toLowerCase();
    const res = await listTenants(manager, { q: folded });
    expect(res.rows.map((r) => r.id)).toContain(t.id);
  });

  it("HĐ chi tiết ở tòa ngoài phạm vi → null (trang sẽ notFound)", async () => {
    const [c] = await db.select().from(contracts).where(eq(contracts.buildingId, bld.GV01)).limit(1);
    expect(await getContractDetail(investorBM, c.id)).toBeNull();
    expect(await getContractDetail(managerBM, c.id)).toBeNull();
    expect(await getContractDetail(investorAP, c.id)).not.toBeNull();
    expect(await getContractDetail(manager, "khong-phai-uuid")).toBeNull();
    const detail = await getContractDetail(investorAP, c.id);
    expect(detail!.members.every((m) => !m.phone || m.phone.includes("•••"))).toBe(true);
  });

  it("danh sách HĐ / khách chỉ trong phạm vi", async () => {
    const bm = await listContracts(managerBM, { status: "all" }, TODAY);
    expect(bm.rows.every((r) => r.buildingId === bld.TD01)).toBe(true);
    const ten = await listTenants(managerBM, {});
    expect(ten.rows.every((r) => r.buildingId === bld.TD01)).toBe(true);
    expect(await getNewContractContext(managerBM, (await freeRooms("GV01"))[0].id)).toBeNull();
    expect(await getRoomContracts(investorBM, (await freeRooms("GV01"))[0].id)).toBeNull();
  });

  it("lọc HĐ đã báo trả / sắp hết hạn", async () => {
    const notice = await listContracts(manager, { flag: "notice" }, TODAY);
    expect(notice.rows.length).toBeGreaterThan(0);
    expect(notice.rows.every((r) => r.noticeDate)).toBe(true);
    const exp = await listContracts(manager, { flag: "exp60" }, TODAY);
    expect(exp.rows.every((r) => r.endDate! <= "2027-01-27")).toBe(true);
  });

  it("lọc khách đang thuê / chưa có HĐ", async () => {
    const renting = await listTenants(manager, { status: "renting" });
    expect(renting.rows.every((r) => r.status === "renting" && r.current.length > 0)).toBe(true);
    const id = await createTenant(manager, tenantSchema.parse({ buildingId: bld.GV01, fullName: "Khách Tiềm Năng", phone: newPhone(), source: "zalo" }));
    const none = await listTenants(manager, { status: "none" });
    expect(none.rows.map((r) => r.id)).toContain(id);
  });
});

describe("hồ sơ khách", () => {
  it("chặn trùng SĐT/CCCD trong cùng CĐT, cho phép ở CĐT khác", async () => {
    const [existing] = await db.select().from(tenants).where(eq(tenants.buildingId, bld.GV01)).limit(1);
    // BT01 cùng CĐT An Phát → chặn
    const err = await createTenant(manager, tenantSchema.parse({ buildingId: bld.BT01, fullName: "Trùng CCCD", idNumber: existing.idNumber }))
      .catch((e) => e);
    expect(err).toBeInstanceOf(FieldBusinessError);
    expect(err.message).toContain(existing.fullName);
    expect(err.fieldErrors).toHaveProperty("idNumber");
    // TD01 thuộc CĐT Bình Minh → cho phép
    const id = await createTenant(admin, tenantSchema.parse({ buildingId: bld.TD01, fullName: "Cùng Số Khác CĐT", phone: existing.phone }));
    expect(id).toBeTruthy();
  });

  it("sửa khách ngoài phạm vi → NotFoundError; không có quyền → ForbiddenError", async () => {
    const [t] = await db.select().from(tenants).where(eq(tenants.buildingId, bld.GV01)).limit(1);
    const input = tenantSchema.parse({ buildingId: bld.GV01, fullName: t.fullName });
    await expect(updateTenant(managerBM, t.id, input)).rejects.toBeInstanceOf(NotFoundError);
    await expect(updateTenant(investorAP, t.id, input)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it("sửa hồ sơ: xóa được trường cũ, ghi audit", async () => {
    const id = await createTenant(manager, tenantSchema.parse({ buildingId: bld.GV01, fullName: "Khách Sửa", phone: newPhone(), occupation: "Kế toán" }));
    await updateTenant(manager, id, tenantSchema.parse({ buildingId: bld.GV01, fullName: "Khách Đã Sửa", tempResidenceStatus: "da_dang_ky" }));
    const [t] = await db.select().from(tenants).where(eq(tenants.id, id));
    expect(t).toMatchObject({ fullName: "Khách Đã Sửa", occupation: null, phone: null, tempResidenceStatus: "da_dang_ky" });
    const audits = await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, id), eq(auditLogs.action, "tenant.update")));
    expect(audits).toHaveLength(1);
  });
});
