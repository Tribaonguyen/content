import "server-only";
import {
  and, asc, desc, eq, exists, inArray, isNotNull, isNull, like, lte, ne, notExists, or, sql, type SQL,
} from "drizzle-orm";
import { getDb } from "@/db";
import { buildings, rooms } from "@/db/schema/core";
import { contractMembers, contractServices, contracts, tenants, type ContractStatus } from "@/db/schema/customers";
import { invoices, services } from "@/db/schema/billing";
import { can, type SessionUser } from "@/core/auth/session";
import { canAccessBuilding, scopeFilter } from "@/core/scope";
import { addDays, todayISO } from "@/core/format";
import {
  VI_FOLD_FROM, VI_FOLD_TO, daysLeft, effectiveUnitPrice, escapeLike, foldVi, isUuid, maskAddress, maskId,
  maskPhone, maskPhonesInText, normalizeIdNumber, normalizePhone, tenantRentalStatus, type TenantRentalStatus,
} from "./logic";

/* ============================== Che dữ liệu nhạy cảm ============================== */

type SensitiveFields = { phone?: string | null; idNumber?: string | null; permanentAddress?: string | null; emergencyContact?: string | null };

export function canViewSensitive(user: SessionUser) {
  return can(user, "tenant.view_sensitive");
}

/** Trả bản sao đã che SĐT/CCCD/địa chỉ thường trú/liên hệ khẩn nếu user không có quyền tenant.view_sensitive. */
export function presentTenant<T extends SensitiveFields>(user: SessionUser, t: T): T & { masked: boolean } {
  if (canViewSensitive(user)) return { ...t, masked: false };
  const out: T & { masked: boolean } = { ...t, masked: true };
  if ("phone" in t) out.phone = maskPhone(t.phone);
  if ("idNumber" in t) out.idNumber = maskId(t.idNumber);
  if ("permanentAddress" in t) out.permanentAddress = maskAddress(t.permanentAddress);
  if ("emergencyContact" in t) out.emergencyContact = maskPhonesInText(t.emergencyContact);
  return out;
}

/* ============================== Tiện ích ============================== */

const foldedName = sql`translate(lower(${tenants.fullName}), ${VI_FOLD_FROM}, ${VI_FOLD_TO})`;

/** Điều kiện tìm khách theo tên (không dấu); SĐT/CCCD chỉ khi user được xem dữ liệu nhạy cảm. */
function tenantSearch(q: string | undefined, sensitive: boolean): SQL | undefined {
  const s = q?.trim();
  if (!s) return undefined;
  const conds: SQL[] = [sql`${foldedName} like ${`%${escapeLike(foldVi(s))}%`}`];
  if (sensitive) {
    const phone = normalizePhone(s);
    if (phone.length >= 3) conds.push(like(tenants.phone, `%${phone}%`));
    const idn = normalizeIdNumber(s);
    if (idn.length >= 3 && /^[A-Z0-9]+$/.test(idn)) conds.push(like(tenants.idNumber, `%${idn}%`));
  }
  return or(...conds);
}

const activeOnly = eq(contracts.status, "active");

export async function listAccessibleBuildings(user: SessionUser) {
  const db = await getDb();
  return db
    .select({ id: buildings.id, code: buildings.code, name: buildings.name })
    .from(buildings)
    .where(and(isNull(buildings.archivedAt), await scopeFilter(user, buildings.id)))
    .orderBy(asc(buildings.code));
}

/* ============================== Khách thuê ============================== */

export const TENANT_PAGE_SIZE = 30;

export type TenantFilters = {
  q?: string;
  buildingId?: string;
  status?: TenantRentalStatus;
  segment?: string;
  temp?: string;
  page?: number;
};

