/**
 * DỮ LIỆU DEMO — 2 chủ đầu tư, 3 tòa, 51 phòng, khách thuê, hợp đồng, chỉ số & hóa đơn T9–T10/2026, nhật ký.
 * Chạy: npm run db:reset && npm run db:seed   (tắt dev server trước khi chạy). Test dùng seedDemo(db).
 * Toàn bộ tên/SĐT/CCCD là GIẢ LẬP.
 */
import type { DB } from "../src/db/client";
import * as s from "../src/db/schema";
import { hashPassword } from "../src/core/auth/password";

// PRNG cố định để dữ liệu lặp lại được
let seed = 20261128;
const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
const pick = <T,>(arr: T[]) => arr[Math.floor(rnd() * arr.length)];
const between = (a: number, b: number) => Math.floor(a + rnd() * (b - a + 1));
const pad = (n: number, l = 2) => String(n).padStart(l, "0");

const HO = ["Nguyễn", "Trần", "Lê", "Phạm", "Hoàng", "Huỳnh", "Phan", "Vũ", "Võ", "Đặng", "Bùi", "Đỗ", "Hồ", "Ngô", "Dương"];
const DEM_NAM = ["Văn", "Minh", "Quốc", "Đức", "Hoàng", "Thanh", "Gia"];
const DEM_NU = ["Thị", "Ngọc", "Thu", "Mỹ", "Bảo", "Khánh", "Thanh"];
const TEN_NAM = ["Anh", "Bảo", "Cường", "Dũng", "Hải", "Hiếu", "Huy", "Khang", "Long", "Nam", "Phúc", "Quân", "Sơn", "Tài", "Thắng", "Trung", "Tuấn", "Việt"];
const TEN_NU = ["An", "Chi", "Diệp", "Giang", "Hà", "Hân", "Hương", "Lan", "Linh", "My", "Ngân", "Nhi", "Oanh", "Phương", "Quyên", "Thảo", "Trang", "Vy"];
const QUE = ["Đồng Nai", "Long An", "Tiền Giang", "Bến Tre", "Cần Thơ", "Đắk Lắk", "Bình Định", "Quảng Ngãi", "Nghệ An", "Thanh Hóa", "Hà Nội", "Khánh Hòa", "Lâm Đồng", "An Giang"];
const NGHE = ["Nhân viên văn phòng", "Sinh viên", "Lập trình viên", "Kế toán", "Giáo viên", "Kinh doanh tự do", "Điều dưỡng", "Thiết kế đồ họa", "Nhân viên ngân hàng", "Bán hàng online"];
const NOI_LAM = ["Etown Cộng Hòa", "ĐH Công nghiệp TP.HCM", "KCN Tân Bình", "Sân bay Tân Sơn Nhất", "Pico Plaza", "Làng ĐH Thủ Đức", "Landmark 81", "Quận 1", "KCX Linh Trung", "Gigamall Thủ Đức"];
const SEGMENTS = ["di_lam", "di_lam", "di_lam", "sinh_vien", "cap_doi", "gia_dinh", "kinh_doanh"];
const SOURCES = ["facebook", "zalo", "tiktok", "ctv", "gioi_thieu", "vang_lai"];

function personName() {
  const male = rnd() < 0.5;
  return {
    gender: male ? "nam" : "nu",
    fullName: `${pick(HO)} ${pick(male ? DEM_NAM : DEM_NU)} ${pick(male ? TEN_NAM : TEN_NU)}`,
  };
}
const fakePhone = () => `0900${pad(between(0, 999999), 6)}`;
const fakeId = () => `0792${pad(between(0, 99999999), 8)}`;

type RoomPlan = { code: string; floor: number; type: string; area: number; price: number; maxOcc: number; features: Record<string, string> };

function planRooms(floors: number, perFloor: number, kind: "chdv" | "tro", basePrice: number): RoomPlan[] {
  const out: RoomPlan[] = [];
  for (let f = 1; f <= floors; f++) {
    for (let i = 1; i <= perFloor; i++) {
      const code = `${f}${pad(i)}`;
      let type: string, area: number, price: number, maxOcc: number;
      if (kind === "tro") {
        type = "phong_tro"; area = between(16, 22); price = basePrice + between(0, 6) * 100_000; maxOcc = 3;
      } else if (i === perFloor && f >= floors - 1) {
        type = "duplex"; area = between(30, 38); price = basePrice + 1_500_000 + between(0, 5) * 100_000; maxOcc = 3;
      } else if (i === 1) {
        type = "1pn"; area = between(28, 35); price = basePrice + 1_000_000 + between(0, 5) * 100_000; maxOcc = 3;
      } else {
        type = "studio"; area = between(20, 26); price = basePrice + between(0, 8) * 100_000; maxOcc = 2;
      }
      const hasWindow = rnd() < 0.7;
      out.push({
        code, floor: f, type, area, price, maxOcc,
        features: kind === "tro"
          ? { window: hasWindow ? "troi" : "gieng_troi", furniture: "co_ban", kitchen: "rieng", washer: "chung", pet: "khong", ev: "khong", freeHours: "tu_do" }
          : { window: hasWindow ? "troi" : "khong", balcony: rnd() < 0.4 ? "co" : "khong", furniture: "full", kitchen: "rieng", washer: rnd() < 0.5 ? "rieng" : "chung", pet: rnd() < 0.3 ? "co" : "khong", ev: "khong", foreigner: "co", freeHours: "tu_do" },
      });
    }
  }
  return out;
}

