/**
 * Logic thuần của module Quản trị (không phụ thuộc server/CSDL) — test được độc lập.
 * Gồm: nhãn quyền, mô tả vai trò, schema form, luật phạm vi theo vai trò, chống leo thang quyền, sinh mật khẩu.
 */
import { randomInt } from "node:crypto";
import { z } from "zod";
import { ROLES, type Role } from "@/db/schema/core";
import { ROLE_LABELS, ROLE_PERMISSIONS, type Permission } from "@/core/permissions";
import { ROLE_TONE, type Tone } from "@/core/labels";

// ───────────────────────── Nhãn quyền & vai trò ─────────────────────────

export const PERMISSION_LABELS: Record<Permission, string> = {
  "building.view": "Xem tòa nhà",
  "building.create": "Tạo tòa nhà mới",
  "building.manage": "Sửa thông tin & cấu hình tòa",
  "room.view": "Xem phòng & sơ đồ phòng",
  "room.manage": "Thêm/sửa phòng, đổi trạng thái",
  "tenant.view": "Xem khách thuê",
  "tenant.view_sensitive": "Xem SĐT, CCCD, địa chỉ của khách",
  "tenant.manage": "Thêm/sửa hồ sơ khách thuê",
  "contract.view": "Xem hợp đồng",
  "contract.manage": "Lập/gia hạn/thanh lý hợp đồng, xử lý cọc",
  "service.manage": "Cấu hình bảng giá dịch vụ",
  "reading.record": "Ghi chỉ số điện nước",
  "invoice.view": "Xem hóa đơn",
  "invoice.manage": "Lập/phát hành/hủy hóa đơn",
  "payment.record": "Ghi nhận thu tiền",
  "logbook.view": "Xem nhật ký tòa/phòng",
  "logbook.write": "Ghi nhật ký, báo sự cố",
  "logbook.resolve": "Xử lý/đóng sự cố",
  "user.manage": "Quản lý tài khoản, phân quyền & nhật ký kiểm toán",
  "investor.manage": "Quản lý chủ đầu tư",
  "sales.view": "Xem kho phòng bán (nội bộ + nguồn ngoài)",
  "lead.manage": "Tạo/chăm sóc khách tiềm năng, gửi phòng, hẹn xem, giữ chỗ",
  "lead.view_all": "Xem & phân công khách của mọi sale",
  "deal.view": "Xem chốt phòng & hoa hồng",
  "deal.manage": "Ghi nhận chốt phòng, cập nhật hoa hồng",
  "source.manage": "Quản lý đối tác & nhập nguồn nhà ngoài",
  "market.view": "Xem dữ liệu giá thị trường",
  "investment.view": "Xem kế hoạch đầu tư",
  "investment.manage": "Lập/sửa kế hoạch đầu tư",
};

/** Nhóm quyền để hiển thị ma trận cho dễ đọc. Mỗi quyền thuộc đúng 1 nhóm (có test). */
export const PERMISSION_GROUPS: { label: string; permissions: Permission[] }[] = [
  { label: "Tòa nhà & phòng", permissions: ["building.view", "building.create", "building.manage", "room.view", "room.manage"] },
  { label: "Khách thuê & hợp đồng", permissions: ["tenant.view", "tenant.view_sensitive", "tenant.manage", "contract.view", "contract.manage"] },
  { label: "Dịch vụ, chỉ số & hóa đơn", permissions: ["service.manage", "reading.record", "invoice.view", "invoice.manage", "payment.record"] },
  { label: "Nhật ký vận hành", permissions: ["logbook.view", "logbook.write", "logbook.resolve"] },
  { label: "Sale phòng & nguồn nhà", permissions: ["sales.view", "lead.manage", "lead.view_all", "deal.view", "deal.manage", "source.manage", "market.view"] },
  { label: "Kế hoạch đầu tư", permissions: ["investment.view", "investment.manage"] },
  { label: "Quản trị", permissions: ["user.manage", "investor.manage"] },
];

