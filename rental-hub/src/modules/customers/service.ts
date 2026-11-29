import "server-only";
import { and, eq, gt, inArray, isNull, like, ne, or } from "drizzle-orm";
import { getDb, type DB } from "@/db";
import { buildings, rooms } from "@/db/schema/core";
import { contractMembers, contractServices, contracts, tenants } from "@/db/schema/customers";
import { invoices, services } from "@/db/schema/billing";
import { assertCan, can, type SessionUser } from "@/core/auth/session";
import { assertBuildingAccess, assertRoomAccess, scopeFilter } from "@/core/scope";
import { BusinessError, NotFoundError } from "@/core/errors";
import { logActivity } from "@/core/activity";
import { writeAudit } from "@/core/audit";
import { setRoomStatus } from "@/core/room-status";
import { addMonths, formatDate, formatVND, todayISO } from "@/core/format";
import { TEMP_RESIDENCE } from "@/core/labels";
import {
  computeSettlement, contractCodeBase, isUuid, monthsBetween, nextContractCode, roomStatusForNewContract,
  serviceQuantity, settlementNoteText, uniqueViolation,
} from "./logic";
import type {
  AddMemberInput, CheckoutInput, CreateContractInput, ExtendInput, NoticeInput, PersonInput, TenantInput,
  UpdateServicesInput,
} from "./schemas";

type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
type Conn = DB | Tx;
type Ctx = { today?: string };

/** Lỗi nghiệp vụ gắn với ô nhập cụ thể (action trả về fieldErrors). */
export class FieldBusinessError extends BusinessError {
  constructor(message: string, public fieldErrors: Record<string, string>) {
    super(message);
    this.name = "FieldBusinessError";
  }
}

const ONE_ACTIVE_UQ = "contracts_one_active_per_room_uq";
const CODE_UQ = "contracts_code_uq";

/* ============================== Kiểm tra trùng khách ============================== */

/** Chặn trùng SĐT hoặc CCCD trong cùng CĐT (mọi tòa của CĐT sở hữu tòa `buildingId`). */
async function assertNoDuplicateTenant(
  db: Conn,
  buildingId: string,
  person: { phone?: string | null; idNumber?: string | null },
  opts: { excludeId?: string; fieldPrefix?: string } = {},
) {
  if (!person.phone && !person.idNumber) return;
  const [b] = await db.select({ investorId: buildings.investorId }).from(buildings).where(eq(buildings.id, buildingId)).limit(1);
  if (!b) throw new NotFoundError("Không tìm thấy tòa nhà.");
  const rows = await db
    .select({ id: tenants.id, fullName: tenants.fullName, phone: tenants.phone, idNumber: tenants.idNumber, buildingCode: buildings.code })
    .from(tenants)
    .innerJoin(buildings, eq(buildings.id, tenants.buildingId))
    .where(and(
      eq(buildings.investorId, b.investorId),
      isNull(tenants.archivedAt),
      opts.excludeId ? ne(tenants.id, opts.excludeId) : undefined,
      or(
        person.phone ? eq(tenants.phone, person.phone) : undefined,
        person.idNumber ? eq(tenants.idNumber, person.idNumber) : undefined,
      ),
    ))
    .limit(1);
  const dup = rows[0];
  if (!dup) return;
  const p = opts.fieldPrefix ?? "";
  if (person.phone && dup.phone === person.phone) {
    const msg = `SĐT ${person.phone} đã thuộc khách "${dup.fullName}" (tòa ${dup.buildingCode}).`;
    throw new FieldBusinessError(msg, { [`${p}phone`]: msg });
  }
  const msg = `Số CCCD/hộ chiếu đã thuộc khách "${dup.fullName}" (tòa ${dup.buildingCode}).`;
  throw new FieldBusinessError(msg, { [`${p}idNumber`]: msg });
}