export async function listTenants(user: SessionUser, f: TenantFilters) {
  const db = await getDb();
  const sensitive = canViewSensitive(user);
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const activeMembership = db.select({ one: sql`1` }).from(contractMembers)
    .innerJoin(contracts, eq(contracts.id, contractMembers.contractId))
    .where(and(eq(contractMembers.tenantId, tenants.id), activeOnly));
  const anyMembership = db.select({ one: sql`1` }).from(contractMembers)
    .where(eq(contractMembers.tenantId, tenants.id));
  const where = and(
    await scopeFilter(user, tenants.buildingId),
    isNull(tenants.archivedAt),
    isUuid(f.buildingId) ? eq(tenants.buildingId, f.buildingId) : undefined,
    f.segment ? eq(tenants.segment, f.segment) : undefined,
    f.temp ? eq(tenants.tempResidenceStatus, f.temp) : undefined,
    f.status === "renting" ? exists(activeMembership)
      : f.status === "left" ? and(exists(anyMembership), notExists(activeMembership))
        : f.status === "none" ? notExists(anyMembership) : undefined,
    tenantSearch(f.q, sensitive),
  );
  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(tenants).where(where);
  const rows = await db
    .select({
      id: tenants.id, fullName: tenants.fullName, phone: tenants.phone, idNumber: tenants.idNumber,
      gender: tenants.gender, segment: tenants.segment, tempResidenceStatus: tenants.tempResidenceStatus,
      occupation: tenants.occupation, buildingId: tenants.buildingId, buildingCode: buildings.code, buildingName: buildings.name,
      createdAt: tenants.createdAt,
    })
    .from(tenants)
    .innerJoin(buildings, eq(buildings.id, tenants.buildingId))
    .where(where)
    .orderBy(desc(tenants.createdAt), asc(tenants.fullName))
    .limit(TENANT_PAGE_SIZE)
    .offset((page - 1) * TENANT_PAGE_SIZE);

  const ids = rows.map((r) => r.id);
  const memberships = ids.length
    ? await db
      .select({
        tenantId: contractMembers.tenantId, contractId: contracts.id, status: contracts.status,
        roomId: rooms.id, roomCode: rooms.code, buildingCode: buildings.code, noticeDate: contracts.noticeDate,
      })
      .from(contractMembers)
      .innerJoin(contracts, eq(contracts.id, contractMembers.contractId))
      .innerJoin(rooms, eq(rooms.id, contracts.roomId))
      .innerJoin(buildings, eq(buildings.id, contracts.buildingId))
      .where(and(inArray(contractMembers.tenantId, ids), await scopeFilter(user, contracts.buildingId)))
    : [];

  return {
    total,
    page,
    pageSize: TENANT_PAGE_SIZE,
    rows: rows.map((r) => {
      const mine = memberships.filter((m) => m.tenantId === r.id);
      const current = mine.filter((m) => m.status === "active");
      return {
        ...presentTenant(user, r),
        status: tenantRentalStatus(current.length, mine.length),
        current: current.map((m) => ({ contractId: m.contractId, roomId: m.roomId, roomCode: m.roomCode, buildingCode: m.buildingCode, notice: !!m.noticeDate })),
      };
    }),
  };
}

/** Hồ sơ khách (đã che theo quyền) + lịch sử hợp đồng. null nếu không tồn tại / ngoài phạm vi. */
export async function getTenantDetail(user: SessionUser, id: string) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ tenant: tenants, buildingCode: buildings.code, buildingName: buildings.name })
    .from(tenants)
    .innerJoin(buildings, eq(buildings.id, tenants.buildingId))
    .where(and(eq(tenants.id, id), await scopeFilter(user, tenants.buildingId)))
    .limit(1);
  if (!row) return null;
  const history = await db
    .select({
      id: contracts.id, code: contracts.code, status: contracts.status, role: contractMembers.role,
      startDate: contracts.startDate, endDate: contracts.endDate, moveOutDate: contracts.moveOutDate,
      noticeDate: contracts.noticeDate, rentAmount: contracts.rentAmount, depositAmount: contracts.depositAmount,
      depositStatus: contracts.depositStatus, roomId: rooms.id, roomCode: rooms.code,
      buildingCode: buildings.code, buildingName: buildings.name, availableFrom: rooms.availableFrom,
    })
    .from(contractMembers)
    .innerJoin(contracts, eq(contracts.id, contractMembers.contractId))
    .innerJoin(rooms, eq(rooms.id, contracts.roomId))
    .innerJoin(buildings, eq(buildings.id, contracts.buildingId))
    .where(and(eq(contractMembers.tenantId, id), await scopeFilter(user, contracts.buildingId)))
    .orderBy(desc(contracts.startDate));
  const current = history.filter((h) => h.status === "active");
  return {
    tenant: presentTenant(user, row.tenant),
    building: { id: row.tenant.buildingId, code: row.buildingCode, name: row.buildingName },
    history,
    current,
    status: tenantRentalStatus(current.length, history.length),
  };
}