/** Mô tả ngắn quyền của từng vai trò (hiện khi chọn vai trò). */
export const ROLE_DESCRIPTIONS: Record<Role, string> = {
  admin: "Toàn quyền trên mọi chủ đầu tư và tòa nhà; quản lý tài khoản, phân quyền, chủ đầu tư.",
  owner: "Chủ nhà: xem phòng trống, báo & xử lý hư hỏng, nhận khách vào/ra, ghi chỉ số, lập bill và thu tiền hàng tháng — chỉ trong tòa của mình. Không thấy sale, nguồn ngoài, đầu tư.",
  investor: "Nhà đầu tư: lập & theo dõi kế hoạch đầu tư (chi phí, hoàn vốn, dòng tiền), so kế hoạch với thực tế vận hành; xem giá thị trường. Chỉ XEM số liệu vận hành, không sửa.",
  manager: "Vận hành tòa: phòng, khách thuê, hợp đồng & cọc, chỉ số, hóa đơn, thu tiền, nhật ký sự cố; quản lý đội sale, nguồn nhà ngoài; xem kế hoạch đầu tư.",
  accountant: "Lập/phát hành hóa đơn, ghi nhận thu tiền; xem khách thuê (kể cả thông tin nhạy cảm), hợp đồng, chốt phòng & hoa hồng.",
  technician: "Ghi chỉ số điện nước; ghi và xử lý nhật ký sự cố, bảo trì.",
  sales: "Bán phòng: kho phòng nội bộ + nguồn ngoài, khách tiềm năng của mình, gửi phòng, hẹn xem, giữ chỗ, chốt & hoa hồng; không thấy thông tin nhạy cảm của khách thuê.",
};

/** 1 dòng mô tả vai trò (thẻ chọn vai trò khi cấp tài khoản). */
export const ROLE_SHORT: Record<Role, string> = {
  owner: "Phòng trống, hư hỏng, khách vào/ra, bill hàng tháng",
  sales: "Phòng trống ở đâu, giá, chính sách & hoa hồng",
  investor: "Dự án đầu tư, chi phí, hoàn vốn, dòng tiền",
  manager: "Vận hành tòa & điều phối đội sale",
  accountant: "Lập bill, thu tiền, công nợ",
  technician: "Sự cố cần sửa, ghi chỉ số điện nước",
  admin: "Toàn quyền, cấp tài khoản",
};

/** Thứ tự hiển thị thẻ vai trò: 4 vai chính trước, nhân sự nội bộ sau, admin cuối. */
export const ROLE_ORDER: Role[] = ["owner", "sales", "investor", "manager", "accountant", "technician", "admin"];

/** Nhãn hành động trong nhật ký kiểm toán (không có → hiển thị mã gốc). */
export const AUDIT_ACTION_LABELS: Record<string, string> = {
  "user.create": "Tạo tài khoản",
  "user.update": "Sửa thông tin tài khoản",
  "user.role_change": "Đổi vai trò",
  "user.scope_change": "Đổi phạm vi dữ liệu",
  "user.password_reset": "Đặt lại mật khẩu",
  "user.lock": "Khóa tài khoản",
  "user.unlock": "Mở khóa tài khoản",
  "user.sessions_revoke": "Thu hồi phiên đăng nhập",
  "user.change_own_password": "Tự đổi mật khẩu",
  "investor.create": "Tạo chủ đầu tư",
  "investor.update": "Sửa chủ đầu tư",
  "investor.archive": "Lưu trữ chủ đầu tư",
  "investor.restore": "Khôi phục chủ đầu tư",
  "invoice.issue": "Phát hành hóa đơn",
  "invoice.void": "Hủy hóa đơn",
  "payment.create": "Ghi phiếu thu",
  "contract.create": "Lập hợp đồng",
  "contract.end": "Thanh lý hợp đồng",
};

export const ENTITY_TYPE_LABELS: Record<string, string> = {
  user: "Người dùng",
  investor: "Chủ đầu tư",
  building: "Tòa nhà",
  room: "Phòng",
  tenant: "Khách thuê",
  contract: "Hợp đồng",
  invoice: "Hóa đơn",
  payment: "Phiếu thu",
  deposit: "Tiền cọc",
  service: "Dịch vụ",
  meter_reading: "Chỉ số đồng hồ",
  logbook_entry: "Nhật ký",
};