/** Undefined → null để lệnh UPDATE xóa được giá trị cũ. */
function tenantColumns(input: TenantInput) {
  return {
    buildingId: input.buildingId,
    fullName: input.fullName,
    phone: input.phone ?? null,
    email: input.email ?? null,
    idNumber: input.idNumber ?? null,
    idIssuedDate: input.idIssuedDate ?? null,
    dateOfBirth: input.dateOfBirth ?? null,
    gender: input.gender ?? null,
    nationality: input.nationality || "Việt Nam",
    permanentAddress: input.permanentAddress ?? null,
    occupation: input.occupation ?? null,
    workplace: input.workplace ?? null,
    segment: input.segment ?? null,
    vehiclePlates: input.vehiclePlates ?? null,
    emergencyContact: input.emergencyContact ?? null,
    tempResidenceStatus: input.tempResidenceStatus,
    source: input.source ?? null,
    note: input.note ?? null,
  };
}

/** Lấy khách theo id trong phạm vi user; ngoài phạm vi = không tồn tại. */
async function loadTenantInScope(db: Conn, user: SessionUser, id: string) {
  if (!isUuid(id)) throw new NotFoundError("Không tìm thấy khách thuê.");
  const [t] = await db.select().from(tenants)
    .where(and(eq(tenants.id, id), await scopeFilter(user, tenants.buildingId))).limit(1);
  if (!t) throw new NotFoundError("Không tìm thấy khách thuê.");
  return t;
}

/* ============================== Khách thuê ============================== */

export async function createTenant(user: SessionUser, input: TenantInput): Promise<string> {
  assertCan(user, "tenant.manage");
  await assertBuildingAccess(user, input.buildingId);
  const db = await getDb();
  await assertNoDuplicateTenant(db, input.buildingId, input);
  const [row] = await db.insert(tenants).values({ ...tenantColumns(input), createdBy: user.id }).returning({ id: tenants.id });
  return row.id;
}

export async function updateTenant(user: SessionUser, id: string, input: TenantInput): Promise<void> {
  assertCan(user, "tenant.manage");
  const db = await getDb();
  const existing = await loadTenantInScope(db, user, id);
  await assertBuildingAccess(user, input.buildingId);
  const values = tenantColumns(input);
  // Không được xem dữ liệu nhạy cảm → không được ghi đè (form gửi giá trị đã che)
  if (!can(user, "tenant.view_sensitive")) {
    values.phone = existing.phone;
    values.idNumber = existing.idNumber;
    values.permanentAddress = existing.permanentAddress;
    values.emergencyContact = existing.emergencyContact;
  }
  await assertNoDuplicateTenant(db, values.buildingId, values, { excludeId: id });
  const changed = (Object.keys(values) as (keyof typeof values)[]).filter((k) => (existing[k] ?? null) !== (values[k] ?? null));
  if (!changed.length) return;
  await db.update(tenants).set(values).where(eq(tenants.id, id));
  await writeAudit({
    userId: user.id, action: "tenant.update", entityType: "tenant", entityId: id, buildingId: values.buildingId,
    data: { changedFields: changed },
  });
}

export async function setTempResidence(user: SessionUser, input: { tenantId: string; status: string }): Promise<void> {
  assertCan(user, "tenant.manage");
  if (!TEMP_RESIDENCE[input.status]) throw new BusinessError("Trạng thái tạm trú không hợp lệ.");
  const db = await getDb();
  const t = await loadTenantInScope(db, user, input.tenantId);
  if (t.tempResidenceStatus === input.status) return;
  await db.update(tenants).set({ tempResidenceStatus: input.status }).where(eq(tenants.id, t.id));
}

/* ============================== Lập hợp đồng ============================== */

