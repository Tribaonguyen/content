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
    console.log("CSDL đã có dữ liệu — bỏ qua seed. (Chạy npm run db:reset để làm lại từ đầu)");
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
  await mkUser("sales@demo.vn", "Ngô Gia Bán", "sales", [{ investorId: ap.id }, { investorId: bm.id }]);
  await mkUser("cdt.anphat@demo.vn", "Ông An Phát", "investor", [{ investorId: ap.id }]);
  await mkUser("cdt.binhminh@demo.vn", "Bà Bình Minh", "investor", [{ investorId: bm.id }]);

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

  console.log(`✔ Seed xong: 2 CĐT · ${blds.length} tòa · ${roomCount} phòng · ${contractCount} hợp đồng · ${invoiceCount} hóa đơn`);
  console.log("  Đăng nhập: admin@demo.vn / demo1234");
}