/* ============================== Hợp đồng ============================== */

export const CONTRACT_PAGE_SIZE = 30;
export type ContractFlag = "exp30" | "exp60" | "notice";
export type ContractFilters = {
  buildingId?: string;
  status?: ContractStatus | "all";
  flag?: ContractFlag;
  q?: string;
  page?: number;
};

export async function listContracts(user: SessionUser, f: ContractFilters, today = todayISO()) {
  const db = await getDb();
  const page = Math.max(1, Math.floor(f.page ?? 1));
  const status = f.flag ? "active" : f.status ?? "active";
  const q = f.q?.trim();
  const where = and(
    await scopeFilter(user, contracts.buildingId),
    isUuid(f.buildingId) ? eq(contracts.buildingId, f.buildingId) : undefined,
    status !== "all" ? eq(contracts.status, status) : undefined,
    f.flag === "exp30" ? and(isNotNull(contracts.endDate), lte(contracts.endDate, addDays(today, 30))) : undefined,
    f.flag === "exp60" ? and(isNotNull(contracts.endDate), lte(contracts.endDate, addDays(today, 60))) : undefined,
    f.flag === "notice" ? isNotNull(contracts.noticeDate) : undefined,
    q ? or(
      sql`lower(${contracts.code}) like ${`%${escapeLike(q.toLowerCase())}%`}`,
      sql`${foldedName} like ${`%${escapeLike(foldVi(q))}%`}`,
      eq(rooms.code, q),
    ) : undefined,
  );
  const base = () => db.select({
    id: contracts.id, code: contracts.code, status: contracts.status, startDate: contracts.startDate,
    endDate: contracts.endDate, rentAmount: contracts.rentAmount, depositAmount: contracts.depositAmount,
    depositStatus: contracts.depositStatus, noticeDate: contracts.noticeDate, moveOutDate: contracts.moveOutDate,
    occupants: contracts.occupants, roomId: rooms.id, roomCode: rooms.code, availableFrom: rooms.availableFrom,
    buildingId: buildings.id, buildingCode: buildings.code, buildingName: buildings.name,
    tenantId: tenants.id, tenantName: tenants.fullName, tenantPhone: tenants.phone,
  }).from(contracts)
    .innerJoin(rooms, eq(rooms.id, contracts.roomId))
    .innerJoin(buildings, eq(buildings.id, contracts.buildingId))
    .innerJoin(tenants, eq(tenants.id, contracts.primaryTenantId));

  const [{ total }] = await db.select({ total: sql<number>`count(*)::int` }).from(contracts)
    .innerJoin(rooms, eq(rooms.id, contracts.roomId))
    .innerJoin(tenants, eq(tenants.id, contracts.primaryTenantId))
    .where(where);
  const order = f.flag === "exp30" || f.flag === "exp60"
    ? [asc(contracts.endDate), asc(rooms.code)]
    : f.flag === "notice"
      ? [asc(rooms.availableFrom), asc(rooms.code)]
      : [asc(buildings.code), asc(rooms.floor), asc(rooms.code), desc(contracts.startDate)];
  const rows = await base().where(where).orderBy(...order).limit(CONTRACT_PAGE_SIZE).offset((page - 1) * CONTRACT_PAGE_SIZE);
  const sensitive = canViewSensitive(user);
  return {
    total, page, pageSize: CONTRACT_PAGE_SIZE, status,
    rows: rows.map((r) => ({
      ...r,
      tenantPhone: sensitive ? r.tenantPhone : maskPhone(r.tenantPhone),
      daysLeft: r.status === "active" ? daysLeft(r.endDate, today) : null,
    })),
  };
}