/** Nạp dữ liệu demo vào db (dùng cho cả script và test). */
export async function seedDemo(db: DB) {
  const existing = await db.select().from(s.users).limit(1);
  if (existing.length) {
    // CSDL đã có dữ liệu giai đoạn 1 (vd đã deploy trước đó) → chỉ bổ sung dữ liệu demo của module mới nếu còn thiếu
    await seedNewModulesIfMissing(db);
    return;
  }

  // ===== Chủ đầu tư =====
  const [ap, bm] = await db.insert(s.investors).values([
    { code: "AP", name: "CĐT An Phát", phone: "0900111222", note: "Chuỗi CHDV Gò Vấp – Bình Thạnh" },
    { code: "BM", name: "CĐT Bình Minh", phone: "0900333444", note: "Nhà trọ khu Làng Đại học" },
  ]).returning();

  // ===== Tòa nhà =====
  const bdefs = [
    { investorId: ap.id, code: "GV01", name: "An Phát Gò Vấp", propertyType: "chdv", address: "12 Đường số 7, Phường Gò Vấp, TP. Hồ Chí Minh", wardNew: "Phường Gò Vấp", wardOld: "Phường 7", districtOld: "Gò Vấp", marketZone: "Gò Vấp – quanh ĐH Công nghiệp", floors: 5, bankBin: "970436", bankAccountNo: "0071000123456", bankAccountName: "CONG TY TNHH AN PHAT", managerName: "Lê Minh Quản", managerPhone: "0900555666", per: 4, kind: "chdv" as const, base: 4_200_000 },
    { investorId: ap.id, code: "BT01", name: "An Phát Bình Thạnh", propertyType: "chdv", address: "88 Đường D5, Phường Thạnh Mỹ Tây, TP. Hồ Chí Minh", wardNew: "Phường Thạnh Mỹ Tây", wardOld: "Phường 25", districtOld: "Bình Thạnh", marketZone: "Bình Thạnh – Văn Thánh / D5", floors: 4, bankBin: "970436", bankAccountNo: "0071000123456", bankAccountName: "CONG TY TNHH AN PHAT", managerName: "Lê Minh Quản", managerPhone: "0900555666", per: 4, kind: "chdv" as const, base: 4_800_000 },
    { investorId: bm.id, code: "TD01", name: "Nhà trọ Bình Minh", propertyType: "nha_tro", address: "45 Đường số 9, Phường Linh Xuân, TP. Hồ Chí Minh", wardNew: "Phường Linh Xuân", wardOld: "Phường Linh Trung", districtOld: "Thủ Đức", marketZone: "Thủ Đức – Làng Đại học", floors: 3, bankBin: "970422", bankAccountNo: "1234567899", bankAccountName: "TRAN THI BINH MINH", managerName: "Phạm Thu Hà", managerPhone: "0900777888", per: 5, kind: "tro" as const, base: 2_800_000 },
  ];
  const blds: (typeof s.buildings.$inferSelect & { kind: "chdv" | "tro"; per: number; base: number })[] = [];
  for (const b of bdefs) {
    const { per, kind, base, ...vals } = b;
    const [row] = await db.insert(s.buildings).values(vals).returning();
    blds.push({ ...row, kind, per, base });
  }

  // ===== Người dùng =====
  const pw = await hashPassword("demo1234");
  const mkUser = async (email: string, name: string, role: s.Role, scopes: { investorId?: string; buildingId?: string }[]) => {
    const [u] = await db.insert(s.users).values({ email, name, role, passwordHash: pw, phone: fakePhone() }).returning();
    for (const sc of scopes) await db.insert(s.userScopes).values({ userId: u.id, ...sc });
    return u;
  };
  const admin = await mkUser("admin@demo.vn", "Bảo (Admin)", "admin", []);
  const mgrAP = await mkUser("quanly.anphat@demo.vn", "Lê Minh Quản", "manager", [{ investorId: ap.id }]);
  await mkUser("quanly.binhminh@demo.vn", "Phạm Thu Hà", "manager", [{ buildingId: blds[2].id }]);
  await mkUser("ketoan@demo.vn", "Trần Ngọc Kế", "accountant", [{ investorId: ap.id }, { investorId: bm.id }]);
  const tech = await mkUser("kythuat@demo.vn", "Võ Đức Thợ", "technician", [{ investorId: ap.id }]);
  const sales1 = await mkUser("sales@demo.vn", "Ngô Gia Bán", "sales", [{ investorId: ap.id }, { investorId: bm.id }]);
  const sales2 = await mkUser("sales2@demo.vn", "Trần Thu Sương", "sales", [{ investorId: ap.id }, { investorId: bm.id }]);
  await mkUser("cdt.anphat@demo.vn", "Ông An Phát", "investor", [{ investorId: ap.id }]);
  await mkUser("cdt.binhminh@demo.vn", "Bà Bình Minh", "investor", [{ investorId: bm.id }]);
  await mkUser("chunha.binhminh@demo.vn", "Cô Minh (Chủ nhà)", "owner", [{ investorId: bm.id }]);

  let roomCount = 0, contractCount = 0, invoiceCount = 0;

  for (const b of blds) {
    // ===== Bảng giá dịch vụ =====
    const svcDefs = b.kind === "tro"
      ? [
          { code: "dien", name: "Tiền điện", kind: "metered", unit: "kWh", unitPrice: 3_500 },
          { code: "nuoc", name: "Tiền nước", kind: "metered", unit: "m³", unitPrice: 20_000 },
          { code: "internet", name: "Internet", kind: "per_room", unit: "phòng", unitPrice: 80_000 },
          { code: "rac", name: "Rác / vệ sinh", kind: "per_person", unit: "người", unitPrice: 20_000 },
          { code: "xe", name: "Gửi xe máy", kind: "per_unit", unit: "xe", unitPrice: 80_000 },
        ]
      : [
          { code: "dien", name: "Tiền điện", kind: "metered", unit: "kWh", unitPrice: b.code === "BT01" ? 4_000 : 3_800 },
          { code: "nuoc", name: "Tiền nước", kind: "per_person", unit: "người", unitPrice: b.code === "BT01" ? 120_000 : 100_000 },
          { code: "internet", name: "Internet + truyền hình", kind: "per_room", unit: "phòng", unitPrice: 100_000 },
          { code: "quan_ly", name: "Phí dịch vụ (rác, vệ sinh, thang máy)", kind: "per_room", unit: "phòng", unitPrice: b.code === "BT01" ? 200_000 : 150_000 },
          { code: "xe", name: "Gửi xe máy", kind: "per_unit", unit: "xe", unitPrice: b.code === "BT01" ? 120_000 : 100_000 },
        ];
    const svcs = await db.insert(s.services).values(
      svcDefs.map((d, i) => ({ ...d, kind: d.kind as s.ServiceKind, buildingId: b.id, sortOrder: i })),
    ).returning();
    const svc = (code: string) => svcs.find((x) => x.code === code);

    // ===== Phòng =====
    const plans = planRooms(b.floors, b.per, b.kind, b.base);
    for (let idx = 0; idx < plans.length; idx++) {
      const p = plans[idx];
      roomCount++;
      // Phân bố trạng thái
      const r = rnd();
      let scenario: "occupied" | "vacant" | "notice" | "reserved" | "maintenance" | "new_oct";
      if (idx === 2) scenario = "maintenance";
      else if (idx === 5) scenario = "reserved";
      else if (idx === 7 || idx === 11) scenario = "notice";
      else if (idx === 9 || idx === 13) scenario = "new_oct";
      else scenario = r < 0.12 ? "vacant" : "occupied";

      const roomStatus: s.RoomStatus =
        scenario === "new_oct" ? "occupied" : scenario;
      const [room] = await db.insert(s.rooms).values({
        buildingId: b.id, code: p.code, floor: p.floor, roomType: p.type, areaM2: p.area,
        listPrice: p.price, floorPrice: p.price - 200_000, depositAmount: p.price, maxOccupants: p.maxOcc,
        status: roomStatus,
        availableFrom: scenario === "notice" ? "2026-12-01" : null,
        features: p.features,
        note: scenario === "maintenance" ? "Đang thay ống nước WC, dự kiến xong 05/12" : null,
      }).returning();

      if (scenario === "vacant" || scenario === "maintenance") continue;

      // ===== Khách thuê + hợp đồng =====
      const occupants = between(1, Math.min(2, p.maxOcc));
      const primaryP = personName();
      const segment = b.kind === "tro" ? pick(["sinh_vien", "sinh_vien", "di_lam"]) : pick(SEGMENTS);
      const mkTenant = async (pp: { fullName: string; gender: string }, seg: string) => {
        const [t] = await db.insert(s.tenants).values({
          buildingId: b.id, fullName: pp.fullName, gender: pp.gender, phone: fakePhone(), idNumber: fakeId(),
          idIssuedDate: `20${between(16, 24)}-${pad(between(1, 12))}-${pad(between(1, 28))}`,
          dateOfBirth: `${between(1985, 2005)}-${pad(between(1, 12))}-${pad(between(1, 28))}`,
          permanentAddress: `Xã ${pick(["Tân Phú", "An Bình", "Phước Lộc", "Hòa Thành", "Long Hưng"])}, ${pick(QUE)}`,
          occupation: seg === "sinh_vien" ? "Sinh viên" : pick(NGHE),
          workplace: pick(NOI_LAM), segment: seg, source: pick(SOURCES),
          vehiclePlates: rnd() < 0.8 ? `59-${pick(["X1", "T2", "H1", "N3", "G1"])} ${between(100, 999)}.${pad(between(0, 99))}` : null,
          tempResidenceStatus: rnd() < 0.8 ? "da_dang_ky" : "chua_dang_ky",
          createdBy: mgrAP.id,
        }).returning();
        return t;
      };
      const primary = await mkTenant(primaryP, segment);
      const members = [primary];
      for (let k = 1; k < occupants; k++) members.push(await mkTenant(personName(), segment));

      let startDate: string;
      if (scenario === "reserved") startDate = "2026-12-05";
      else if (scenario === "new_oct") startDate = `2026-10-${pad(between(8, 20))}`;
      else startDate = `${pick(["2025", "2025", "2026"])}-${pad(between(1, 7))}-${pad(between(1, 28))}`;
      const termMonths = pick([6, 12, 12, 12]);
      const [sy, sm, sd] = startDate.split("-").map(Number);
      const endIdx = sy * 12 + (sm - 1) + termMonths;
      const endDate = `${Math.floor(endIdx / 12)}-${pad((endIdx % 12) + 1)}-${pad(Math.min(sd, 28))}`;
      const rent = p.price - (rnd() < 0.3 ? 100_000 : 0);
      contractCount++;
      const [contract] = await db.insert(s.contracts).values({
        code: `HĐ-${b.code}-${p.code}-${startDate.replace(/-/g, "").slice(2)}`,
        buildingId: b.id, roomId: room.id, primaryTenantId: primary.id,
        startDate, endDate: endDate > "2026-11-28" ? endDate : "2027-06-30", termMonths,
        rentAmount: rent, depositAmount: rent, depositStatus: "held", occupants,
        status: "active",
        noticeDate: scenario === "notice" ? "2026-11-01" : null,
        note: scenario === "notice" ? "Khách báo chuyển công tác, trả phòng 30/11" : null,
        createdBy: mgrAP.id,
      }).returning();
      for (const m of members) {
        await db.insert(s.contractMembers).values({ contractId: contract.id, tenantId: m.id, role: m.id === primary.id ? "primary" : "occupant" });
      }
      const vehicles = between(0, occupants);
      const csRows = svcs
        .filter((x) => x.code !== "xe" || vehicles > 0)
        .map((x) => ({
          contractId: contract.id, serviceId: x.id,
          quantity: x.kind === "per_person" ? occupants : x.kind === "per_unit" ? vehicles : 1,
        }));
      await db.insert(s.contractServices).values(csRows);

      const reservedNow = scenario === "reserved";
      await db.insert(s.logbookEntries).values({
        buildingId: b.id, roomId: room.id, category: reservedNow ? "note" : "move_in", isSystem: true,
        title: reservedNow
          ? `Đặt cọc giữ phòng: ${primary.fullName} (vào ở ${startDate.slice(8, 10)}/${startDate.slice(5, 7)})`
          : `Nhận phòng: ${primary.fullName}${occupants > 1 ? ` (+${occupants - 1} người)` : ""}`,
        content: `Hợp đồng ${contract.code} · tiền phòng ${rent.toLocaleString("vi-VN")} ₫ · cọc ${rent.toLocaleString("vi-VN")} ₫`,
        refType: "contract", refId: contract.id, createdBy: mgrAP.id,
        occurredAt: reservedNow ? new Date("2026-11-22T10:00:00+07:00") : new Date(`${startDate}T09:00:00+07:00`),
      });

      if (scenario === "reserved") continue; // chưa vào ở → chưa có chỉ số/hóa đơn

      // ===== Chỉ số đồng hồ T9, T10/2026 =====
      const periods = scenario === "new_oct" ? ["2026-10"] : ["2026-09", "2026-10"];
      let elec = between(1000, 9000);
      let water = between(100, 900);
      const readingsByPeriod: Record<string, { dien: [number, number]; nuoc?: [number, number] }> = {};
      for (const per of periods) {
        const eUse = scenario === "new_oct" && per === "2026-10" ? between(40, 90) : between(70, 210);
        const wUse = between(3, 9);
        const rec: { dien: [number, number]; nuoc?: [number, number] } = { dien: [elec, elec + eUse] };
        await db.insert(s.meterReadings).values({
          buildingId: b.id, roomId: room.id, serviceId: svc("dien")!.id, period: per,
          previousValue: elec, currentValue: elec + eUse, readingDate: per === "2026-09" ? "2026-09-30" : "2026-10-31", recordedBy: tech.id,
        });
        elec += eUse;
        if (svc("nuoc")!.kind === "metered") {
          rec.nuoc = [water, water + wUse];
          await db.insert(s.meterReadings).values({
            buildingId: b.id, roomId: room.id, serviceId: svc("nuoc")!.id, period: per,
            previousValue: water, currentValue: water + wUse, readingDate: per === "2026-09" ? "2026-09-30" : "2026-10-31", recordedBy: tech.id,
          });
          water += wUse;
        }
        readingsByPeriod[per] = rec;
      }

      // ===== Hóa đơn T9, T10/2026 =====
      for (const per of periods) {
        const dim = per === "2026-09" ? 30 : 31;
        const items: (typeof s.invoiceItems.$inferInsert)[] = [];
        let rentAmount = rent;
        let rentMeta: Record<string, unknown> | null = null;
        if (startDate.startsWith(per)) {
          const days = dim - Number(startDate.slice(8, 10)) + 1;
          rentAmount = Math.round((rent * days) / dim);
          rentMeta = { days, daysInMonth: dim, from: startDate };
        }
        items.push({ invoiceId: "", kind: "rent", description: `Tiền phòng ${per.slice(5)}/${per.slice(0, 4)}${rentMeta ? ` (${rentMeta.days}/${dim} ngày)` : ""}`, quantity: 1, unit: "tháng", unitPrice: rentAmount, amount: rentAmount, meta: rentMeta, sortOrder: 0 });
        let order = 1;
        for (const cs of csRows) {
          const sv = svcs.find((x) => x.id === cs.serviceId)!;
          let qty = cs.quantity;
          let meta: Record<string, unknown> | null = null;
          if (sv.kind === "metered") {
            const rd = sv.code === "dien" ? readingsByPeriod[per].dien : readingsByPeriod[per].nuoc!;
            qty = rd[1] - rd[0];
            meta = { previous: rd[0], current: rd[1] };
          }
          if (qty <= 0) continue;
          items.push({ invoiceId: "", kind: "service", serviceId: sv.id, description: sv.name, quantity: qty, unit: sv.unit, unitPrice: sv.unitPrice, amount: Math.round(qty * sv.unitPrice), meta, sortOrder: order++ });
        }
        const total = items.reduce((a, it) => a + it.amount, 0);
        const roll = rnd();
        const paid = per === "2026-09" ? total : roll < 0.78 ? total : roll < 0.88 ? Math.round(total / 2 / 1000) * 1000 : 0;
        const status: s.InvoiceStatus = paid >= total ? "paid" : paid > 0 ? "partially_paid" : "issued";
        const next = per === "2026-09" ? "2026-10" : "2026-11";
        invoiceCount++;
        const [inv] = await db.insert(s.invoices).values({
          code: `HD-${b.code}-${per.replace("-", "")}-${p.code}`,
          buildingId: b.id, roomId: room.id, contractId: contract.id, period: per,
          issueDate: `${next}-01`, dueDate: `${next}-${pad(b.dueDay)}`, status,
          subtotal: total, discount: 0, total, paidAmount: paid, createdBy: mgrAP.id,
        }).returning();
        await db.insert(s.invoiceItems).values(items.map((it) => ({ ...it, invoiceId: inv.id })));
        if (paid > 0) {
          await db.insert(s.payments).values({
            invoiceId: inv.id, buildingId: b.id, amount: paid, method: pick(["bank", "bank", "qr", "cash"]),
            paidAt: `${next}-${pad(between(1, 6))}`, reference: `FT${between(10000000, 99999999)}`, recordedBy: mgrAP.id,
          });
        }
      }
    }
  }

  // ===== Nhật ký vận hành mẫu =====
  const roomsAll = await db.select().from(s.rooms);
  const roomOf = (bcode: string, code: string) => {
    const b = blds.find((x) => x.code === bcode)!;
    return roomsAll.find((r) => r.buildingId === b.id && r.code === code)!;
  };
  const gv = blds[0], bt = blds[1], td = blds[2];
  await db.insert(s.logbookEntries).values([
    { buildingId: gv.id, roomId: roomOf("GV01", "302").id, category: "incident", title: "Rò nước ống cấp WC", content: "Khách báo nước rỉ dưới bồn rửa, đã khóa van tạm.", severity: "high", status: "open", occurredAt: new Date("2026-11-27T08:30:00+07:00"), createdBy: mgrAP.id, assignedTo: tech.id },
    { buildingId: gv.id, roomId: roomOf("GV01", "104").id, category: "maintenance", title: "Máy lạnh không lạnh", content: "Kiểm tra thiếu gas, hẹn thợ nạp gas chiều 28/11.", severity: "normal", status: "in_progress", cost: 350_000, occurredAt: new Date("2026-11-26T14:00:00+07:00"), createdBy: tech.id, assignedTo: tech.id },
    { buildingId: gv.id, roomId: null, category: "safety", title: "Kiểm tra PCCC định kỳ tháng 11", content: "12/12 bình chữa cháy đạt áp suất. Đèn exit tầng 4 hỏng 1 bóng — đã thay.", severity: "normal", status: null, occurredAt: new Date("2026-11-15T10:00:00+07:00"), createdBy: tech.id },
    { buildingId: gv.id, roomId: null, category: "incident", title: "Cúp điện tầng 3", content: "CB tổng tầng 3 nhảy do quá tải. Đã thay CB 63A.", severity: "critical", status: "resolved", cost: 1_200_000, occurredAt: new Date("2026-11-10T20:15:00+07:00"), resolvedAt: new Date("2026-11-10T22:00:00+07:00"), resolvedBy: tech.id, resolutionNote: "Thay CB 63A, kiểm tra tải các phòng tầng 3.", createdBy: mgrAP.id },
    { buildingId: bt.id, roomId: null, category: "cleaning", title: "Vệ sinh bể nước mái", content: "Đã súc rửa bể nước 2 khối.", severity: "low", status: null, cost: 800_000, occurredAt: new Date("2026-11-05T09:00:00+07:00"), createdBy: tech.id },
    { buildingId: bt.id, roomId: roomOf("BT01", "201").id, category: "inspection", title: "Kiểm tra phòng trước khi khách vào", content: "Tình trạng tốt, nội thất đầy đủ.", severity: "low", status: null, occurredAt: new Date("2026-11-20T16:00:00+07:00"), createdBy: mgrAP.id },
    { buildingId: td.id, roomId: null, category: "safety", title: "Kiểm tra PCCC tháng 11", content: "Thiếu 1 bình chữa cháy tầng 2 — cần bổ sung.", severity: "high", status: "open", occurredAt: new Date("2026-11-18T09:30:00+07:00"), createdBy: admin.id },
    { buildingId: td.id, roomId: null, category: "note", title: "Thông báo cắt nước", content: "Cắt nước 8h–12h ngày 30/11 để bảo trì bơm.", severity: "normal", status: null, occurredAt: new Date("2026-11-25T08:00:00+07:00"), createdBy: admin.id },
  ]);

  // ===== Giai đoạn 2: chính sách sale của tòa, nguồn nhà ngoài, khách tiềm năng =====
  const stats2 = await seedSalesDemo(db, { blds, mgrAP, sales1, sales2, admin });
  const { seedInvestmentDemo } = await import("../src/modules/investment/seed");
  await seedInvestmentDemo(db, { adminId: admin.id, investorId: ap.id });

  console.log(`✔ Seed xong: 2 CĐT · ${blds.length} tòa · ${roomCount} phòng · ${contractCount} hợp đồng · ${invoiceCount} hóa đơn`);
  console.log(`  Sale: ${stats2.partners} đối tác nguồn ngoài · ${stats2.listings} tin · ${stats2.leads} khách tiềm năng`);
  console.log("  Đăng nhập: admin@demo.vn / demo1234");
}




