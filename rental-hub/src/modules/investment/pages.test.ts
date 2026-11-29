/** Smoke test: các trang module Kế hoạch đầu tư render được (session giả lập, dữ liệu demo thật) + HTML hợp lệ. */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToString } from "react-dom/server";
import type { ReactElement } from "react";
import { eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import type { SessionUser } from "@/core/auth/session";
import { buildings, investors } from "@/db/schema/core";
import { sampleMasterLeaseInputs } from "./model";

let current: SessionUser;
vi.mock("@/core/auth/session", async (orig) => {
  const mod = await orig<typeof import("@/core/auth/session")>();
  return {
    ...mod,
    getCurrentUser: async () => current,
    requireUser: async () => current,
    requirePermission: async (p: Parameters<typeof mod.can>[1]) => {
      if (!mod.can(current, p)) throw new Error(`denied:${p}`);
      return current;
    },
  };
});

let admin: SessionUser;
let invBM: SessionUser;
let mgrAP: SessionUser;
let projectId = "";

beforeAll(async () => {
  const db = await setupTestDb();
  admin = await userByEmail(DEMO.admin);
  invBM = await userByEmail(DEMO.investorBM);
  mgrAP = await userByEmail(DEMO.managerAP);
  const [ap] = await db.select().from(investors).where(eq(investors.code, "AP"));
  const [gv] = await db.select().from(buildings).where(eq(buildings.code, "GV01"));
  const { saveProject, addExpense } = await import("./service");
  const inputs = sampleMasterLeaseInputs();
  inputs.startDate = "2026-01-01";
  projectId = await saveProject(admin, { meta: { name: "Dự án render <thử>", status: "evaluating", investorId: ap.id, buildingId: gv.id }, inputs });
  await addExpense(admin, { projectId, category: "furniture", description: "Nội thất đợt 1", amount: "600tr", spentAt: "2026-02-01" });
}, 120_000);

const sp = (o: Record<string, string> = {}) => Promise.resolve(o);
const params = (id: string) => Promise.resolve({ id });
const render = async (el: Promise<unknown> | unknown) => renderToString((await el) as ReactElement);

/** Thẻ khối nằm trong <p> → trình duyệt tự sửa DOM → lỗi hydration. */
function blockInsideParagraph(html: string): string | null {
  const re = /<(\/?)(p|div|ul|ol|dl|table|section|h[1-6]|pre|form|figure)\b[^>]*>/g;
  let depthP = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const [, closing, tag] = m;
    if (tag === "p") {
      if (closing) depthP = Math.max(0, depthP - 1);
      else if (depthP > 0) return "<p> trong <p>";
      else depthP++;
    } else if (!closing && depthP > 0) return `<${tag}> trong <p>`;
  }
  return null;
}

