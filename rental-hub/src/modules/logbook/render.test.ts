/**
 * Kiểm thử "khói": dựng HTML các khối/trang con của module (không cần next dev) để bắt lỗi render & rò dữ liệu.
 */
import { beforeAll, describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { setupTestDb, userByEmail, DEMO } from "@/test/db";
import { buildings, rooms } from "@/db/schema/core";
import type { SessionUser } from "@/core/auth/session";
import { BuildingLogSection, IncidentsWidget, RoomLogSection } from "./components/sections";
import { EntryCard } from "./components/EntryCard";
import { FilterBar } from "./components/FilterBar";
import { LogEntryForm } from "./components/LogEntryForm";
import { WorkflowPanel } from "./components/WorkflowPanel";
import { PhotoGallery } from "./components/PhotoGallery";
import { listAssigneesByBuilding, listLogEntries, listRoomsByBuilding, listScopedBuildings } from "./queries";
import { parseLogFilters } from "./logic";
import manifest from "./manifest";

describe("Render các khối nhật ký", () => {
  let bid: Record<string, string> = {};
  let room302: string;
  let admin: SessionUser, tech: SessionUser, investorBM: SessionUser;

  beforeAll(async () => {
    const db = await setupTestDb();
    bid = Object.fromEntries((await db.select().from(buildings)).map((b) => [b.code, b.id]));
    room302 = (await db.select().from(rooms)).find((r) => r.buildingId === bid.GV01 && r.code === "302")!.id;
    [admin, tech, investorBM] = await Promise.all([userByEmail(DEMO.admin), userByEmail(DEMO.technician), userByEmail(DEMO.investorBM)]);
  }, 120_000);

  it("manifest khai báo đủ khối", () => {
    expect(manifest.roomSections?.[0]).toMatchObject({ title: "Nhật ký phòng", order: 40, permission: "logbook.view" });
    expect(manifest.buildingSections?.[0]).toMatchObject({ title: "Nhật ký tòa nhà", order: 40, permission: "logbook.view" });
    expect(manifest.dashboardWidgets?.[0]).toMatchObject({ title: "Sự cố cần xử lý", order: 40, permission: "logbook.view" });
  });

  it("khối Nhật ký phòng: sự cố mở nổi bật + nút", async () => {
    const html = renderToStaticMarkup(await RoomLogSection({ roomId: room302, buildingId: bid.GV01, user: tech }));
    expect(html).toContain("Rò nước ống cấp WC");
    expect(html).toContain("việc chưa xử lý xong");
    expect(html).toContain(`/logbook/new?buildingId=${bid.GV01}&amp;roomId=${room302}`);
    expect(html).toContain(`/logbook?roomId=${room302}`);
  });

  it("khối phòng/tòa ngoài phạm vi không render gì", async () => {
    expect(await RoomLogSection({ roomId: room302, buildingId: bid.GV01, user: investorBM })).toBeNull();
    expect(await BuildingLogSection({ buildingId: bid.GV01, user: investorBM })).toBeNull();
  });

  it("khối Nhật ký tòa nhà", async () => {
    const html = renderToStaticMarkup(await BuildingLogSection({ buildingId: bid.GV01, user: tech }));
    expect(html).toContain("Máy lạnh không lạnh");
    expect(html).toContain("Gần đây");
  });

  it("widget tổng quan theo phạm vi", async () => {
    const bm = renderToStaticMarkup(await IncidentsWidget({ user: investorBM }));
    expect(bm).toContain("Kiểm tra PCCC tháng 11");
    expect(bm).not.toContain("Rò nước ống cấp WC");
    expect(bm).toContain("/logbook?status=open");
    const all = renderToStaticMarkup(await IncidentsWidget({ user: admin }));
    expect(all).toContain("Rò nước ống cấp WC");
  });

  it("thẻ dòng thời gian + bộ lọc + form + quy trình + thư viện ảnh", async () => {
    const f = parseLogFilters({ roomId: room302 }).filters;
    const { items } = await listLogEntries(admin, { ...f, buildingId: bid.GV01 }, 10);
    const now = new Date();
    const cards = items.map((it) => renderToStaticMarkup(createElement(EntryCard, { item: it, now }))).join("");
    expect(cards).toContain(`/rooms/${room302}`);
    expect(cards).toContain(`/buildings/${bid.GV01}`);

    const blds = await listScopedBuildings(tech);
    const filterHtml = renderToStaticMarkup(createElement(FilterBar, {
      filters: { ...f, buildingId: bid.GV01 }, buildings: blds, room: { id: room302, code: "302", buildingName: "An Phát Gò Vấp" },
    }));
    expect(filterHtml).toContain("Bỏ lọc phòng");
    expect(filterHtml).toContain("Ẩn nhật ký hệ thống");

    const formHtml = renderToStaticMarkup(createElement(LogEntryForm, {
      buildings: blds,
      roomsByBuilding: await listRoomsByBuilding(tech, blds.map((b) => b.id)),
      assigneesByBuilding: await listAssigneesByBuilding(blds),
      defaults: { buildingId: bid.GV01, roomId: room302, occurredAt: "2026-11-28T08:00" },
      cancelHref: "/logbook",
    }));
    expect(formHtml).toContain('capture="environment"');
    expect(formHtml).toContain('accept="image/*"');
    expect(formHtml).not.toContain('value="move_in"');
    expect(formHtml).toContain("Phòng 302");

    expect(renderToStaticMarkup(createElement(WorkflowPanel, { id: items[0].id, status: "open", cost: null }))).toContain("Bắt đầu xử lý");
    expect(renderToStaticMarkup(createElement(WorkflowPanel, { id: items[0].id, status: "resolved", cost: 1000 }))).toContain("Mở lại");
    expect(renderToStaticMarkup(createElement(PhotoGallery, { photos: [{ id: "a", url: "/api/files/a", caption: "x", tag: "Sau xử lý" }] })))
      .toContain("Sau xử lý");
  });
});