export async function createContract(user: SessionUser, input: CreateContractInput, ctx: Ctx = {}): Promise<{ id: string; code: string }> {
  assertCan(user, "contract.manage");
  const room = await assertRoomAccess(user, input.roomId);
  if (room.archivedAt) throw new BusinessError("Phòng đã ngưng sử dụng.");
  const today = ctx.today ?? todayISO();
  const db = await getDb();
  const [building] = await db.select().from(buildings).where(eq(buildings.id, room.buildingId)).limit(1);
  if (!building) throw new NotFoundError("Không tìm thấy tòa nhà.");

  // --- Phòng phải chưa có HĐ hiệu lực
  const assertRoomFree = async (conn: Conn) => {
    const [act] = await conn.select({ code: contracts.code }).from(contracts)
      .where(and(eq(contracts.roomId, room.id), eq(contracts.status, "active"))).limit(1);
    if (act) throw new BusinessError(`Phòng ${room.code} đang có hợp đồng hiệu lực (${act.code}). Hãy trả phòng hợp đồng cũ trước.`);
  };
  await assertRoomFree(db);

  // --- Khách đứng tên & người ở cùng (khách có sẵn phải thuộc đúng tòa)
  const existingIds = [...(input.tenantMode === "existing" && input.tenantId ? [input.tenantId] : []), ...input.occupantIds];
  if (new Set(existingIds).size !== existingIds.length) throw new BusinessError("Một khách bị chọn trùng nhiều lần.");
  const existingTenants = existingIds.length
    ? await db.select({ id: tenants.id, fullName: tenants.fullName }).from(tenants)
      .where(and(inArray(tenants.id, existingIds), eq(tenants.buildingId, room.buildingId), isNull(tenants.archivedAt)))
    : [];
  if (existingTenants.length !== existingIds.length) throw new BusinessError("Khách được chọn không thuộc tòa này.");

  const newPeople: { person: PersonInput; prefix: string; role: "primary" | "occupant" }[] = [];
  if (input.tenantMode === "new") {
    if (!input.newTenant) throw new FieldBusinessError("Nhập thông tin khách đứng tên.", { "newTenant.fullName": "Nhập họ tên" });
    newPeople.push({ person: input.newTenant, prefix: "newTenant.", role: "primary" });
  }
  input.newOccupants.forEach((p, i) => newPeople.push({ person: p, prefix: `newOccupants.${i}.`, role: "occupant" }));
  // Trùng giữa các người mới với nhau
  for (let i = 0; i < newPeople.length; i++) {
    for (let j = 0; j < i; j++) {
      const a = newPeople[i].person, b = newPeople[j].person;
      if (a.phone && a.phone === b.phone) throw new FieldBusinessError("Hai người có cùng SĐT.", { [`${newPeople[i].prefix}phone`]: "Trùng SĐT với người khác trong danh sách" });
      if (a.idNumber && a.idNumber === b.idNumber) throw new FieldBusinessError("Hai người có cùng số CCCD.", { [`${newPeople[i].prefix}idNumber`]: "Trùng CCCD với người khác trong danh sách" });
    }
  }
  for (const np of newPeople) await assertNoDuplicateTenant(db, room.buildingId, np.person, { fieldPrefix: np.prefix });

  // --- Số người ở
  const memberCount = existingIds.length + newPeople.length;
  if (input.occupants < memberCount) {
    throw new FieldBusinessError(`Số người ở phải ≥ ${memberCount} (số người trong danh sách).`, { occupants: `Tối thiểu ${memberCount}` });
  }
  if (input.occupants > room.maxOccupants && !input.confirmOverCapacity) {
    throw new FieldBusinessError(
      `Phòng ${room.code} tối đa ${room.maxOccupants} người. Tick "Xác nhận vượt số người" nếu vẫn muốn lập hợp đồng.`,
      { occupants: `Vượt tối đa ${room.maxOccupants} người` },
    );
  }

  // --- Dịch vụ (chỉ dịch vụ đang áp dụng của tòa)
  const buildingSvcs = await db.select().from(services)
    .where(and(eq(services.buildingId, room.buildingId), eq(services.active, true)));
  const seen = new Set<string>();
  const svcRows = input.services.map((line) => {
    const svc = buildingSvcs.find((s) => s.id === line.serviceId);
    if (!svc) throw new BusinessError("Dịch vụ không thuộc bảng giá đang áp dụng của tòa.");
    if (seen.has(svc.id)) throw new BusinessError(`Dịch vụ "${svc.name}" bị chọn trùng.`);
    seen.add(svc.id);
    return {
      serviceId: svc.id,
      quantity: serviceQuantity(svc.kind, input.occupants, line.quantity),
      unitPrice: line.unitPrice ?? null,
    };
  });

  const endDate = addMonths(input.startDate, input.termMonths);
  const roomStatus = roomStatusForNewContract(input.startDate, today);
  const base = contractCodeBase(building.code, room.code, input.startDate);

  for (let attempt = 0; ; attempt++) {
    try {
      return await db.transaction(async (tx) => {
        await assertRoomFree(tx);
        // Khách mới
        const created: { id: string; fullName: string; role: "primary" | "occupant" }[] = [];
        for (const np of newPeople) {
          const [t] = await tx.insert(tenants).values({
            buildingId: room.buildingId, fullName: np.person.fullName, phone: np.person.phone ?? null,
            idNumber: np.person.idNumber ?? null, createdBy: user.id,
          }).returning({ id: tenants.id, fullName: tenants.fullName });
          created.push({ ...t, role: np.role });
        }
        const primary = input.tenantMode === "existing"
          ? existingTenants.find((t) => t.id === input.tenantId)!
          : created.find((c) => c.role === "primary")!;
        // Mã HĐ (trùng → -2, -3...)
        const used = await tx.select({ code: contracts.code }).from(contracts).where(like(contracts.code, `${base}%`));
        const code = nextContractCode(base, used.map((u) => u.code));
        const [contract] = await tx.insert(contracts).values({
          code, buildingId: room.buildingId, roomId: room.id, primaryTenantId: primary.id,
          startDate: input.startDate, endDate, termMonths: input.termMonths,
          rentAmount: input.rentAmount, depositAmount: input.depositAmount, depositStatus: "held",
          occupants: input.occupants, status: "active", note: input.note ?? null, createdBy: user.id,
        }).returning({ id: contracts.id, code: contracts.code });

        const memberIds = [primary.id, ...input.occupantIds, ...created.filter((c) => c.role === "occupant").map((c) => c.id)];
        await tx.insert(contractMembers).values(memberIds.map((tenantId) => ({
          contractId: contract.id, tenantId, role: tenantId === primary.id ? "primary" : "occupant",
        })));
        if (svcRows.length) {
          await tx.insert(contractServices).values(svcRows.map((s) => ({ ...s, contractId: contract.id })));
        }
        await setRoomStatus({
          roomId: room.id, status: roomStatus, userId: user.id,
          reason: `Lập hợp đồng ${contract.code}`,
        }, tx);
        const extra = input.occupants > 1 ? ` (+${input.occupants - 1} người)` : "";
        await logActivity(roomStatus === "occupied"
          ? {
            buildingId: room.buildingId, roomId: room.id, category: "move_in",
            title: `Nhận phòng: ${primary.fullName}${extra}`,
            content: `Hợp đồng ${contract.code} · tiền phòng ${formatVND(input.rentAmount)} · cọc ${formatVND(input.depositAmount)}`,
            userId: user.id, refType: "contract", refId: contract.id,
          }
          : {
            buildingId: room.buildingId, roomId: room.id, category: "note",
            title: `Đặt cọc giữ phòng: ${primary.fullName}${extra}`,
            content: `Hợp đồng ${contract.code} · dự kiến vào ở ${formatDate(input.startDate)} · tiền phòng ${formatVND(input.rentAmount)} · cọc ${formatVND(input.depositAmount)}`,
            userId: user.id, refType: "contract", refId: contract.id,
          }, tx);
        await writeAudit({
          userId: user.id, action: "contract.create", entityType: "contract", entityId: contract.id, buildingId: room.buildingId,
          data: {
            code: contract.code, roomId: room.id, roomCode: room.code, primaryTenantId: primary.id,
            startDate: input.startDate, endDate, termMonths: input.termMonths,
            rentAmount: input.rentAmount, depositAmount: input.depositAmount, occupants: input.occupants,
            members: memberIds, services: svcRows, roomStatus,
          },
        }, tx);
        return contract;
      });
    } catch (e) {
      const c = uniqueViolation(e);
      if (c === ONE_ACTIVE_UQ) throw new BusinessError(`Phòng ${room.code} vừa được lập hợp đồng khác. Mỗi phòng chỉ có 1 hợp đồng hiệu lực.`);
      if (c === CODE_UQ && attempt < 3) continue;
      throw e;
    }
  }
}