// =====================================================================================
// GIAI ĐOẠN 2 — Sale phòng & nguồn nhà ngoài (tên đối tác, địa chỉ, SĐT đều GIẢ LẬP)
// =====================================================================================
/** Chính sách sale (bảng hàng) GIẢ LẬP cho 3 tòa demo — kiểu bảng chính sách nhóm Zalo. */
function demoSalesPolicy(code: string): s.SalesPolicy | null {
  if (code === "TD01") {
    return {
      fees: [
        { label: "Điện", price: "3.500đ/kWh" }, { label: "Nước", price: "20.000đ/m³" },
        { label: "Xe máy", price: "Miễn phí 1 xe" }, { label: "Wifi + rác", price: "100.000đ/phòng" },
      ],
      amenities: ["Wi-Fi chung", "Camera an ninh", "Máy giặt chung", "Sân phơi"],
      furniture: ["Máy lạnh", "Kệ bếp", "Giường", "Tủ quần áo"],
      deposit: "Cọc 1 tháng tiền phòng · giữ phòng tối thiểu 1.000.000đ trong 3 ngày",
      occupancy: "Tối đa 3 người/phòng · 2 xe/phòng",
      rules: ["Không nuôi thú cưng", "Không nấu bếp gas", "Ưu tiên sinh viên"],
      commissionTiers: [{ term: "6 tháng", pct: 30 }, { term: "12 tháng", pct: 50 }],
      note: "Khách hủy cọc: chủ nhà giữ cọc, sale không nhận hoa hồng.",
    };
  }
  if (code === "GV01" || code === "BT01") {
    return {
      fees: [
        { label: "Điện", price: code === "BT01" ? "4.000đ/kWh" : "3.800đ/kWh" },
        { label: "Nước", price: code === "BT01" ? "120.000đ/người" : "100.000đ/người" },
        { label: "Xe máy", price: code === "BT01" ? "120.000đ/chiếc" : "100.000đ/chiếc" },
        { label: "Wifi, rác, vệ sinh chung", price: code === "BT01" ? "200.000đ/phòng" : "150.000đ/phòng" },
        { label: "Giặt chung", price: "50.000đ/người" },
      ],
      amenities: ["Thang máy", "Máy giặt chung", "Camera an ninh", "Wi-Fi chung", "Khóa vân tay"],
      furniture: ["Máy lạnh", "Kệ bếp", "Kệ nhà tắm", "Máy nước nóng", "Tủ quần áo", "Thêm tủ lạnh +200k/tháng"],
      deposit: "Cọc giữ phòng tối thiểu 2.000.000đ, bổ sung đủ sau 3 ngày · cọc ký quỹ 1 tháng tiền phòng",
      occupancy: "Tối đa 3 người/phòng · 2 xe/phòng",
      rules: ["Không nuôi thú cưng", "Không nấu bếp gas", "Khoan đục phải xin quản lý"],
      commissionTiers: [{ term: "6 tháng", pct: 50 }, { term: "12 tháng", pct: 80 }],
      note: "Khách hủy cọc: trừ tiền những ngày giữ phòng, còn lại chia 50/50 chủ nhà & sale.",
    };
  }
  return null;
}