/** Chi tiết hợp đồng (kèm phòng, tòa, người ở đã che, dịch vụ, công nợ chưa thu). null nếu ngoài phạm vi. */
export async function getContractDetail(user: SessionUser, id: string, today = todayISO()) {
  if (!isUuid(id)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ contract: contracts, room: rooms, building: buildings })
    .from(contracts)
    .innerJoin(rooms, eq(rooms.id, contracts.roomId))
    .innerJoin(buildings, eq(buildings.id, contracts.buildingId))
    .where(and(eq(contracts.id, id), await scopeFilter(user, contracts.buildingId)))
    .limit(1);
  if (!row) return null;
  const { contract, room, building } = row;

  const members = await db
    .select({
      tenantId: tenants.id, role: contractMembers.role, fullName: tenants.fullName, phone: tenants.phone,
      idNumber: tenants.idNumber, gender: tenants.gender, tempResidenceStatus: tenants.tempResidenceStatus,
      dateOfBirth: tenants.dateOfBirth,
    })
    .from(contractMembers)
    .innerJoin(tenants, eq(tenants.id, contractMembers.tenantId))
    .where(eq(contractMembers.contractId, id))
    .orderBy(sql`case when ${contractMembers.role} = 'primary' then 0 else 1 end`, asc(contractMembers.createdAt));

  const svcRows = await db
    .select({ cs: contractServices, svc: services })
    .from(contractServices)
    .innerJoin(services, and(eq(services.id, contractServices.serviceId), eq(services.buildingId, contract.buildingId)))
    .where(eq(contractServices.contractId, id))
    .orderBy(asc(services.sortOrder));
  const contractSvcs = svcRows.map(({ cs, svc }) => ({
    serviceId: svc.id, code: svc.code, name: svc.name, kind: svc.kind, unit: svc.unit,
    buildingPrice: svc.unitPrice, overridePrice: cs.unitPrice, price: effectiveUnitPrice(cs.unitPrice, svc.unitPrice),
    quantity: cs.quantity, serviceActive: svc.active, enabled: cs.quantity > 0,
  }));

  const buildingServices = await db.select().from(services)
    .where(and(eq(services.buildingId, contract.buildingId), eq(services.active, true)))
    .orderBy(asc(services.sortOrder));

  const unpaid = await db
    .select({
      id: invoices.id, code: invoices.code, period: invoices.period, status: invoices.status,
      total: invoices.total, paidAmount: invoices.paidAmount, dueDate: invoices.dueDate,
    })
    .from(invoices)
    .where(and(
      eq(invoices.contractId, id),
      inArray(invoices.status, ["issued", "partially_paid"]),
      await scopeFilter(user, invoices.buildingId),
    ))
    .orderBy(asc(invoices.period));
  const unpaidRows = unpaid.map((i) => ({ ...i, outstanding: Math.max(0, i.total - i.paidAmount) }));

  const primary = members.find((m) => m.role === "primary") ?? null;
  return {
    contract,
    room,
    building: { id: building.id, code: building.code, name: building.name, prorateRent: building.prorateRent },
    members: members.map((m) => presentTenant(user, m)),
    primary: primary ? presentTenant(user, primary) : null,
    services: contractSvcs,
    buildingServices,
    unpaid: unpaidRows,
    unpaidTotal: unpaidRows.reduce((s, i) => s + i.outstanding, 0),
    daysLeft: contract.status === "active" ? daysLeft(contract.endDate, today) : null,
  };
}

/** Khách trong tòa (để chọn khi lập HĐ / thêm người ở). SĐT đã che theo quyền. */
export async function listBuildingTenantOptions(user: SessionUser, buildingId: string) {
  const db = await getDb();
  const rows = await db
    .select({ id: tenants.id, fullName: tenants.fullName, phone: tenants.phone, idNumber: tenants.idNumber })
    .from(tenants)
    .where(and(eq(tenants.buildingId, buildingId), isNull(tenants.archivedAt), await scopeFilter(user, tenants.buildingId)))
    .orderBy(asc(tenants.fullName))
    .limit(2000);
  const ids = rows.map((r) => r.id);
  const active = ids.length
    ? await db
      .select({ tenantId: contractMembers.tenantId, roomCode: rooms.code })
      .from(contractMembers)
      .innerJoin(contracts, and(eq(contracts.id, contractMembers.contractId), activeOnly))
      .innerJoin(rooms, eq(rooms.id, contracts.roomId))
      .where(inArray(contractMembers.tenantId, ids))
    : [];
  return rows.map((r) => {
    const t = presentTenant(user, r);
    const rentingRooms = active.filter((a) => a.tenantId === r.id).map((a) => a.roomCode);
    return { id: t.id, fullName: t.fullName, phone: t.phone, idNumber: t.idNumber, rentingRooms };
  });
}

