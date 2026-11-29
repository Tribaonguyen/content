/**
 * SỔ ĐĂNG KÝ MODULE. Thêm module mới = tạo thư mục src/modules/<id>/ + manifest.ts rồi khai báo ở đây.
 * Chỉ lead được sửa file này.
 */
import type { ModuleManifest, Section } from "@/core/modules";
import type { SessionUser } from "@/core/auth/session";
import { roleCan } from "@/core/permissions";
import properties from "./properties/manifest";
import customers from "./customers/manifest";
import billing from "./billing/manifest";
import logbook from "./logbook/manifest";
import settings from "./settings/manifest";
import sales from "./sales/manifest";
import sources from "./sources/manifest";
import investment from "./investment/manifest";
import media from "./media/manifest";

export const MODULES: ModuleManifest[] = [properties, media, customers, billing, logbook, sales, sources, investment, settings];

const allowed = <P,>(user: SessionUser, sections: Section<P>[]) =>
  sections.filter((s) => roleCan(user.role, s.permission)).sort((a, b) => a.order - b.order);

export function navFor(user: SessionUser) {
  return MODULES.flatMap((m) => m.nav)
    .filter((n) => roleCan(user.role, n.permission))
    .sort((a, b) => a.order - b.order);
}

export const roomSectionsFor = (user: SessionUser) => allowed(user, MODULES.flatMap((m) => m.roomSections ?? []));
export const buildingSectionsFor = (user: SessionUser) => allowed(user, MODULES.flatMap((m) => m.buildingSections ?? []));
export const dashboardWidgetsFor = (user: SessionUser) => allowed(user, MODULES.flatMap((m) => m.dashboardWidgets ?? []));