/* ============================== Thao tác trên hợp đồng ============================== */

async function loadContractForWrite(conn: Conn, user: SessionUser, contractId: string, opts: { active?: boolean } = { active: true }) {
  assertCan(user, "contract.manage");
  if (!isUuid(contractId)) throw new NotFoundError("Không tìm thấy hợp đồng.");
  const [c] = await conn.select().from(contracts).where(eq(contracts.id, contractId)).limit(1);
  if (!c) throw new NotFoundError("Không tìm thấy hợp đồng.");
  await assertBuildingAccess(user, c.buildingId);
  if (opts.active && c.status !== "active") throw new BusinessError("Hợp đồng đã kết thúc, không thể thao tác.");
  return c;
}

async function roomOf(conn: Conn, roomId: string) {
  const [r] = await conn.select().from(rooms).where(eq(rooms.id, roomId)).limit(1);
  if (!r) throw new NotFoundError("Không tìm thấy phòng.");
  return r;
}

/** Đồng bộ số lượng dịch vụ tính theo người (đang bật) với số người ở. */
async function syncPerPersonServices(conn: Conn, contractId: string, buildingId: string, occupants: number) {
  const perPerson = await conn.select({ id: services.id }).from(services)
    .where(and(eq(services.buildingId, buildingId), eq(services.kind, "per_person")));
  if (!perPerson.length) return;
  await conn.update(contractServices).set({ quantity: occupants }).where(and(
    eq(contractServices.contractId, contractId),
    inArray(contractServices.serviceId, perPerson.map((p) => p.id)),
    gt(contractServices.quantity, 0),
  ));
}

