/**
 * MODULE KẾ HOẠCH ĐẦU TƯ — nghiệp vụ ghi (server-only). Mỗi hàm nhận (user, input), tự kiểm tra quyền thao tác
 * (investment.manage) + phạm vi dự án/CĐT/tòa, ghi audit → gọi trực tiếp được trong test.
 */
import "server-only";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { getDb } from "@/db";
import { buildings } from "@/db/schema/core";
import { INVESTMENT_MODELS, INVESTMENT_STATUSES, investmentExpenses, investmentProjects } from "@/db/schema/investment";
import { assertCan, type SessionUser } from "@/core/auth/session";
import { canAccessBuilding, canAccessInvestor } from "@/core/scope";
import { BusinessError, ForbiddenError, NotFoundError } from "@/core/errors";
import { writeAudit } from "@/core/audit";
import { pgErrorCode } from "@/core/action";
import { parseMoney, todayISO } from "@/core/format";
import { EXPENSE_CATEGORIES, InvestmentInputsSchema, computeInvestment, normalizeCapex, summarize } from "./model";
import { nextProjectCode } from "./logic";
import { getProject, isUuid } from "./queries";

const optText = (max: number) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() || undefined : v ?? undefined), z.string().max(max, `Tối đa ${max} ký tự`).optional());
const optUuid = (label: string) =>
  z.preprocess((v) => (typeof v === "string" ? v.trim() || undefined : v ?? undefined), z.string().refine(isUuid, `${label} không hợp lệ`).optional());

export const ProjectMetaSchema = z.object({
  name: z.string({ error: "Nhập tên dự án" }).trim().min(3, "Tên dự án tối thiểu 3 ký tự").max(200, "Tối đa 200 ký tự"),
  model: z.enum(INVESTMENT_MODELS, { error: "Chọn mô hình" }).default("master_lease"),
  status: z.enum(INVESTMENT_STATUSES, { error: "Trạng thái không hợp lệ" }).default("draft"),
  investorId: optUuid("Chủ đầu tư"),
  buildingId: optUuid("Tòa nhà"),
  address: optText(300),
  districtOld: optText(100),
  marketZone: optText(150),
  scaleNote: optText(500),
  note: optText(2000),
});
export type ProjectMetaInput = z.input<typeof ProjectMetaSchema>;

/** Lỗi validate thông số mô hình — giữ danh sách lỗi theo đường dẫn (inputs.lease.monthlyRentYear1...). */
export class InputsError extends BusinessError {
  constructor(public fieldErrors: Record<string, string>) {
    const first = Object.values(fieldErrors).slice(0, 3).join(" · ");
    super(`Thông số chưa hợp lệ: ${first}`);
    this.name = "InputsError";
  }
}

function parseModelInputs(raw: unknown) {
  const r = InvestmentInputsSchema.safeParse(raw);
  if (!r.success) {
    const fe: Record<string, string> = {};
    for (const i of r.error.issues) {
      const k = ["inputs", ...i.path].join(".");
      if (!fe[k]) fe[k] = i.message;
    }
    throw new InputsError(fe);
  }
  const inputs = r.data;
  inputs.capex.categories = normalizeCapex(inputs.capex.categories);
  return inputs;
}

/** Kiểm tra CĐT/tòa gắn với dự án nằm trong phạm vi + khớp nhau; tự điền CĐT theo tòa. */
async function resolveLinks(user: SessionUser, meta: { investorId?: string; buildingId?: string }) {
  let investorId = meta.investorId ?? null;
  const buildingId = meta.buildingId ?? null;
  if (buildingId) {
    if (!(await canAccessBuilding(user, buildingId))) throw new ForbiddenError("Bạn không có quyền với tòa nhà này.");
    const db = await getDb();
    const [b] = await db.select({ investorId: buildings.investorId }).from(buildings).where(eq(buildings.id, buildingId)).limit(1);
    if (!b) throw new NotFoundError("Không tìm thấy tòa nhà.");
    if (investorId && investorId !== b.investorId) throw new BusinessError("Tòa nhà không thuộc chủ đầu tư đã chọn.");
    investorId = b.investorId;
  }
  if (investorId && !(await canAccessInvestor(user, investorId))) throw new ForbiddenError("Bạn không có quyền với chủ đầu tư này.");
  return { investorId, buildingId };
}

