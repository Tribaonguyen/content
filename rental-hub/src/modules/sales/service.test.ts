/**
 * Test tích hợp module Sale (PGlite trong bộ nhớ + dữ liệu demo).
 */
import { beforeAll, describe, expect, it } from "vitest";
import { and, eq, isNull } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { SessionUser } from "@/core/auth/session";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import { auditLogs, buildings, rooms } from "@/db/schema/core";
import { deals, leadActivities, leads, roomHolds, shareCollections, viewings } from "@/db/schema/sales";
import { searchInventory, type InventoryItem } from "@/core/inventory";
import {
  FieldBusinessError, addActivity, assignLead, cancelDeal, changeLeadStage, claimLead, createDeal, createHold, createLead,
  createShareCollection, createViewing, getPublicCollection, recordViewingResult, releaseHold, requestViewingViaShare, updateDealCommission,
} from "./service";
import { getItemFeedback, getLeadDetail, getPipeline, getRoomSalesFeedback, getSalesDashboard, listDeals, listLeads, listViewings, suggestForLead } from "./queries";
import { leadSchema, publicBookingSchema } from "./schemas";
import { formInput } from "./schemas";

type DB = Awaited<ReturnType<typeof setupTestDb>>;
let db: DB;
let sales: SessionUser, sales2: SessionUser, managerAP: SessionUser, managerBM: SessionUser, admin: SessionUser, accountant: SessionUser;
let bld: Record<string, string>;

const leadInput = (o: Record<string, unknown>) => leadSchema.parse({ fullName: "Khách Thử", phone: "0911000000", ...o });
let seq = 0;
const newPhone = () => `0911${String(100000 + ++seq).slice(-6)}`;

/** Phòng nội bộ còn bán (không giữ chỗ, không có cọc) của tòa, chưa dùng ở test khác. vacant=true → phòng trống ngay, còn lại ưu tiên phòng sắp trống. */
const usedRooms = new Set<string>();
async function freeRoom(u: SessionUser, buildingCode: string, opts: { vacant?: boolean } = {}): Promise<InventoryItem> {
  const items = await searchInventory(u, { source: "internal", hideHeld: true });
  const deposited = new Set((await db.select({ roomId: deals.roomId }).from(deals).where(eq(deals.status, "deposited"))).map((d) => d.roomId));
  const ok = items.filter((i) => i.buildingId === bld[buildingCode] && !usedRooms.has(i.id) && !deposited.has(i.id));
  const it = opts.vacant ? ok.find((i) => i.availability === "now") : ok.find((i) => i.availability === "soon") ?? ok[0];
  if (!it) throw new Error(`Không còn phòng trống ở ${buildingCode}`);
  usedRooms.add(it.id);
  return it;
}
async function leadOf(name: string) {
  const [l] = await db.select().from(leads).where(eq(leads.fullName, name));
  return l;
}

beforeAll(async () => {
  db = await setupTestDb();
  [sales, sales2, managerAP, managerBM, admin, accountant] = await Promise.all([
    userByEmail(DEMO.sales), userByEmail(DEMO.sales2), userByEmail(DEMO.managerAP), userByEmail(DEMO.managerBM), userByEmail(DEMO.admin), userByEmail(DEMO.accountant),
  ]);
  bld = Object.fromEntries((await db.select().from(buildings)).map((b) => [b.code, b.id]));
}, 120_000);