/** Khách báo trả phòng → phòng "Sắp trống" + ngày trống dự kiến. */
export async function giveNotice(user: SessionUser, input: NoticeInput): Promise<void> {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, input.contractId);
  if (input.moveOutDate < input.noticeDate) throw new FieldBusinessError("Ngày dự kiến trả phải sau ngày báo.", { moveOutDate: "Phải ≥ ngày báo trả" });
  if (input.moveOutDate < c.startDate) throw new FieldBusinessError("Ngày dự kiến trả phải sau ngày bắt đầu HĐ.", { moveOutDate: "Phải ≥ ngày bắt đầu" });
  const room = await roomOf(db, c.roomId);
  await db.transaction(async (tx) => {
    await tx.update(contracts).set({ noticeDate: input.noticeDate, updatedAt: new Date() }).where(eq(contracts.id, c.id));
    await setRoomStatus({
      roomId: c.roomId, status: "notice", availableFrom: input.moveOutDate, userId: user.id,
      reason: `Khách báo trả phòng (HĐ ${c.code}), dự kiến trả ${formatDate(input.moveOutDate)}`,
    }, tx);
    await logActivity({
      buildingId: c.buildingId, roomId: c.roomId, category: "note",
      title: `Khách báo trả phòng ${room.code}`,
      content: `Hợp đồng ${c.code} · báo ngày ${formatDate(input.noticeDate)} · dự kiến trả ${formatDate(input.moveOutDate)}`,
      userId: user.id, refType: "contract", refId: c.id,
    }, tx);
    await writeAudit({
      userId: user.id, action: "contract.notice", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: { noticeDate: input.noticeDate, expectedMoveOut: input.moveOutDate, previousNoticeDate: c.noticeDate },
    }, tx);
  });
}

export async function cancelNotice(user: SessionUser, contractId: string, ctx: Ctx = {}): Promise<void> {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, contractId);
  if (!c.noticeDate) throw new BusinessError("Hợp đồng chưa có báo trả phòng.");
  const today = ctx.today ?? todayISO();
  await db.transaction(async (tx) => {
    await tx.update(contracts).set({ noticeDate: null, updatedAt: new Date() }).where(eq(contracts.id, c.id));
    await setRoomStatus({
      roomId: c.roomId, status: roomStatusForNewContract(c.startDate, today), userId: user.id,
      reason: `Hủy báo trả phòng (HĐ ${c.code})`,
    }, tx);
    await writeAudit({
      userId: user.id, action: "contract.notice_cancel", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: { previousNoticeDate: c.noticeDate },
    }, tx);
  });
}