async function loadManageable(user: SessionUser, id: string) {
  assertCan(user, "investment.manage");
  const row = await getProject(user, id);
  if (!row) throw new NotFoundError("Không tìm thấy dự án.");
  return row.project;
}

async function insertWithCode(values: Omit<typeof investmentProjects.$inferInsert, "code">): Promise<{ id: string; code: string }> {
  const db = await getDb();
  for (let attempt = 0; attempt < 5; attempt++) {
    const codes = await db.select({ code: investmentProjects.code }).from(investmentProjects);
    const code = nextProjectCode(codes.map((c) => c.code));
    try {
      const [row] = await db.insert(investmentProjects).values({ ...values, code }).returning({ id: investmentProjects.id, code: investmentProjects.code });
      return row;
    } catch (e) {
      if (pgErrorCode(e) !== "23505") throw e; // trùng mã do người khác vừa tạo → thử lại
    }
  }
  throw new BusinessError("Không tạo được mã dự án, vui lòng thử lại.");
}

/** Tạo mới (không có id) hoặc cập nhật dự án. Tính lại summary từ inputs. */
export async function saveProject(user: SessionUser, input: { id?: string; meta: Partial<Record<keyof ProjectMetaInput, unknown>>; inputs: unknown }): Promise<string> {
  assertCan(user, "investment.manage");
  const meta = ProjectMetaSchema.parse(input.meta);
  const inputs = parseModelInputs(input.inputs);
  const links = await resolveLinks(user, meta);
  const result = computeInvestment(inputs);
  const summary = summarize(result, inputs);
  const values = {
    name: meta.name, model: meta.model, status: meta.status,
    investorId: links.investorId, buildingId: links.buildingId,
    address: meta.address ?? null, districtOld: meta.districtOld ?? null, marketZone: meta.marketZone ?? null,
    scaleNote: meta.scaleNote ?? null, note: meta.note ?? null,
    inputs: inputs as unknown as Record<string, unknown>, summary: summary as unknown as Record<string, unknown>,
  };
  const auditData = { name: meta.name, status: meta.status, totalCapitalNeeded: summary.totalCapitalNeeded, paybackMonth: summary.paybackMonth, irrAnnual: summary.irrAnnual };
  const db = await getDb();
  if (input.id) {
    const existing = await loadManageable(user, input.id);
    await db.transaction(async (tx) => {
      await tx.update(investmentProjects).set({ ...values, updatedAt: new Date() }).where(eq(investmentProjects.id, existing.id));
      await writeAudit({ userId: user.id, action: "investment.update", entityType: "investment_project", entityId: existing.id, buildingId: links.buildingId, data: auditData }, tx);
    });
    return existing.id;
  }
  const row = await insertWithCode({ ...values, createdBy: user.id });
  await writeAudit({ userId: user.id, action: "investment.create", entityType: "investment_project", entityId: row.id, buildingId: links.buildingId, data: { ...auditData, code: row.code } });
  return row.id;
}

/** Nhân bản dự án để làm phương án khác (trạng thái Nháp). */
export async function duplicateProject(user: SessionUser, id: string): Promise<string> {
  const p = await loadManageable(user, id);
  const row = await insertWithCode({
    name: `${p.name} (phương án mới)`.slice(0, 200), model: p.model, status: "draft",
    investorId: p.investorId, buildingId: p.buildingId, address: p.address, districtOld: p.districtOld, marketZone: p.marketZone,
    scaleNote: p.scaleNote, note: p.note, inputs: p.inputs, summary: p.summary, createdBy: user.id,
  });
  await writeAudit({ userId: user.id, action: "investment.duplicate", entityType: "investment_project", entityId: row.id, buildingId: p.buildingId, data: { from: p.id, fromCode: p.code, code: row.code } });
  return row.id;
}