const ENTITY_ROUTES: Record<string, (id: string) => string> = {
  user: (id) => `/settings/users/${id}`,
  investor: (id) => `/settings/investors/${id}`,
  building: (id) => `/buildings/${id}`,
  room: (id) => `/rooms/${id}`,
  tenant: (id) => `/tenants/${id}`,
  contract: (id) => `/contracts/${id}`,
  invoice: (id) => `/invoices/${id}`,
  logbook_entry: (id) => `/logbook/${id}`,
};

/** Link tới đối tượng của bản ghi kiểm toán (nếu có trang tương ứng). */
export function auditEntityHref(entityType: string, entityId: string | null): string | null {
  if (!entityId || !isUuid(entityId)) return null;
  return ENTITY_ROUTES[entityType]?.(entityId) ?? null;
}

// ───────────────────────── Tiện ích ─────────────────────────

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isUuid = (s: unknown): s is string => typeof s === "string" && UUID_RE.test(s);

const uniq = <T,>(arr: T[]) => [...new Set(arr)];
export const sameSet = (a: string[], b: string[]) => {
  const sa = new Set(a), sb = new Set(b);
  return sa.size === sb.size && [...sa].every((x) => sb.has(x));
};

/** searchParams có thể là mảng → lấy giá trị đầu. */
export const firstParam = (v: string | string[] | undefined): string | undefined => (Array.isArray(v) ? v[0] : v);

/** Escape ký tự đặc biệt của LIKE (%, _, \). */
export const escapeLike = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

// ───────────────────────── Mật khẩu ─────────────────────────

export const PASSWORD_MIN = 8;
export const PASSWORD_MAX = 72; // giới hạn của bcrypt

const PW_UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const PW_LOWER = "abcdefghijkmnpqrstuvwxyz";
const PW_DIGIT = "23456789";
const PW_ALL = PW_UPPER + PW_LOWER + PW_DIGIT;

/** Sinh mật khẩu ngẫu nhiên (CSPRNG), bỏ ký tự dễ nhầm (0/O, 1/l/I), luôn có chữ hoa, chữ thường, số. */
export function generatePassword(length = 12): string {
  const n = Math.max(length, PASSWORD_MIN);
  const chars = [
    PW_UPPER[randomInt(PW_UPPER.length)],
    PW_LOWER[randomInt(PW_LOWER.length)],
    PW_DIGIT[randomInt(PW_DIGIT.length)],
  ];
  while (chars.length < n) chars.push(PW_ALL[randomInt(PW_ALL.length)]);
  // Xáo trộn Fisher–Yates
  for (let i = chars.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [chars[i], chars[j]] = [chars[j], chars[i]];
  }
  return chars.join("");
}

// ───────────────────────── Phạm vi & chống leo thang quyền ─────────────────────────

export type ScopeIds = { investorIds: string[]; buildingIds: string[] };

export const SCOPE_REQUIRED_MSG = "Cần chọn ít nhất 1 chủ đầu tư hoặc tòa nhà";
export const INVESTOR_ROLE_SCOPE_MSG = "Vai trò Nhà đầu tư chỉ được gán phạm vi theo chủ đầu tư, không chọn tòa lẻ.";

/** Luật phạm vi theo vai trò. Trả về thông báo lỗi hoặc null nếu hợp lệ. */
export function scopeRuleError(role: Role, scope: ScopeIds): string | null {
  if (role === "admin") return null; // admin thấy tất cả, không cần phạm vi
  if (role === "investor" && scope.buildingIds.length > 0) return INVESTOR_ROLE_SCOPE_MSG;
  if (scope.investorIds.length === 0 && scope.buildingIds.length === 0) return SCOPE_REQUIRED_MSG;
  return null;
}