describe("trang Kế hoạch đầu tư render được", () => {
  it("/investment (admin): thẻ dự án + nút Dự án mới", async () => {
    current = admin;
    const { default: Page } = await import("@/app/(app)/investment/page");
    const html = await render(Page({ searchParams: sp() }));
    expect(html).toContain("Dự án render &lt;thử&gt;");
    expect(html).toContain("Dự án mới");
    expect(html).toContain("Hoàn vốn sau");
    expect(html).toContain("Đã chi / dự toán");
    expect(blockInsideParagraph(html)).toBeNull();
  });

  it("/investment (NĐT Bình Minh): không thấy dự án An Phát, VẪN có nút Dự án mới (tự lập dự án của mình)", async () => {
    current = invBM;
    const { default: Page } = await import("@/app/(app)/investment/page");
    const html = await render(Page({ searchParams: sp() }));
    expect(html).not.toContain("Dự án render");
    expect(html).toContain("/investment/new");
  });

  it("/investment (quản lý An Phát): xem được, không có nút Dự án mới", async () => {
    current = mgrAP;
    const { default: Page } = await import("@/app/(app)/investment/page");
    const html = await render(Page({ searchParams: sp() }));
    expect(html).toContain("Dự án render");
    expect(html).not.toContain("/investment/new");
  });

  it("/investment/cashflow render được, lọc phạm vi", async () => {
    const { default: Page } = await import("@/app/(app)/investment/cashflow/page");
    current = admin;
    const html = await render(Page({ searchParams: sp({ projectId }) }));
    expect(html).toContain("Dòng tiền");
    expect(html).toContain("Lũy kế dòng tiền");
    expect(html).toContain("Bảng theo tháng");
    expect(blockInsideParagraph(html)).toBeNull();
    current = invBM;
    const other = await render(Page({ searchParams: sp({ projectId }) }));
    expect(other).not.toContain("Dự án render");
  });

  it("/investment/new chỉ cho investment.manage", async () => {
    const { default: Page } = await import("@/app/(app)/investment/new/page");
    current = mgrAP;
    await expect(Page()).rejects.toThrow("denied:investment.manage");
    current = admin;
    const html = await render(Page());
    expect(html).toContain("Tạo từ mẫu");
    expect(html).toContain("Vốn đầu tư");
    expect(html).toContain("Sửa chữa – cải tạo");
    expect(blockInsideParagraph(html)).toBeNull();
  });

  it("/investment/[id]/edit nạp thông số đã lưu", async () => {
    current = admin;
    const { default: Page } = await import("@/app/(app)/investment/[id]/edit/page");
    const html = await render(Page({ params: params(projectId) }));
    expect(html).toContain("Studio có cửa sổ");
    expect(html).toContain("160.000.000");
    expect(html).toContain("Tháng 17"); // KPI tính trực tiếp
    expect(blockInsideParagraph(html)).toBeNull();
  });

  it("/investment/[id] — các tab", async () => {
    current = admin;
    const { default: Page } = await import("@/app/(app)/investment/[id]/page");
    const overview = await render(Page({ params: params(projectId), searchParams: sp() }));
    for (const s of ["Chỉ số chính", "Kết luận nhanh", "Mô hình kinh doanh", "Cơ cấu vốn", "Kết quả theo năm", "Độ nhạy", "Hoàn vốn tháng 17", "Rủi ro cần lưu ý"]) {
      expect(overview).toContain(s);
    }
    expect(blockInsideParagraph(overview)).toBeNull();
    const cash = await render(Page({ params: params(projectId), searchParams: sp({ tab: "cashflow" }) }));
    expect(cash).toContain("Dòng tiền ròng");
    expect(cash).toContain("hoàn vốn");
    const sharing = await render(Page({ params: params(projectId), searchParams: sp({ tab: "sharing" }) }));
    expect(sharing).toContain("Nhà đầu tư 1");
    expect(sharing).toContain("Nhà vận hành");
    const exp = await render(Page({ params: params(projectId), searchParams: sp({ tab: "expenses" }) }));
    expect(exp).toContain("Vượt dự toán");
    expect(exp).toContain("Ghi khoản chi");
    expect(blockInsideParagraph(exp)).toBeNull();
    const actual = await render(Page({ params: params(projectId), searchParams: sp({ tab: "actual" }) }));
    expect(actual).toContain("Lấp đầy hiện tại");
    expect(actual).toContain("Doanh thu theo kỳ");
    expect(blockInsideParagraph(actual)).toBeNull();
  });

  it("/investment/[id]: quản lý An Phát xem được (không có nút Sửa); CĐT Bình Minh → notFound", async () => {
    const { default: Page } = await import("@/app/(app)/investment/[id]/page");
    current = mgrAP;
    const html = await render(Page({ params: params(projectId), searchParams: sp({ tab: "expenses" }) }));
    expect(html).toContain("Dự toán vs đã chi");
    expect(html).not.toContain(`/investment/${projectId}/edit"`);
    expect(html).not.toContain("Ghi khoản chi");
    current = invBM;
    await expect(Page({ params: params(projectId), searchParams: sp() })).rejects.toThrow();
  });

  it("/print/investment/[id]: hồ sơ A4", async () => {
    current = admin;
    const { default: Page } = await import("@/app/print/investment/[id]/page");
    const html = await render(Page({ params: params(projectId) }));
    for (const s of ["Hồ sơ đầu tư", "Chỉ số chính", "Kết luận", "Cơ cấu vốn", "Kết quả theo năm", "Độ nhạy", "Chia lợi nhuận nhà đầu tư"]) expect(html).toContain(s);
    expect(blockInsideParagraph(html)).toBeNull();
    current = invBM;
    await expect(Page({ params: params(projectId) })).rejects.toThrow();
  });

  it("widget tổng quan", async () => {
    current = admin;
    const { InvestmentWidget } = await import("./components/widget");
    const html = await render(InvestmentWidget({ user: admin }));
    expect(html).toContain("Đang thẩm định");
    expect(html).toContain("IRR");
    const empty = await render(InvestmentWidget({ user: invBM }));
    expect(empty).toContain("Chưa có dự án đầu tư");
  });
});