async function seedSalesDemo(
  db: DB,
  ctx: { blds: { id: string; code: string }[]; mgrAP: { id: string }; sales1: { id: string }; sales2: { id: string }; admin: { id: string } },
) {
  const { eq } = await import("drizzle-orm");
  for (const b of ctx.blds) {
    await db.update(s.buildings).set({
      salesCommissionPct: b.code === "TD01" ? 40 : 50,
      salesNote: b.code === "TD01"
        ? "Cọc 1 tháng · ưu tiên sinh viên · không nuôi thú cưng"
        : "Cọc 1 tháng · HĐ tối thiểu 6 tháng · xem phòng 8h–21h, gọi quản lý trước 30 phút",
      salesPolicy: demoSalesPolicy(b.code),
    }).where(eq(s.buildings.id, b.id));
  }

  const partnerDefs = [
    { name: "Nhà Xinh Bình Thạnh (demo)", contactName: "Chị Hạnh", phone: "0900123001", defaultCommissionText: "40–80% tháng đầu", defaultCommissionPct: 40, policyNote: "Cọc 1 tháng · không xe điện · khách bỏ cọc không chia hoa hồng" },
    { name: "Chuỗi CHDV Sông Xanh (demo)", contactName: "Anh Tùng", phone: "0900123002", defaultCommissionText: "50% tháng đầu", defaultCommissionPct: 50, policyNote: "HĐ 12 tháng giảm 5% · nhận người nước ngoài" },
    { name: "Môi giới Phú Nhuận (demo)", contactName: "Chị Mai", phone: "0900123003", defaultCommissionText: "30% tháng đầu", defaultCommissionPct: 30, policyNote: "Báo trước 1 ngày để lấy chìa khóa" },
  ];
  const partners = await db.insert(s.externalPartners).values(partnerDefs.map((p) => ({ ...p, createdBy: ctx.admin.id }))).returning();

  type L = { p: number; code: string; addr: string; d: string; ward?: string; zone?: string; type: string; area: number; price: number; feat: Record<string, string>; avail?: string | null; status?: s.ListingStatus };
  const L: L[] = [
    { p: 0, code: "501", addr: "12/3 Xô Viết Nghệ Tĩnh", d: "Bình Thạnh", ward: "Phường Thạnh Mỹ Tây", type: "studio", area: 22, price: 3_800_000, feat: { window: "troi", furniture: "full", pet: "khong", ev: "khong" }, avail: "2026-12-01" },
    { p: 0, code: "G03", addr: "12/3 Xô Viết Nghệ Tĩnh", d: "Bình Thạnh", ward: "Phường Thạnh Mỹ Tây", type: "studio", area: 20, price: 3_800_000, feat: { window: "khong", furniture: "full", pet: "khong" }, avail: "2026-12-01" },
    { p: 0, code: "201", addr: "12/3 Xô Viết Nghệ Tĩnh", d: "Bình Thạnh", ward: "Phường Thạnh Mỹ Tây", type: "duplex", area: 30, price: 4_800_000, feat: { window: "troi", furniture: "full", balcony: "khong" }, avail: "2026-12-01" },
    { p: 0, code: "G01", addr: "47 Bùi Đình Túy", d: "Bình Thạnh", ward: "Phường Bình Thạnh", type: "studio", area: 24, price: 5_000_000, feat: { window: "troi", furniture: "full", pet: "co" } },
    { p: 0, code: "303", addr: "534 Điện Biên Phủ", d: "Bình Thạnh", ward: "Phường Thạnh Mỹ Tây", type: "duplex", area: 32, price: 5_000_000, feat: { window: "troi", furniture: "full" } },
    { p: 0, code: "302", addr: "88 Diên Hồng", d: "Bình Thạnh", ward: "Phường Bình Thạnh", type: "1pn", area: 35, price: 6_000_000, feat: { window: "troi", balcony: "co", furniture: "full" } },
    { p: 0, code: "401", addr: "47 Bùi Đình Túy", d: "Bình Thạnh", ward: "Phường Bình Thạnh", type: "2pn", area: 50, price: 8_000_000, feat: { window: "troi", balcony: "co", furniture: "full", pet: "co" }, avail: "2026-12-01" },
    { p: 1, code: "106", addr: "1269 Văn Tiến Dũng", d: "Bình Chánh", ward: "Xã Bình Hưng", type: "1pn", area: 23, price: 5_800_000, feat: { window: "troi", furniture: "full", foreigner: "co" } },
    { p: 1, code: "208", addr: "1269 Văn Tiến Dũng", d: "Bình Chánh", ward: "Xã Bình Hưng", type: "studio", area: 18, price: 4_200_000, feat: { window: "troi", furniture: "full" } },
    { p: 1, code: "G02", addr: "35 Võ Văn Tần", d: "Quận 3", ward: "Phường Xuân Hòa", type: "1pn", area: 40, price: 9_500_000, feat: { window: "troi", furniture: "full", foreigner: "co", washer: "rieng" } },
    { p: 1, code: "502", addr: "35 Võ Văn Tần", d: "Quận 3", ward: "Phường Xuân Hòa", type: "1pn", area: 35, price: 10_000_000, feat: { window: "troi", balcony: "co", furniture: "full", foreigner: "co" }, avail: "2026-12-08" },
    { p: 1, code: "401", addr: "35 Võ Văn Tần", d: "Quận 3", ward: "Phường Xuân Hòa", type: "1pn", area: 40, price: 10_500_000, feat: { window: "troi", furniture: "full", foreigner: "co" } },
    { p: 1, code: "305", addr: "21 Nguyễn Trọng Tuyển", d: "Tân Bình", ward: "Phường Tân Sơn Hòa", type: "studio", area: 25, price: 5_500_000, feat: { window: "troi", furniture: "full", washer: "rieng" } },
    { p: 1, code: "702", addr: "21 Nguyễn Trọng Tuyển", d: "Tân Bình", ward: "Phường Tân Sơn Hòa", type: "duplex", area: 35, price: 6_800_000, feat: { window: "troi", furniture: "full", pet: "co" } },
    { p: 2, code: "102", addr: "108 Võ Duy Ninh", d: "Bình Thạnh", ward: "Phường Thạnh Mỹ Tây", type: "studio", area: 15, price: 6_500_000, feat: { window: "khong", furniture: "full" } },
    { p: 2, code: "3A", addr: "77 Phan Xích Long", d: "Phú Nhuận", ward: "Phường Cầu Kiệu", type: "studio", area: 28, price: 6_200_000, feat: { window: "troi", furniture: "full", pet: "co" } },
    { p: 2, code: "4B", addr: "77 Phan Xích Long", d: "Phú Nhuận", ward: "Phường Cầu Kiệu", type: "1pn", area: 38, price: 7_800_000, feat: { window: "troi", balcony: "co", furniture: "full" }, avail: "2026-12-15" },
    { p: 2, code: "201", addr: "15 Huỳnh Văn Bánh", d: "Phú Nhuận", ward: "Phường Phú Nhuận", type: "studio", area: 22, price: 5_200_000, feat: { window: "gieng_troi", furniture: "co_ban" } },
    { p: 2, code: "P5", addr: "9 Nguyễn Văn Bảo", d: "Gò Vấp", ward: "Phường Hạnh Thông", zone: "Gò Vấp – quanh ĐH Công nghiệp", type: "phong_tro", area: 16, price: 3_200_000, feat: { window: "troi", furniture: "co_ban", pet: "khong" } },
    { p: 2, code: "P8", addr: "9 Nguyễn Văn Bảo", d: "Gò Vấp", ward: "Phường Hạnh Thông", zone: "Gò Vấp – quanh ĐH Công nghiệp", type: "phong_tro", area: 18, price: 3_500_000, feat: { window: "troi", furniture: "co_ban" } },
    { p: 2, code: "301", addr: "120 Quang Trung", d: "Gò Vấp", ward: "Phường Gò Vấp", zone: "Gò Vấp – quanh ĐH Công nghiệp", type: "studio", area: 24, price: 4_600_000, feat: { window: "troi", furniture: "full" } },
    { p: 2, code: "A2", addr: "18 Đường số 6", d: "Thủ Đức", ward: "Phường Linh Xuân", zone: "Thủ Đức – Làng Đại học", type: "phong_tro", area: 18, price: 2_900_000, feat: { window: "troi", furniture: "co_ban" } },
    { p: 2, code: "B4", addr: "18 Đường số 6", d: "Thủ Đức", ward: "Phường Linh Xuân", zone: "Thủ Đức – Làng Đại học", type: "phong_tro", area: 20, price: 3_100_000, feat: { window: "troi", furniture: "co_ban" }, status: "rented" },
    { p: 1, code: "105", addr: "1269 Văn Tiến Dũng", d: "Bình Chánh", ward: "Xã Bình Hưng", type: "1pn", area: 24, price: 5_600_000, feat: { window: "troi", furniture: "full" }, status: "rented" },
  ];
  const fold = (x: string) => x.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const listings = await db.insert(s.externalListings).values(L.map((l) => ({
    partnerId: partners[l.p].id,
    dedupeKey: `${fold(l.addr)}#${fold(l.code)}`,
    externalCode: l.code,
    buildingName: `${l.addr}`,
    address: `${l.addr}, ${l.ward ?? ""}, ${l.d}`.replace(", ,", ","),
    wardNew: l.ward ?? null,
    districtOld: l.d,
    marketZone: l.zone ?? null,
    propertyType: l.type === "phong_tro" ? "nha_tro" : "chdv",
    roomType: l.type,
    areaM2: l.area,
    price: l.price,
    depositMonths: 1,
    serviceFeeNote: "Điện 4.000đ/kWh · nước 100k/người · wifi 100k/phòng · xe 100k/chiếc",
    status: l.status ?? (l.avail ? "soon" : "available"),
    availableFrom: l.avail ?? null,
    features: l.feat,
    createdBy: ctx.admin.id,
  }))).returning();

  const roomsAll = await db.select().from(s.rooms);
  const vacant = roomsAll.filter((r) => r.status === "vacant" || r.status === "notice");

  const leadDefs = [
    { fullName: "Phạm Minh Khoa", phone: "0900456001", source: "facebook", segment: "di_lam", budgetMin: 4_000_000, budgetMax: 5_000_000, desiredAreas: ["Bình Thạnh", "Phú Nhuận"], roomTypes: ["studio"], workplace: "Pico Plaza", moveInDate: "2026-12-05", occupants: 1, vehicles: 1, needs: { mustHave: { window: "troi" } }, stage: "contacted", owner: ctx.sales1.id },
    { fullName: "Lê Thảo Vy", phone: "0900456002", source: "tiktok", segment: "cap_doi", budgetMin: 5_000_000, budgetMax: 6_500_000, desiredAreas: ["Bình Thạnh"], roomTypes: ["1pn", "duplex"], workplace: "Landmark 81", moveInDate: "2026-12-10", occupants: 2, vehicles: 2, needs: { mustHave: { furniture: "full" }, niceToHave: { balcony: "co" } }, stage: "viewing", owner: ctx.sales1.id },
    { fullName: "Nguyễn Hoàng Long", phone: "0900456003", source: "zalo", segment: "sinh_vien", budgetMin: 2_500_000, budgetMax: 3_500_000, desiredAreas: ["Thủ Đức", "Gò Vấp"], roomTypes: ["phong_tro"], workplace: "Làng ĐH Thủ Đức", moveInDate: "2026-12-01", occupants: 2, vehicles: 2, needs: {}, stage: "new", owner: ctx.sales2.id },
    { fullName: "Trần Quốc Bảo", phone: "0900456004", source: "ctv", segment: "nuoc_ngoai", budgetMin: 8_000_000, budgetMax: 11_000_000, desiredAreas: ["Quận 3", "Bình Thạnh"], roomTypes: ["1pn"], workplace: "Quận 1", moveInDate: "2026-12-15", occupants: 1, vehicles: 0, needs: { mustHave: { foreigner: "co", furniture: "full" } }, stage: "negotiating", owner: ctx.sales2.id },
    { fullName: "Đỗ Ngọc Hân", phone: "0900456005", source: "gioi_thieu", segment: "di_lam", budgetMin: 4_500_000, budgetMax: 5_500_000, desiredAreas: ["Gò Vấp"], roomTypes: ["studio", "1pn"], workplace: "Etown Cộng Hòa", moveInDate: "2026-12-01", occupants: 1, vehicles: 1, needs: { mustHave: { pet: "co" } }, stage: "new", owner: null },
    { fullName: "Võ Thanh Tâm", phone: "0900456006", source: "facebook", segment: "di_lam", budgetMin: 5_000_000, budgetMax: 6_000_000, desiredAreas: ["Bình Thạnh"], roomTypes: ["studio", "duplex"], workplace: "Văn Thánh", moveInDate: "2026-11-20", occupants: 1, vehicles: 1, needs: {}, stage: "won", owner: ctx.sales1.id },
    { fullName: "Bùi Gia Huy", phone: "0900456007", source: "website", segment: "gia_dinh", budgetMin: 7_000_000, budgetMax: 9_000_000, desiredAreas: ["Phú Nhuận", "Tân Bình"], roomTypes: ["2pn", "1pn"], workplace: "Sân bay Tân Sơn Nhất", moveInDate: "2027-01-05", occupants: 3, vehicles: 2, needs: { mustHave: { window: "troi" } }, stage: "contacted", owner: ctx.sales2.id },
    { fullName: "Hồ Mỹ Linh", phone: "0900456008", source: "tiktok", segment: "di_lam", budgetMin: 3_500_000, budgetMax: 4_500_000, desiredAreas: ["Gò Vấp", "Bình Thạnh"], roomTypes: ["studio"], workplace: "ĐH Công nghiệp TP.HCM", moveInDate: "2026-12-03", occupants: 1, vehicles: 1, needs: {}, stage: "lost", owner: ctx.sales1.id, lostReason: "da_thue_noi_khac" },
  ];
  const now = Date.now();
  const leadRows = [];
  for (const [i, d] of leadDefs.entries()) {
    const { owner, lostReason, ...rest } = d as typeof d & { lostReason?: string };
    const [lead] = await db.insert(s.leads).values({
      ...rest, needs: rest.needs as { mustHave?: Record<string, string>; niceToHave?: Record<string, string> },
      stage: rest.stage as s.LeadStage, phoneNormalized: rest.phone, ownerId: owner, ownedSince: owner ? new Date(now - (i + 1) * 86400000) : null,
      lostReason: lostReason ?? null, lastActivityAt: new Date(now - i * 3600000 * 7), createdBy: owner ?? ctx.admin.id,
      createdAt: new Date(now - (i + 2) * 86400000),
    }).returning();
    leadRows.push(lead);
    await db.insert(s.leadActivities).values({ leadId: lead.id, type: "note", content: `Khách hỏi qua ${rest.source}: cần ${rest.roomTypes.join("/")} khu ${rest.desiredAreas.join(", ")}, ngân sách ${(rest.budgetMax / 1e6).toFixed(1)}tr`, userId: owner ?? ctx.admin.id, createdAt: new Date(now - (i + 2) * 86400000) });
  }

  // Lịch xem + phản hồi
  const vy = leadRows[1], bao = leadRows[3], tam = leadRows[5];
  const bt = listings.find((l) => l.externalCode === "302")!;
  const q3 = listings.find((l) => l.externalCode === "G02")!;
  await db.insert(s.viewings).values([
    { leadId: vy.id, itemType: "listing", listingId: bt.id, scheduledAt: new Date(now - 86400000), salesId: ctx.sales1.id, status: "done", outcome: "considering", rejectReasons: ["gia"], feedback: "Thích ban công, chê giá hơi cao so với ngân sách" },
    { leadId: vy.id, itemType: "listing", listingId: listings.find((l) => l.externalCode === "303")!.id, scheduledAt: new Date(now + 86400000), salesId: ctx.sales1.id, status: "scheduled" },
    { leadId: bao.id, itemType: "listing", listingId: q3.id, scheduledAt: new Date(now - 2 * 86400000), salesId: ctx.sales2.id, status: "done", outcome: "interested", feedback: "Rất thích, đang xin công ty duyệt ngân sách" },
  ]);
  // Giữ chỗ cho khách Bảo
  await db.insert(s.roomHolds).values({ itemType: "listing", listingId: q3.id, leadId: bao.id, salesId: ctx.sales2.id, expiresAt: new Date(now + 2 * 3600000), note: "Khách hẹn chuyển cọc chiều nay" });
  // Chốt phòng: khách Tâm thuê 1 phòng nội bộ còn trống ở BT01 (đã cọc, chờ ký HĐ) + 1 deal nguồn ngoài tháng trước
  const btRoom = vacant.find((r) => r.buildingId === ctx.blds[1].id) ?? vacant[0];
  if (btRoom) {
    await db.insert(s.deals).values({
      leadId: tam.id, itemType: "room", roomId: btRoom.id, buildingId: btRoom.buildingId, status: "deposited",
      rentAmount: btRoom.listPrice, depositAmount: btRoom.listPrice, depositReceivedBy: "Công ty", termMonths: 12, moveInDate: "2026-12-01",
      commissionPct: 50, commissionAmount: Math.round(btRoom.listPrice * 0.5), salesShareAmount: Math.round(btRoom.listPrice * 0.5 * 0.6),
      salesId: ctx.sales1.id, closedAt: "2026-11-26", createdBy: ctx.sales1.id,
    });
    // Đã nhận cọc → phòng chuyển "Đã cọc / giữ chỗ"
    await db.update(s.rooms).set({ status: "reserved", availableFrom: null }).where(eq(s.rooms.id, btRoom.id));
  }
  const g01 = listings.find((l) => l.externalCode === "G01")!;
  await db.insert(s.deals).values({
    leadId: leadRows[7].id, itemType: "listing", listingId: g01.id, partnerId: g01.partnerId, status: "signed",
    rentAmount: 5_000_000, depositAmount: 5_000_000, depositReceivedBy: "Đối tác", termMonths: 12, moveInDate: "2026-11-01",
    commissionPct: 60, commissionAmount: 3_000_000, commissionReceived: 3_000_000, commissionStatus: "received", salesShareAmount: 1_800_000,
    salesId: ctx.sales1.id, closedAt: "2026-10-28", createdBy: ctx.sales1.id, note: "Deal mẫu tháng 10 (khách cũ đã thuê nơi khác lần này)",
  });

  return { partners: partners.length, listings: listings.length, leads: leadRows.length };
}