export async function extendContract(user: SessionUser, input: ExtendInput): Promise<void> {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, input.contractId);
  const floor = c.endDate ?? c.startDate;
  if (input.newEndDate <= floor) {
    throw new FieldBusinessError(`Ngày kết thúc mới phải sau ${formatDate(floor)}.`, { newEndDate: `Phải sau ${formatDate(floor)}` });
  }
  const newRent = input.newRent ?? c.rentAmount;
  await db.transaction(async (tx) => {
    await tx.update(contracts).set({
      endDate: input.newEndDate,
      termMonths: monthsBetween(c.startDate, input.newEndDate),
      rentAmount: newRent,
      updatedAt: new Date(),
    }).where(eq(contracts.id, c.id));
    await logActivity({
      buildingId: c.buildingId, roomId: c.roomId, category: "note",
      title: `Gia hạn hợp đồng ${c.code} đến ${formatDate(input.newEndDate)}`,
      content: newRent !== c.rentAmount ? `Tiền phòng mới: ${formatVND(newRent)} (cũ ${formatVND(c.rentAmount)})` : null,
      userId: user.id, refType: "contract", refId: c.id,
    }, tx);
    await writeAudit({
      userId: user.id, action: "contract.extend", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: { oldEndDate: c.endDate, newEndDate: input.newEndDate, oldRent: c.rentAmount, newRent },
    }, tx);
  });
}

/** Bật/tắt dịch vụ, sửa số lượng (vd số xe) và giá riêng. Tắt = quantity 0 (không xóa dòng). */
export async function updateContractServices(user: SessionUser, input: UpdateServicesInput): Promise<void> {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, input.contractId);
  const buildingSvcs = await db.select().from(services).where(eq(services.buildingId, c.buildingId));
  const current = await db.select().from(contractServices).where(eq(contractServices.contractId, c.id));
  const seen = new Set<string>();
  const changes: { serviceId: string; quantity: number; unitPrice: number | null }[] = [];
  for (const line of input.services) {
    const svc = buildingSvcs.find((s) => s.id === line.serviceId);
    if (!svc) throw new BusinessError("Dịch vụ không thuộc tòa của hợp đồng.");
    if (seen.has(svc.id)) throw new BusinessError(`Dịch vụ "${svc.name}" bị lặp.`);
    seen.add(svc.id);
    const cur = current.find((x) => x.serviceId === svc.id);
    if (line.enabled && !svc.active && !cur) throw new BusinessError(`Dịch vụ "${svc.name}" đã ngưng áp dụng ở tòa.`);
    const quantity = line.enabled ? serviceQuantity(svc.kind, c.occupants, line.quantity) : 0;
    const unitPrice = line.unitPrice ?? null;
    if (!cur && quantity === 0) continue;
    if (cur && cur.quantity === quantity && (cur.unitPrice ?? null) === unitPrice) continue;
    changes.push({ serviceId: svc.id, quantity, unitPrice });
  }
  if (!changes.length) return;
  await db.transaction(async (tx) => {
    for (const ch of changes) {
      await tx.insert(contractServices).values({ contractId: c.id, ...ch })
        .onConflictDoUpdate({ target: [contractServices.contractId, contractServices.serviceId], set: { quantity: ch.quantity, unitPrice: ch.unitPrice } });
    }
    await writeAudit({
      userId: user.id, action: "contract.services_update", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: {
        before: current.map((x) => ({ serviceId: x.serviceId, quantity: x.quantity, unitPrice: x.unitPrice })),
        changes,
      },
    }, tx);
  });
}