/**
 * Chuẩn hóa phạm vi: admin → rỗng; bỏ trùng; bỏ tòa lẻ đã nằm trong CĐT được chọn.
 * buildingInvestor: building_id → investor_id.
 */
export function normalizeScope(role: Role, scope: ScopeIds, buildingInvestor: Map<string, string>): ScopeIds {
  if (role === "admin") return { investorIds: [], buildingIds: [] };
  const investorIds = uniq(scope.investorIds);
  const inv = new Set(investorIds);
  const buildingIds = uniq(scope.buildingIds).filter((b) => !inv.has(buildingInvestor.get(b) ?? ""));
  return { investorIds, buildingIds };
}

type Actor = { id: string; role: Role; scope: ScopeIds };
type Target = { role: Role } & ScopeIds;

const permsSubset = (role: Role, of: Role) => ROLE_PERMISSIONS[role].every((p) => ROLE_PERMISSIONS[of].includes(p));
const within = (ids: string[], allowed: string[] | "all") => allowed === "all" || ids.every((x) => allowed.includes(x));

/**
 * Người thao tác có được CẤP vai trò + phạm vi này không? (chống leo thang quyền)
 * Admin: được tất cả. Vai trò khác có user.manage (nếu lead cấp sau này): không cấp admin, không cấp vai trò
 * nhiều quyền hơn mình, không cấp phạm vi ngoài phạm vi của mình.
 */
export function grantError(actor: Actor, actorBuildingIds: string[] | "all", target: Target): string | null {
  if (actor.role === "admin") return null;
  if (target.role === "admin") return "Chỉ Quản trị hệ thống mới được cấp vai trò Quản trị hệ thống.";
  if (!permsSubset(target.role, actor.role)) return "Không thể cấp vai trò có nhiều quyền hơn vai trò của bạn.";
  if (!within(target.investorIds, actor.scope.investorIds) || !within(target.buildingIds, actorBuildingIds)) {
    return "Phạm vi được cấp vượt quá phạm vi dữ liệu của bạn.";
  }
  return null;
}

/** Người thao tác có được QUẢN LÝ (xem/sửa) tài khoản này không? */
export function canManageTarget(actor: Actor, actorBuildingIds: string[] | "all", target: Target & { id: string }): boolean {
  if (actor.role === "admin") return true;
  if (target.id === actor.id) return true; // tự xem mình; các thao tác tự hạ quyền/khóa bị chặn riêng
  if (target.role === "admin" || !permsSubset(target.role, actor.role)) return false;
  if (target.investorIds.length === 0 && target.buildingIds.length === 0) return false;
  return within(target.investorIds, actor.scope.investorIds) && within(target.buildingIds, actorBuildingIds);
}

/** Danh sách vai trò người thao tác được phép cấp (admin: tất cả). */
export function grantableRoles(actor: Actor): { value: Role; label: string; short: string; description: string; tone: Tone }[] {
  const order = [...ROLE_ORDER, ...ROLES.filter((r) => !ROLE_ORDER.includes(r))];
  return order
    .filter((r) => grantError(actor, "all", { role: r, investorIds: [], buildingIds: [] }) === null)
    .map((r) => ({ value: r, label: ROLE_LABELS[r], short: ROLE_SHORT[r], description: ROLE_DESCRIPTIONS[r], tone: ROLE_TONE[r] }));
}

/** Tóm tắt phạm vi để hiển thị: ["CĐT An Phát", "Tòa TD01"]. */
export function scopeSummary(
  role: Role,
  items: { investorName?: string | null; investorCode?: string | null; buildingCode?: string | null }[],
): string[] {
  if (role === "admin") return ["Toàn hệ thống"];
  const out: string[] = [];
  for (const it of items) {
    if (it.investorName || it.investorCode) {
      const name = it.investorName ?? it.investorCode ?? "";
      out.push(/^CĐT\b/i.test(name) ? name : `CĐT ${name}`);
    } else if (it.buildingCode) {
      out.push(`Tòa ${it.buildingCode}`);
    }
  }
  return out;
}