/**
 * Bổ sung dữ liệu demo cho các module ra sau (Sale, Nguồn ngoài, Đầu tư) trên CSDL đã có sẵn dữ liệu giai đoạn 1.
 * An toàn khi chạy nhiều lần: chỉ thêm khi bảng tương ứng còn trống / mã dự án chưa có.
 */
async function seedNewModulesIfMissing(db: DB) {
  const { eq } = await import("drizzle-orm");
  const byEmail = async (email: string) => (await db.select().from(s.users).where(eq(s.users.email, email)).limit(1))[0];
  const admin = await byEmail("admin@demo.vn");
  const mgrAP = await byEmail("quanly.anphat@demo.vn");
  const sales1 = await byEmail("sales@demo.vn");
  const [ap] = await db.select().from(s.investors).where(eq(s.investors.code, "AP")).limit(1);
  if (!admin || !mgrAP || !sales1 || !ap) {
    console.log("CSDL có dữ liệu riêng (không phải bộ demo) — bỏ qua seed.");
    return;
  }
  // Vai Chủ nhà (bổ sung 11/2026)
  if (!(await byEmail("chunha.binhminh@demo.vn"))) {
    const [bm] = await db.select().from(s.investors).where(eq(s.investors.code, "BM")).limit(1);
    if (bm) {
      const [owner] = await db.insert(s.users).values({ email: "chunha.binhminh@demo.vn", name: "Cô Minh (Chủ nhà)", role: "owner", passwordHash: sales1.passwordHash, phone: "0900400500" }).returning();
      await db.insert(s.userScopes).values({ userId: owner.id, investorId: bm.id });
      console.log("+ Bổ sung tài khoản demo Chủ nhà.");
    }
  }
  let sales2 = await byEmail("sales2@demo.vn");
  if (!sales2) {
    [sales2] = await db.insert(s.users).values({ email: "sales2@demo.vn", name: "Trần Thu Sương", role: "sales", passwordHash: sales1.passwordHash, phone: "0900200300" }).returning();
    const scopes = await db.select().from(s.userScopes).where(eq(s.userScopes.userId, sales1.id));
    for (const sc of scopes) await db.insert(s.userScopes).values({ userId: sales2.id, investorId: sc.investorId, buildingId: sc.buildingId });
  }
  const partners = await db.select().from(s.externalPartners).limit(1);
  if (!partners.length) {
    const blds = await db.select().from(s.buildings);
    const st = await seedSalesDemo(db, { blds, mgrAP, sales1, sales2, admin });
    console.log(`✔ Bổ sung demo Sale: ${st.partners} đối tác · ${st.listings} tin · ${st.leads} khách tiềm năng`);
  } else {
    console.log("· Dữ liệu Sale/Nguồn ngoài đã có — bỏ qua.");
  }
  // Bảng hàng (bổ sung 11/2026): tòa demo chưa có chính sách sale → điền chính sách giả lập
  for (const b of await db.select({ id: s.buildings.id, code: s.buildings.code, policy: s.buildings.salesPolicy }).from(s.buildings)) {
    const policy = demoSalesPolicy(b.code);
    if (policy && !b.policy) {
      await db.update(s.buildings).set({ salesPolicy: policy }).where(eq(s.buildings.id, b.id));
      console.log(`+ Bổ sung chính sách sale demo cho tòa ${b.code}.`);
    }
  }
  const { seedInvestmentDemo } = await import("../src/modules/investment/seed");
  await seedInvestmentDemo(db, { adminId: admin.id, investorId: ap.id });
  console.log("✔ Dữ liệu demo Kế hoạch đầu tư đã sẵn sàng.");
}