export async function addContractMember(user: SessionUser, input: AddMemberInput): Promise<void> {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, input.contractId);
  const members = await db.select().from(contractMembers).where(eq(contractMembers.contractId, c.id));
  let existing: { id: string; fullName: string } | undefined;
  if (input.mode === "existing") {
    if (!input.tenantId) throw new FieldBusinessError("Chọn khách.", { tenantId: "Chọn khách" });
    [existing] = await db.select({ id: tenants.id, fullName: tenants.fullName }).from(tenants)
      .where(and(eq(tenants.id, input.tenantId), eq(tenants.buildingId, c.buildingId), isNull(tenants.archivedAt))).limit(1);
    if (!existing) throw new BusinessError("Khách không thuộc tòa của hợp đồng.");
    if (members.some((m) => m.tenantId === existing!.id)) throw new BusinessError(`${existing.fullName} đã có trong hợp đồng.`);
  } else {
    if (!input.person) throw new FieldBusinessError("Nhập họ tên.", { "person.fullName": "Nhập họ tên" });
    await assertNoDuplicateTenant(db, c.buildingId, input.person, { fieldPrefix: "person." });
  }
  const occupants = Math.max(c.occupants, members.length + 1);
  await db.transaction(async (tx) => {
    let person = existing;
    if (!person) {
      [person] = await tx.insert(tenants).values({
        buildingId: c.buildingId, fullName: input.person!.fullName, phone: input.person!.phone ?? null,
        idNumber: input.person!.idNumber ?? null, createdBy: user.id,
      }).returning({ id: tenants.id, fullName: tenants.fullName });
    }
    await tx.insert(contractMembers).values({ contractId: c.id, tenantId: person.id, role: "occupant" });
    if (occupants !== c.occupants) {
      await tx.update(contracts).set({ occupants, updatedAt: new Date() }).where(eq(contracts.id, c.id));
      await syncPerPersonServices(tx, c.id, c.buildingId, occupants);
    }
    await logActivity({
      buildingId: c.buildingId, roomId: c.roomId, category: "move_in",
      title: `Thêm người ở: ${person.fullName}`, content: `Hợp đồng ${c.code} · số người ở: ${occupants}`,
      userId: user.id, refType: "contract", refId: c.id,
    }, tx);
    await writeAudit({
      userId: user.id, action: "contract.member_add", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: { tenantId: person.id, fullName: person.fullName, occupantsBefore: c.occupants, occupantsAfter: occupants },
    }, tx);
  });
}

/**
 * Bớt người ở cùng (không áp dụng cho người đứng tên).
 * Ghi chú: contract_members chưa có cột leftAt nên dòng liên kết được gỡ; lịch sử giữ ở audit_logs + nhật ký.
 */
export async function removeContractMember(user: SessionUser, input: { contractId: string; tenantId: string }): Promise<void> {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, input.contractId);
  if (input.tenantId === c.primaryTenantId) throw new BusinessError("Không thể bớt người đứng tên hợp đồng.");
  const members = await db.select({ tenantId: contractMembers.tenantId, role: contractMembers.role, fullName: tenants.fullName })
    .from(contractMembers).innerJoin(tenants, eq(tenants.id, contractMembers.tenantId))
    .where(eq(contractMembers.contractId, c.id));
  const m = members.find((x) => x.tenantId === input.tenantId);
  if (!m) throw new NotFoundError("Người này không có trong hợp đồng.");
  if (m.role === "primary") throw new BusinessError("Không thể bớt người đứng tên hợp đồng.");
  const occupants = Math.max(1, members.length - 1, c.occupants - 1);
  await db.transaction(async (tx) => {
    await tx.delete(contractMembers).where(and(eq(contractMembers.contractId, c.id), eq(contractMembers.tenantId, m.tenantId)));
    if (occupants !== c.occupants) {
      await tx.update(contracts).set({ occupants, updatedAt: new Date() }).where(eq(contracts.id, c.id));
      await syncPerPersonServices(tx, c.id, c.buildingId, occupants);
    }
    await logActivity({
      buildingId: c.buildingId, roomId: c.roomId, category: "move_out",
      title: `Bớt người ở: ${m.fullName}`, content: `Hợp đồng ${c.code} · số người ở: ${occupants}`,
      userId: user.id, refType: "contract", refId: c.id,
    }, tx);
    await writeAudit({
      userId: user.id, action: "contract.member_remove", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: { tenantId: m.tenantId, fullName: m.fullName, occupantsBefore: c.occupants, occupantsAfter: occupants },
    }, tx);
  });
}