/** Dữ liệu JSON gọn để hiển thị 1 dòng (cắt bớt nếu dài). */
export function compactJson(data: unknown, max = 90): string {
  if (data === null || data === undefined) return "";
  const s = JSON.stringify(data);
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

// ───────────────────────── Schema form ─────────────────────────

/** Chuỗi rỗng → undefined (để field tùy chọn hợp lệ khi bỏ trống). */
const blankToUndef = (v: unknown) => (typeof v === "string" && v.trim() === "" ? undefined : v);
const optionalText = (max: number) =>
  z.preprocess(blankToUndef, z.string().trim().max(max, `Tối đa ${max} ký tự`).optional()).transform((v) => v ?? null);
const optionalPhone = z
  .preprocess(blankToUndef, z.string().trim().regex(/^[0-9+().\s-]{8,20}$/, "Số điện thoại không hợp lệ").optional())
  .transform((v) => (v ? v.replace(/\s+/g, " ") : null));
const optionalEmail = z
  .preprocess(blankToUndef, z.string().trim().max(254).email("Email không hợp lệ").optional())
  .transform((v) => (v ? v.toLowerCase() : null));
const idList = z
  .preprocess((v) => (v === undefined || v === null || v === "" ? [] : Array.isArray(v) ? v : [v]), z.array(z.string()))
  .refine((arr) => arr.every(isUuid), "Lựa chọn phạm vi không hợp lệ")
  .transform(uniq);
const boolField = z.preprocess(
  (v) => (typeof v === "string" ? ["1", "true", "on"].includes(v) : v),
  z.boolean({ error: "Chọn trạng thái" }),
);

const nameField = z.string({ error: "Nhập họ tên" }).trim().min(2, "Họ tên tối thiểu 2 ký tự").max(100, "Tối đa 100 ký tự");
const roleField = z.enum(ROLES, { error: "Chọn vai trò" });

const withScopeRule = <T extends { role: Role } & ScopeIds>(v: T, ctx: z.RefinementCtx) => {
  const err = scopeRuleError(v.role, v);
  if (err) ctx.addIssue({ code: "custom", path: ["scope"], message: err });
};

export const createUserSchema = z
  .object({
    name: nameField,
    email: z.string({ error: "Nhập email" }).trim().min(1, "Nhập email").max(254).email("Email không hợp lệ")
      .transform((v) => v.toLowerCase()),
    phone: optionalPhone,
    role: roleField,
    passwordMode: z.enum(["generate", "manual"]).default("generate"),
    password: z.string().optional(),
    investorIds: idList,
    buildingIds: idList,
  })
  .superRefine((v, ctx) => {
    if (v.passwordMode === "manual") {
      const pw = v.password ?? "";
      if (pw.length < PASSWORD_MIN) ctx.addIssue({ code: "custom", path: ["password"], message: `Mật khẩu tối thiểu ${PASSWORD_MIN} ký tự` });
      else if (new TextEncoder().encode(pw).length > PASSWORD_MAX) ctx.addIssue({ code: "custom", path: ["password"], message: `Mật khẩu tối đa ${PASSWORD_MAX} ký tự` });
    }
    withScopeRule(v, ctx);
  });
export type CreateUserInput = z.input<typeof createUserSchema>;

export const updateUserSchema = z
  .object({
    name: nameField,
    phone: optionalPhone,
    role: roleField,
    active: boolField,
    investorIds: idList,
    buildingIds: idList,
  })
  .superRefine(withScopeRule);
export type UpdateUserInput = z.input<typeof updateUserSchema>;

export const investorSchema = z.object({
  code: z
    .string({ error: "Nhập mã CĐT" })
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.string().regex(/^[A-Z0-9][A-Z0-9_-]{1,19}$/, "Mã 2–20 ký tự: chữ không dấu, số, - hoặc _")),
  name: z.string({ error: "Nhập tên CĐT" }).trim().min(2, "Tên tối thiểu 2 ký tự").max(150, "Tối đa 150 ký tự"),
  phone: optionalPhone,
  email: optionalEmail,
  note: optionalText(1000),
});
export type InvestorInput = z.input<typeof investorSchema>;