describe("luật giữ khách", () => {
  it("sales2 tạo khách trùng SĐT khách của sales (còn trong 14 ngày) → bị chặn kèm tên sale", async () => {
    const khoa = await leadOf("Phạm Minh Khoa"); // của sales, SĐT 0900456001
    const err = await createLead(sales2, leadInput({ fullName: "Khoa", phone: "+84 900 456 001" })).catch((e) => e);
    expect(err).toBeInstanceOf(FieldBusinessError);
    expect(err.message).toMatch(/^Khách đã thuộc Ngô Gia Bán đến \d{2}\/\d{2}\/\d{4}$/);
    const same = await db.select().from(leads).where(eq(leads.phoneNormalized, "0900456001"));
    expect(same).toHaveLength(1);
    expect(same[0].ownerId).toBe(khoa.ownerId);
  });

  it("quá 14 ngày không tương tác → sales2 nhận lại (chuyển chủ + activity)", async () => {
    const phone = newPhone();
    const { id } = await createLead(sales, leadInput({ fullName: "Khách Bỏ Quên", phone }));
    const later = new Date(Date.now() + 15 * 86_400_000);
    const r = await createLead(sales2, leadInput({ fullName: "Khách Bỏ Quên", phone, budgetMax: "6tr" }), { now: later });
    expect(r).toEqual({ id, outcome: "reclaimed" });
    const [l] = await db.select().from(leads).where(eq(leads.id, id));
    expect(l.ownerId).toBe(sales2.id);
    expect(l.budgetMax).toBe(6_000_000);
    const acts = await db.select().from(leadActivities).where(eq(leadActivities.leadId, id));
    expect(acts.some((a) => a.content?.includes("nhận lại khách"))).toBe(true);
  });

  it("khách chưa có người nhận (pool) → ai có lead.manage cũng nhận được", async () => {
    const han = await leadOf("Đỗ Ngọc Hân");
    expect(han.ownerId).toBeNull();
    const r = await createLead(sales2, leadInput({ fullName: "Hân", phone: "0900 456 005" }));
    expect(r).toEqual({ id: han.id, outcome: "claimed" });
    expect((await leadOf("Đỗ Ngọc Hân")).ownerId).toBe(sales2.id);
    // trả về pool để test khác dùng
    await assignLead(managerAP, han.id, null);
    expect((await leadOf("Đỗ Ngọc Hân")).ownerId).toBeNull();
  });

  it("nhập lại SĐT khách của chính mình → mở khách cũ, không tạo trùng", async () => {
    const khoa = await leadOf("Phạm Minh Khoa");
    expect(await createLead(sales, leadInput({ fullName: "Khoa", phone: "0900456001" }))).toEqual({ id: khoa.id, outcome: "existing" });
  });
});

describe("quyền xem khách", () => {
  it("sale không thấy khách của sale khác (trừ pool); lead.view_all thấy tất cả", async () => {
    const vy = await leadOf("Lê Thảo Vy"); // của sales
    const long = await leadOf("Nguyễn Hoàng Long"); // của sales2
    const pool = await createLead(managerAP, leadInput({ fullName: "Khách Pool Test", phone: newPhone() }), { assignTo: "pool" });

    const mine = await listLeads(sales, {});
    expect(mine.some((l) => l.id === vy.id)).toBe(true);
    expect(mine.some((l) => l.id === long.id)).toBe(false);
    const p = mine.find((l) => l.id === pool.id);
    expect(p).toBeTruthy();
    expect(p!.phone).toMatch(/•••/); // pool: SĐT bị che
    expect(mine.find((l) => l.id === vy.id)!.phone).toBe("0900456002"); // chủ: SĐT đầy đủ

    expect(await getLeadDetail(sales, long.id)).toBeNull();
    await expect(addActivity(sales, long.id, { type: "note", content: "x" })).rejects.toBeInstanceOf(NotFoundError);
    expect((await listLeads(sales, { tab: "pool" })).every((l) => l.ownerId === null)).toBe(true);

    const all = await listLeads(managerAP, {});
    expect(all.some((l) => l.id === long.id) && all.some((l) => l.id === vy.id)).toBe(true);
    expect(all.find((l) => l.id === long.id)!.phone).toBe("0900456003");
    const pipe = await getPipeline(sales, sales.id);
    expect(Object.values(pipe).flat().every((l) => l.ownerId === sales.id)).toBe(true);
  });

  it("thao tác trên khách pool → sale tự nhận khách; giai đoạn lost bắt buộc lý do (schema) và won chỉ qua chốt", async () => {
    const pool = await createLead(managerAP, leadInput({ fullName: "Pool Tự Nhận", phone: newPhone() }), { assignTo: "pool" });
    await addActivity(sales2, pool.id, { type: "call", content: "Gọi tư vấn" });
    const [l] = await db.select().from(leads).where(eq(leads.id, pool.id));
    expect(l.ownerId).toBe(sales2.id);
    expect(l.stage).toBe("contacted");
    await expect(changeLeadStage(sales2, pool.id, { stage: "won" })).rejects.toBeInstanceOf(BusinessError);
    await changeLeadStage(sales2, pool.id, { stage: "lost", lostReason: "gia" });
    expect((await db.select().from(leads).where(eq(leads.id, pool.id)))[0].lostReason).toBe("gia");
    await claimLead(sales, (await leadOf("Đỗ Ngọc Hân")).id);
    expect((await leadOf("Đỗ Ngọc Hân")).ownerId).toBe(sales.id);
  });
});