export async function changeProjectStatus(user: SessionUser, input: { id: string; status: string }) {
  const p = await loadManageable(user, input.id);
  const status = z.enum(INVESTMENT_STATUSES, { error: "Trạng thái không hợp lệ" }).parse(input.status);
  if (status === p.status) return p.status;
  const db = await getDb();
  await db.transaction(async (tx) => {
    await tx.update(investmentProjects).set({ status, updatedAt: new Date() }).where(eq(investmentProjects.id, p.id));
    await writeAudit({ userId: user.id, action: "investment.status", entityType: "investment_project", entityId: p.id, buildingId: p.buildingId, data: { from: p.status, to: status } }, tx);
  });
  return status;
}

// ============================================================================
// Giải ngân thực tế
// ============================================================================

const amountSchema = z.preprocess(
  (v) => {
    if (typeof v === "number") return v;
    if (v === undefined || v === null || v === "") return undefined;
    const s = String(v).trim();
    const neg = s.startsWith("-") || s.startsWith("−");
    const p = parseMoney(neg ? s.slice(1) : s);
    return p === null ? Number.NaN : neg ? -p : p;
  },
  z.number({ error: "Nhập số tiền hợp lệ (vd: 12tr5, 12.500.000)" }).int("Số tiền phải là số nguyên")
    .refine((n) => n !== 0, "Số tiền phải khác 0").refine((n) => Math.abs(n) <= 100_000_000_000, "Số tiền quá lớn"),
);

export const ExpenseSchema = z
  .object({
    projectId: z.string().refine(isUuid, "Dự án không hợp lệ"),
    category: z.string().refine((c) => c in EXPENSE_CATEGORIES, "Chọn hạng mục"),
    description: z.string({ error: "Nhập nội dung chi" }).trim().min(2, "Nhập nội dung chi").max(300, "Tối đa 300 ký tự"),
    amount: amountSchema,
    spentAt: z.string({ error: "Chọn ngày chi" }).regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày không hợp lệ").refine((d) => !Number.isNaN(Date.parse(d)), "Ngày không hợp lệ"),
    vendor: optText(200),
    note: optText(1000),
  })
  .refine((v) => v.amount > 0 || !!v.note, { path: ["note"], message: "Khoản điều chỉnh giảm (số âm) cần ghi lý do" });
export type ExpenseInput = z.input<typeof ExpenseSchema>;

/** Ghi 1 khoản chi thực tế (không xóa; sai → ghi khoản điều chỉnh số âm kèm lý do). */
export async function addExpense(user: SessionUser, input: ExpenseInput): Promise<string> {
  assertCan(user, "investment.manage");
  const v = ExpenseSchema.parse(input);
  const p = await loadManageable(user, v.projectId);
  if (v.spentAt > todayISO()) throw new BusinessError("Ngày chi không được ở tương lai.");
  const db = await getDb();
  return db.transaction(async (tx) => {
    const [row] = await tx.insert(investmentExpenses).values({
      projectId: p.id, category: v.category, description: v.description, amount: v.amount, spentAt: v.spentAt,
      vendor: v.vendor ?? null, note: v.note ?? null, createdBy: user.id,
    }).returning({ id: investmentExpenses.id });
    await writeAudit({
      userId: user.id, action: "investment.expense", entityType: "investment_expense", entityId: row.id, buildingId: p.buildingId,
      data: { projectId: p.id, category: v.category, amount: v.amount, description: v.description },
    }, tx);
    await tx.update(investmentProjects).set({ updatedAt: new Date() }).where(eq(investmentProjects.id, p.id));
    return row.id;
  });
}