/** Dữ liệu cho form lập hợp đồng. null nếu phòng không tồn tại / ngoài phạm vi. */
export async function getNewContractContext(user: SessionUser, roomId: string) {
  if (!isUuid(roomId)) return null;
  const db = await getDb();
  const [row] = await db
    .select({ room: rooms, building: buildings })
    .from(rooms)
    .innerJoin(buildings, eq(buildings.id, rooms.buildingId))
    .where(and(eq(rooms.id, roomId), isNull(rooms.archivedAt), await scopeFilter(user, rooms.buildingId)))
    .limit(1);
  if (!row) return null;
  const [activeContract] = await db
    .select({ id: contracts.id, code: contracts.code })
    .from(contracts)
    .where(and(eq(contracts.roomId, roomId), activeOnly))
    .limit(1);
  const svcs = await db.select().from(services)
    .where(and(eq(services.buildingId, row.room.buildingId), eq(services.active, true)))
    .orderBy(asc(services.sortOrder));
  return {
    room: row.room,
    building: { id: row.building.id, code: row.building.code, name: row.building.name },
    activeContract: activeContract ?? null,
    services: svcs,
    tenantOptions: activeContract ? [] : await listBuildingTenantOptions(user, row.room.buildingId),
  };
}

/** Phòng chưa có HĐ hiệu lực (để chọn khi vào /contracts/new không kèm roomId). */
export async function listRoomsWithoutContract(user: SessionUser, buildingId?: string) {
  const db = await getDb();
  const hasActive = db.select({ one: sql`1` }).from(contracts)
    .where(and(eq(contracts.roomId, rooms.id), activeOnly));
  return db
    .select({
      id: rooms.id, code: rooms.code, floor: rooms.floor, status: rooms.status, listPrice: rooms.listPrice,
      roomType: rooms.roomType, buildingId: buildings.id, buildingCode: buildings.code, buildingName: buildings.name,
    })
    .from(rooms)
    .innerJoin(buildings, eq(buildings.id, rooms.buildingId))
    .where(and(
      await scopeFilter(user, rooms.buildingId),
      isNull(rooms.archivedAt),
      isNull(buildings.archivedAt),
      isUuid(buildingId) ? eq(rooms.buildingId, buildingId) : undefined,
      notExists(hasActive),
    ))
    .orderBy(asc(buildings.code), asc(rooms.floor), asc(rooms.code))
    .limit(500);
}

/* ============================== Khối ghép vào trang phòng / tòa / tổng quan ============================== */

/** HĐ hiệu lực + 5 HĐ gần nhất của 1 phòng. null nếu phòng ngoài phạm vi. */
export async function getRoomContracts(user: SessionUser, roomId: string, today = todayISO()) {
  if (!isUuid(roomId)) return null;
  const db = await getDb();
  const [room] = await db.select().from(rooms)
    .where(and(eq(rooms.id, roomId), await scopeFilter(user, rooms.buildingId))).limit(1);
  if (!room) return null;
  const all = await db
    .select({
      id: contracts.id, code: contracts.code, status: contracts.status, startDate: contracts.startDate,
      endDate: contracts.endDate, moveOutDate: contracts.moveOutDate, noticeDate: contracts.noticeDate,
      rentAmount: contracts.rentAmount, depositAmount: contracts.depositAmount, depositStatus: contracts.depositStatus,
      occupants: contracts.occupants, tenantId: tenants.id, tenantName: tenants.fullName, tenantPhone: tenants.phone,
    })
    .from(contracts)
    .innerJoin(tenants, eq(tenants.id, contracts.primaryTenantId))
    .where(and(eq(contracts.roomId, roomId), await scopeFilter(user, contracts.buildingId)))
    .orderBy(desc(contracts.startDate), desc(contracts.createdAt))
    .limit(6);
  const sensitive = canViewSensitive(user);
  const mapped = all.map((c) => ({ ...c, tenantPhone: sensitive ? c.tenantPhone : maskPhone(c.tenantPhone) }));
  const active = mapped.find((c) => c.status === "active") ?? null;
  const members = active
    ? await db
      .select({ tenantId: tenants.id, fullName: tenants.fullName, role: contractMembers.role, tempResidenceStatus: tenants.tempResidenceStatus })
      .from(contractMembers)
      .innerJoin(tenants, eq(tenants.id, contractMembers.tenantId))
      .where(eq(contractMembers.contractId, active.id))
    : [];
  return {
    room,
    active: active ? { ...active, daysLeft: daysLeft(active.endDate, today), members } : null,
    history: mapped.filter((c) => c.id !== active?.id).slice(0, 5),
  };
}