describe("giữ chỗ", () => {
  it("giữ chỗ lần 2 cùng phòng → lỗi; người khác không nhả được; người giữ nhả được", async () => {
    const room = await freeRoom(sales, "GV01");
    const vy = await leadOf("Lê Thảo Vy");
    const holdId = await createHold(sales, { item: { kind: "room", id: room.id }, leadId: vy.id, hours: 2 });
    const err = await createHold(sales2, { item: { kind: "room", id: room.id }, hours: 2 }).catch((e) => e);
    expect(err).toBeInstanceOf(BusinessError);
    expect(err.message).toMatch(/đang được giữ bởi Ngô Gia Bán đến \d{2}:\d{2}/);
    await expect(createHold(sales, { item: { kind: "room", id: room.id }, hours: 2 })).rejects.toBeInstanceOf(BusinessError);
    await expect(releaseHold(sales2, holdId)).rejects.toBeInstanceOf(ForbiddenError);
    const [h] = await db.select().from(roomHolds).where(eq(roomHolds.id, holdId));
    expect(h.expiresAt.getTime() - h.createdAt.getTime()).toBe(2 * 3_600_000);
    await releaseHold(sales, holdId);
    // nhả xong → người khác giữ được; hết giờ → tự hết hiệu lực
    const h2 = await createHold(sales2, { item: { kind: "room", id: room.id }, hours: 1 });
    expect(h2).toBeTruthy();
    const later = new Date(Date.now() + 2 * 3_600_000);
    expect(await createHold(sales, { item: { kind: "room", id: room.id }, hours: 30 }, { now: later })).toBeTruthy();
  });

  it("giữ chỗ đồng thời 2 sale cùng 1 phòng → chỉ 1 thành công", async () => {
    const room = await freeRoom(sales, "BT01");
    const results = await Promise.allSettled([
      createHold(sales, { item: { kind: "room", id: room.id }, hours: 2 }),
      createHold(sales2, { item: { kind: "room", id: room.id }, hours: 2 }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const active = await db.select().from(roomHolds).where(and(eq(roomHolds.roomId, room.id), isNull(roomHolds.releasedAt)));
    expect(active).toHaveLength(1);
  });

  it("managerBM giữ chỗ phòng GV01 (ngoài phạm vi) → Forbidden", async () => {
    const [room] = await db.select().from(rooms).where(and(eq(rooms.buildingId, bld.GV01), eq(rooms.status, "vacant")));
    await expect(createHold(managerBM, { item: { kind: "room", id: room.id }, hours: 2 })).rejects.toBeInstanceOf(ForbiddenError);
    expect(await db.select().from(roomHolds).where(eq(roomHolds.roomId, room.id))).toHaveLength(0);
  });
});

describe("chốt phòng & hoa hồng", () => {
  it("chốt phòng nội bộ → lead won + phòng reserved + nhả giữ chỗ + audit; hủy chốt → phòng trống, lead về đang chốt", async () => {
    const room = await freeRoom(sales, "GV01", { vacant: true });
    const { id: leadId } = await createLead(sales, leadInput({ fullName: "Khách Chốt Phòng", phone: newPhone() }));
    const holdId = await createHold(sales, { item: { kind: "room", id: room.id }, leadId, hours: 2 });
    const dealId = await createDeal(sales, { leadId, item: { kind: "room", id: room.id }, depositAmount: 4_000_000, depositReceivedBy: "Công ty", termMonths: 12 });

    const [d] = await db.select().from(deals).where(eq(deals.id, dealId));
    expect(d.rentAmount).toBe(room.price);
    expect(d.commissionPct).toBe(room.commissionPct);
    expect(d.commissionAmount).toBe(Math.round((room.price * (room.commissionPct ?? 0)) / 100));
    expect(d.salesShareAmount).toBe(Math.round(d.commissionAmount * 0.6));
    expect(d.buildingId).toBe(bld.GV01);
    expect((await db.select().from(leads).where(eq(leads.id, leadId)))[0].stage).toBe("won");
    expect((await db.select().from(rooms).where(eq(rooms.id, room.id)))[0].status).toBe("reserved");
    expect((await db.select().from(roomHolds).where(eq(roomHolds.id, holdId)))[0].releasedAt).not.toBeNull();
    expect((await db.select().from(auditLogs).where(and(eq(auditLogs.entityId, dealId), eq(auditLogs.action, "deal.create"))))).toHaveLength(1);
    // Phòng đã cọc → không còn trong kho bán, không giữ chỗ được
    expect((await searchInventory(sales, { source: "internal" })).some((i) => i.id === room.id)).toBe(false);
    await expect(createHold(sales2, { item: { kind: "room", id: room.id }, hours: 2 })).rejects.toBeInstanceOf(BusinessError);

    // Hoa hồng đã nhận → trạng thái tự suy ra
    await updateDealCommission(sales, dealId, { commissionReceived: Math.round(d.commissionAmount / 2) });
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0].commissionStatus).toBe("partial");
    await expect(updateDealCommission(sales2, dealId, { commissionReceived: 1 })).rejects.toBeInstanceOf(NotFoundError);

    const list = await listDeals(sales, {});
    expect(list.deals.some((x) => x.id === dealId)).toBe(true);
    expect((await listDeals(sales2, {})).deals.some((x) => x.id === dealId)).toBe(false);
    expect((await listDeals(accountant, {})).deals.some((x) => x.id === dealId)).toBe(true);
    expect((await listDeals(managerBM, {})).deals.some((x) => x.id === dealId)).toBe(false); // GV01 ngoài phạm vi

    await cancelDeal(sales, dealId, "Khách đổi ý");
    expect((await db.select().from(deals).where(eq(deals.id, dealId)))[0]).toMatchObject({ status: "cancelled", commissionStatus: "cancelled" });
    expect((await db.select().from(rooms).where(eq(rooms.id, room.id)))[0].status).toBe("vacant");
    expect((await db.select().from(leads).where(eq(leads.id, leadId)))[0].stage).toBe("negotiating");
  });

  it("phòng đang bị sale khác giữ → không chốt được; tin nguồn ngoài chốt được (không đổi trạng thái phòng)", async () => {
    const room = await freeRoom(sales, "BT01");
    await createHold(sales2, { item: { kind: "room", id: room.id }, hours: 2 });
    const { id: leadId } = await createLead(sales, leadInput({ fullName: "Khách Bị Giữ", phone: newPhone() }));
    await expect(createDeal(sales, { leadId, item: { kind: "room", id: room.id } })).rejects.toThrow(/đang được giữ bởi Trần Thu Sương/);

    const listing = (await searchInventory(sales, { source: "external", q: "Phan Xich Long 3A" }))[0];
    const dealId = await createDeal(sales, { leadId, item: { kind: "listing", id: listing.id }, rentAmount: 6_000_000, commissionPct: 30 });
    const [d] = await db.select().from(deals).where(eq(deals.id, dealId));
    expect(d).toMatchObject({ rentAmount: 6_000_000, commissionAmount: 1_800_000, partnerId: listing.partnerId, buildingId: null });
  });
});

describe("bộ sưu tập & trang công khai", () => {
  it("tạo link: token ≥ 24 byte base64url, hết hạn 14 ngày; dữ liệu công khai không lộ trường cấm", async () => {
    const vy = await leadOf("Lê Thảo Vy");
    const items = await searchInventory(sales, { districts: ["Bình Thạnh"] });
    const refs = items.slice(0, 3).map((i) => ({ kind: i.kind, id: i.id }));
    const r = await createShareCollection(sales, { leadId: vy.id, title: "Phòng Bình Thạnh", message: "Em gửi anh chị", items: refs });
    expect(r.token).toMatch(/^[A-Za-z0-9_-]{32,}$/);
    expect(Buffer.from(r.token, "base64url").length).toBeGreaterThanOrEqual(24);
    expect(Math.round((r.expiresAt.getTime() - Date.now()) / 86_400_000)).toBe(14);

    const pub = await getPublicCollection(r.token, { countView: true });
    expect(pub.status).toBe("ok");
    if (pub.status !== "ok") return;
    expect(pub.items).toHaveLength(3);
    expect(pub.sales.name).toBe("Ngô Gia Bán");
    const json = JSON.stringify(pub);
    for (const it of items.slice(0, 3)) {
      if (it.addressFull) expect(json).not.toContain(it.addressFull);
      if (it.contactNote) expect(json).not.toContain(it.contactNote);
      if (it.salesNote) expect(json).not.toContain(it.salesNote);
      if (it.partnerName) expect(json).not.toContain(it.partnerName);
    }
    for (const k of ["addressFull", "floorPrice", "contactNote", "salesNote", "commissionPct", "commissionEstimate", "partnerId", "hold"]) expect(json).not.toContain(`"${k}"`);
    const [c] = await db.select().from(shareCollections).where(eq(shareCollections.token, r.token));
    expect(c.viewCount).toBe(1);
    expect(await getPublicCollection("khong-ton-tai-khong-ton-tai-khong-ton-tai")).toEqual({ status: "not_found" });
  });

  it("token hết hạn → không xem được, không đặt lịch được", async () => {
    const items = await searchInventory(sales, { source: "external" });
    const r = await createShareCollection(sales, { title: "Hết hạn", items: [{ kind: items[0].kind, id: items[0].id }] });
    const later = new Date(Date.now() + 15 * 86_400_000);
    const pub = await getPublicCollection(r.token, { now: later, countView: true });
    expect(pub.status).toBe("expired");
    expect(JSON.stringify(pub)).not.toContain(items[0].price.toString());
    const pubOk = await getPublicCollection(r.token);
    const ref = pubOk.status === "ok" ? pubOk.items[0].item.ref : "";
    await expect(requestViewingViaShare(r.token, publicBookingSchema.parse({ ref, fullName: "Khách", phone: newPhone(), preferredAt: "2026-12-20T10:00" }), { now: later }))
      .rejects.toThrow(/hết hạn/);
  });

  it("đặt lịch qua link (không gắn lead) → tạo lead mới thuộc người tạo link + viewing requestedViaShare + activity; chống spam 5/giờ", async () => {
    const items = await searchInventory(sales2, { source: "external" });
    const r = await createShareCollection(sales2, { title: "Gửi nhóm Zalo", items: [{ kind: items[0].kind, id: items[0].id }] });
    const pub = await getPublicCollection(r.token);
    if (pub.status !== "ok") throw new Error("link lỗi");
    const ref = pub.items[0].item.ref;
    const phone = newPhone();
    const fd = new FormData();
    for (const [k, v] of Object.entries({ ref, fullName: "Khách Qua Link", phone, preferredAt: "2026-12-20T18:30", note: "Sau giờ làm" })) fd.set(k, v);
    const res = await requestViewingViaShare(r.token, publicBookingSchema.parse(formInput(fd)));

    const [v] = await db.select().from(viewings).where(eq(viewings.id, res.viewingId));
    expect(v).toMatchObject({ requestedViaShare: true, status: "scheduled", salesId: sales2.id, leadId: res.leadId, itemType: items[0].kind });
    expect(v.scheduledAt.toISOString()).toBe("2026-12-20T11:30:00.000Z");
    const [l] = await db.select().from(leads).where(eq(leads.id, res.leadId));
    expect(l).toMatchObject({ ownerId: sales2.id, phoneNormalized: phone, stage: "viewing" });
    const acts = await db.select().from(leadActivities).where(eq(leadActivities.leadId, res.leadId));
    expect(acts.some((a) => a.type === "viewing" && a.content?.includes("Khách tự đặt lịch xem qua link"))).toBe(true);

    // Lần sau cùng SĐT → dùng lại lead đó
    const res2 = await requestViewingViaShare(r.token, publicBookingSchema.parse({ ref, fullName: "Khách Qua Link", phone, preferredAt: "2026-12-21T09:00" }));
    expect(res2.leadId).toBe(res.leadId);
    for (let i = 0; i < 3; i++) await requestViewingViaShare(r.token, publicBookingSchema.parse({ ref, fullName: "Spam", phone: newPhone(), preferredAt: "2026-12-21T09:00" }));
    await expect(requestViewingViaShare(r.token, publicBookingSchema.parse({ ref, fullName: "Spam", phone: newPhone(), preferredAt: "2026-12-21T09:00" })))
      .rejects.toThrow(/nhiều yêu cầu/);
    // ref của link khác → không nhận
    await expect(requestViewingViaShare(r.token, publicBookingSchema.parse({ ref: "00000000-0000-4000-8000-000000000000", fullName: "Khách X", phone: newPhone(), preferredAt: "2026-12-21T09:00" })))
      .rejects.toBeInstanceOf(NotFoundError);
  });

  it("đặt lịch qua link gắn lead → viewing gắn đúng lead của bộ sưu tập", async () => {
    const khoa = await leadOf("Phạm Minh Khoa");
    const items = await searchInventory(sales, { source: "external", districts: ["Bình Thạnh"] });
    const r = await createShareCollection(sales, { leadId: khoa.id, title: "Cho Khoa", items: [{ kind: items[0].kind, id: items[0].id }] });
    const pub = await getPublicCollection(r.token);
    if (pub.status !== "ok") throw new Error("link lỗi");
    const res = await requestViewingViaShare(r.token, publicBookingSchema.parse({ ref: pub.items[0].item.ref, fullName: "Khoa", phone: "0900456001", preferredAt: "2026-12-22T19:00" }));
    expect(res.leadId).toBe(khoa.id);
  });
});

describe("lịch xem & phản hồi", () => {
  it("hẹn xem → ghi kết quả từ chối (lý do) → giai đoạn & thống kê phản hồi phòng", async () => {
    const room = await freeRoom(sales, "GV01");
    const { id: leadId } = await createLead(sales, leadInput({ fullName: "Khách Xem Phòng", phone: newPhone() }));
    const vid = await createViewing(sales, { leadId, item: { kind: "room", id: room.id }, scheduledAt: new Date(Date.now() + 3_600_000) });
    expect((await db.select().from(leads).where(eq(leads.id, leadId)))[0].stage).toBe("viewing");
    expect((await listViewings(sales, { when: "upcoming", all: false })).some((v) => v.id === vid)).toBe(true);
    expect((await listViewings(sales2, { when: "upcoming", all: false })).some((v) => v.id === vid)).toBe(false);
    await expect(recordViewingResult(sales2, vid, { status: "done", outcome: "rejected", rejectReasons: [], feedback: undefined })).rejects.toBeInstanceOf(NotFoundError);
    await recordViewingResult(sales, vid, { status: "done", outcome: "rejected", rejectReasons: ["gia", "cua_so"], feedback: "Chê tối" });
    const fb = await getItemFeedback(sales, { kind: "room", id: room.id });
    expect(fb.done).toBe(1);
    expect(fb.rejectStats).toEqual(expect.arrayContaining([{ reason: "gia", count: 1 }, { reason: "cua_so", count: 1 }]));
    const sec = await getRoomSalesFeedback(managerAP, room.id);
    expect(sec?.viewings).toHaveLength(1);
    expect(await getRoomSalesFeedback(managerBM, room.id)).toBeNull();
  });
});

describe("truy vấn tổng hợp", () => {
  it("bảng điều khiển & gợi ý phòng (hoa hồng không vào điểm)", async () => {
    const dash = await getSalesDashboard(sales, sales.id);
    expect(dash.caring).toBeGreaterThan(0);
    expect(dash.month.deals).toBeGreaterThanOrEqual(1); // deal demo 26/11
    const vy = await leadOf("Lê Thảo Vy");
    const sug = await suggestForLead(sales, { ...vy, needs: vy.needs });
    expect(sug.length).toBeGreaterThan(0);
    expect(sug.length).toBeLessThanOrEqual(10);
    expect(sug.every((s) => s.item.features.furniture === "full")).toBe(true);
    for (let i = 1; i < sug.length; i++) expect(sug[i - 1].score).toBeGreaterThanOrEqual(sug[i].score);
  });
});
