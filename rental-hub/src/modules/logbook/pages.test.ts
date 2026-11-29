/**
 * Kiểm thử "khói" 3 trang /logbook, /logbook/new, /logbook/[id] (giả lập phiên đăng nhập, không cần next dev).
 */
import { beforeAll, describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import type { ReactElement } from "react";
import { eq } from "drizzle-orm";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { buildings } from "@/db/schema/core";
import { logbookEntries } from "@/db/schema/logbook";
import type { SessionUser } from "@/core/auth/session";

const session = vi.hoisted(() => ({ user: null as SessionUser | null }));
vi.mock("@/core/auth/session", async (importOriginal) => {
  const orig = await importOriginal<typeof import("@/core/auth/session")>();
  return {
    ...orig,
    requireUser: async () => session.user!,
    requirePermission: async (p: Parameters<typeof orig.can>[1]) => {
      if (!orig.can(session.user!, p)) throw new Error("REDIRECT_DENIED");
      return session.user!;
    },
  };
});
vi.mock("next/navigation", async (importOriginal) => ({
  ...(await importOriginal<typeof import("next/navigation")>()),
  notFound: () => { throw new Error("NOT_FOUND"); },
}));

const { default: ListPage } = await import("@/app/(app)/logbook/page");
const { default: NewPage } = await import("@/app/(app)/logbook/new/page");
const { default: DetailPage } = await import("@/app/(app)/logbook/[id]/page");

const sp = (o: Record<string, string> = {}) => ({ searchParams: Promise.resolve(o) });
const html = (el: unknown) => renderToStaticMarkup(el as ReactElement);

describe("Trang nhật ký", () => {
  let bid: Record<string, string> = {};
  let ids: Record<string, string> = {};
  let tech: SessionUser, investorBM: SessionUser, investorAP: SessionUser;

  beforeAll(async () => {
    const db = await setupTestDb();
    bid = Object.fromEntries((await db.select().from(buildings)).map((b) => [b.code, b.id]));
    ids = Object.fromEntries((await db.select().from(logbookEntries).where(eq(logbookEntries.isSystem, false))).map((e) => [e.title, e.id]));
    [tech, investorBM, investorAP] = await Promise.all([userByEmail(DEMO.technician), userByEmail(DEMO.investorBM), userByEmail(DEMO.investorAP)]);
  }, 120_000);

  it("/logbook: dòng thời gian nhóm ngày, bộ đếm, nút ghi", async () => {
    session.user = tech;
    const out = html(await ListPage(sp()));
    expect(out).toContain("Nhật ký vận hành");
    expect(out).toContain("Rò nước ống cấp WC");
    expect(out).not.toContain("Thông báo cắt nước"); // TD01 ngoài phạm vi
    expect(out).toContain("/logbook/new");
    expect(out).toContain("Khẩn cấp");
  });

  it("/logbook: lọc & id ngoài phạm vi → 404", async () => {
    session.user = tech;
    const out = html(await ListPage(sp({ status: "open", category: "incident" })));
    expect(out).toContain("Rò nước ống cấp WC");
    expect(out).not.toContain("Máy lạnh không lạnh");
    await expect(ListPage(sp({ buildingId: bid.TD01 }))).rejects.toThrow("NOT_FOUND");
    await expect(ListPage(sp({ roomId: "abc" }))).rejects.toThrow("NOT_FOUND");
    session.user = investorBM;
    const bm = html(await ListPage(sp()));
    expect(bm).toContain("Thông báo cắt nước");
    expect(bm).not.toContain("/logbook/new"); // CĐT không có quyền ghi
  });

  it("/logbook/new: chỉ người có quyền ghi; tòa ngoài phạm vi → 404", async () => {
    session.user = tech;
    const out = html(await NewPage(sp({ buildingId: bid.GV01 })));
    expect(out).toContain("Chụp ảnh");
    expect(out).toContain("GV01");
    expect(out).not.toContain("TD01");
    await expect(NewPage(sp({ buildingId: bid.TD01 }))).rejects.toThrow("NOT_FOUND");
    session.user = investorAP;
    await expect(NewPage(sp())).rejects.toThrow("REDIRECT_DENIED");
  });

  it("/logbook/[id]: chi tiết, quy trình, nhật ký hệ thống chỉ đọc", async () => {
    session.user = tech;
    const out = html(await DetailPage({ params: Promise.resolve({ id: ids["Máy lạnh không lạnh"] }) }));
    expect(out).toContain("Đang xử lý");
    expect(out).toContain("Hoàn tất");
    expect(out).toContain("Lịch xử lý");
    expect(out).toContain("Thêm ảnh");

    const resolved = html(await DetailPage({ params: Promise.resolve({ id: ids["Cúp điện tầng 3"] }) }));
    expect(resolved).toContain("Kết quả xử lý");
    expect(resolved).toContain("Mở lại");

    await expect(DetailPage({ params: Promise.resolve({ id: ids["Thông báo cắt nước"] }) })).rejects.toThrow("NOT_FOUND");

    const db = await setupTestDb();
    const [sys] = await db.select().from(logbookEntries).where(eq(logbookEntries.category, "move_in")).limit(1);
    session.user = await userByEmail(DEMO.admin);
    const sysHtml = html(await DetailPage({ params: Promise.resolve({ id: sys.id }) }));
    expect(sysHtml).toContain("chỉ đọc");
    expect(sysHtml).toContain(`/contracts/${sys.refId}`);
    expect(sysHtml).not.toContain("Bắt đầu xử lý");

    session.user = investorAP;
    const ro = html(await DetailPage({ params: Promise.resolve({ id: ids["Rò nước ống cấp WC"] }) }));
    expect(ro).not.toContain("Bắt đầu xử lý");
    expect(ro).not.toContain("Thêm ảnh");
  });
});