/** HĐ cần chú ý: sắp hết hạn (≤ 30 ngày, kể cả quá hạn) hoặc khách đã báo trả. */
export async function listAttentionContracts(user: SessionUser, opts: { buildingId?: string; limit?: number }, today = todayISO()) {
  const db = await getDb();
  const until = addDays(today, 30);
  const rows = await db
    .select({
      id: contracts.id, code: contracts.code, endDate: contracts.endDate, noticeDate: contracts.noticeDate,
      rentAmount: contracts.rentAmount, roomId: rooms.id, roomCode: rooms.code, availableFrom: rooms.availableFrom,
      buildingId: buildings.id, buildingCode: buildings.code, tenantId: tenants.id, tenantName: tenants.fullName,
    })
    .from(contracts)
    .innerJoin(rooms, eq(rooms.id, contracts.roomId))
    .innerJoin(buildings, eq(buildings.id, contracts.buildingId))
    .innerJoin(tenants, eq(tenants.id, contracts.primaryTenantId))
    .where(and(
      await scopeFilter(user, contracts.buildingId),
      activeOnly,
      opts.buildingId ? eq(contracts.buildingId, opts.buildingId) : undefined,
      or(isNotNull(contracts.noticeDate), and(isNotNull(contracts.endDate), lte(contracts.endDate, until))),
    ))
    .orderBy(sql`coalesce(case when ${contracts.noticeDate} is not null then ${rooms.availableFrom} end, ${contracts.endDate}::text) asc nulls last`, asc(rooms.code))
    .limit(opts.limit ?? 50);
  return rows.map((r) => ({
    ...r,
    notice: !!r.noticeDate,
    expiring: !!r.endDate && r.endDate <= until,
    daysLeft: daysLeft(r.endDate, today),
  }));
}

export async function getBuildingAttention(user: SessionUser, buildingId: string, today = todayISO()) {
  if (!isUuid(buildingId) || !(await canAccessBuilding(user, buildingId))) return null;
  return listAttentionContracts(user, { buildingId, limit: 50 }, today);
}

export async function getDashboardAttention(user: SessionUser, today = todayISO()) {
  const db = await getDb();
  const scope = await scopeFilter(user, contracts.buildingId);
  const until = addDays(today, 30);
  const [counts] = await db
    .select({
      expiring: sql<number>`count(*) filter (where ${contracts.endDate} is not null and ${contracts.endDate} <= ${until})::int`,
      notice: sql<number>`count(*) filter (where ${contracts.noticeDate} is not null)::int`,
    })
    .from(contracts)
    .where(and(scope, activeOnly));
  const [temp] = await db
    .select({ n: sql<number>`count(distinct ${tenants.id})::int` })
    .from(contractMembers)
    .innerJoin(contracts, and(eq(contracts.id, contractMembers.contractId), activeOnly))
    .innerJoin(tenants, eq(tenants.id, contractMembers.tenantId))
    .where(and(scope, await scopeFilter(user, tenants.buildingId), eq(tenants.tempResidenceStatus, "chua_dang_ky"), isNull(tenants.archivedAt)));
  const top = await listAttentionContracts(user, { limit: 5 }, today);
  return { expiring: counts?.expiring ?? 0, notice: counts?.notice ?? 0, tempMissing: temp?.n ?? 0, top };
}

/** Kiểm tra mã tòa có trong phạm vi (dùng cho link lọc). */
export async function otherActiveContractCount(user: SessionUser, roomId: string, exceptId: string) {
  const db = await getDb();
  const [r] = await db.select({ n: sql<number>`count(*)::int` }).from(contracts)
    .where(and(eq(contracts.roomId, roomId), activeOnly, ne(contracts.id, exceptId), await scopeFilter(user, contracts.buildingId)));
  return r?.n ?? 0;
}