export async function setContractOccupants(user: SessionUser, input: { contractId: string; occupants: number }): Promise<void> {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, input.contractId);
  const members = await db.select({ id: contractMembers.id }).from(contractMembers).where(eq(contractMembers.contractId, c.id));
  if (input.occupants < members.length) {
    throw new FieldBusinessError(`Số người ở phải ≥ ${members.length} (số người trong danh sách).`, { occupants: `Tối thiểu ${members.length}` });
  }
  if (input.occupants === c.occupants) return;
  await db.transaction(async (tx) => {
    await tx.update(contracts).set({ occupants: input.occupants, updatedAt: new Date() }).where(eq(contracts.id, c.id));
    await syncPerPersonServices(tx, c.id, c.buildingId, input.occupants);
    await writeAudit({
      userId: user.id, action: "contract.occupants_update", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: { before: c.occupants, after: input.occupants },
    }, tx);
  });
}

/* ============================== Trả phòng & quyết toán ============================== */

export async function checkoutContract(user: SessionUser, input: CheckoutInput) {
  const db = await getDb();
  const c = await loadContractForWrite(db, user, input.contractId);
  if (input.moveOutDate < c.startDate) {
    throw new FieldBusinessError(`Ngày trả phòng phải từ ${formatDate(c.startDate)} trở đi.`, { moveOutDate: "Trước ngày bắt đầu HĐ" });
  }
  const room = await roomOf(db, c.roomId);
  const [primary] = await db.select({ fullName: tenants.fullName }).from(tenants).where(eq(tenants.id, c.primaryTenantId)).limit(1);
  const settlement = computeSettlement(c.depositAmount, input.deductions);
  const unpaid = await db.select({ total: invoices.total, paid: invoices.paidAmount }).from(invoices)
    .where(and(eq(invoices.contractId, c.id), inArray(invoices.status, ["issued", "partially_paid"])));
  const unpaidTotal = unpaid.reduce((s, i) => s + Math.max(0, i.total - i.paid), 0);
  const note = settlementNoteText(settlement, input.deductions, input.note, (n) => formatVND(n));
  await db.transaction(async (tx) => {
    const [fresh] = await tx.select({ status: contracts.status }).from(contracts).where(eq(contracts.id, c.id)).for("update");
    if (fresh?.status !== "active") throw new BusinessError("Hợp đồng đã được thanh lý trước đó.");
    await tx.update(contracts).set({
      status: "ended",
      moveOutDate: input.moveOutDate,
      depositRefundAmount: settlement.refund,
      depositDeduction: settlement.totalDeduction,
      depositStatus: settlement.depositStatus,
      settlementNote: note,
      updatedAt: new Date(),
    }).where(eq(contracts.id, c.id));
    await setRoomStatus({
      roomId: c.roomId, status: input.roomAfter, userId: user.id,
      reason: `Trả phòng (HĐ ${c.code})${input.roomAfter === "maintenance" ? " — cần dọn/sửa" : ""}`,
    }, tx);
    await logActivity({
      buildingId: c.buildingId, roomId: c.roomId, category: "move_out",
      title: `Trả phòng: ${primary?.fullName ?? ""} — phòng ${room.code}`,
      content: `Hợp đồng ${c.code} · ngày trả ${formatDate(input.moveOutDate)} · cọc ${formatVND(settlement.deposit)} · khấu trừ ${formatVND(settlement.totalDeduction)} · ${settlement.owed > 0 ? `khách còn nợ ${formatVND(settlement.owed)}` : `hoàn ${formatVND(settlement.refund)}`}`,
      userId: user.id, refType: "contract", refId: c.id,
    }, tx);
    await writeAudit({
      userId: user.id, action: "contract.end", entityType: "contract", entityId: c.id, buildingId: c.buildingId,
      data: {
        code: c.code, moveOutDate: input.moveOutDate, deposit: settlement.deposit, deductions: input.deductions,
        totalDeduction: settlement.totalDeduction, refund: settlement.refund, owed: settlement.owed,
        depositStatus: settlement.depositStatus, roomAfter: input.roomAfter, unpaidInvoicesTotal: unpaidTotal,
      },
    }, tx);
  });
  return { ...settlement, period: input.moveOutDate.slice(0, 7), buildingId: c.buildingId };
}
