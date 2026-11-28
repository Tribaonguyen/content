/**
 * HỢP ĐỒNG MODULE (plugin contract). Mỗi module khai báo 1 manifest:
 *  - nav: mục menu
 *  - roomSections: khối hiển thị trên trang chi tiết PHÒNG (/rooms/[id])
 *  - buildingSections: khối hiển thị trên trang chi tiết TÒA (/buildings/[id])
 *  - dashboardWidgets: khối trên trang tổng quan (/)
 * Nền tảng tự ghép các khối theo `order` và lọc theo `permission`.
 */
import type { ReactNode } from "react";
import type { Permission } from "@/core/permissions";
import type { SessionUser } from "@/core/auth/session";
import type { IconName } from "@/components/icons";

export type NavItem = {
  href: string;
  label: string;
  icon: IconName;
  permission: Permission;
  order: number;
  /** Hiện ở thanh điều hướng dưới cùng trên điện thoại */
  mobile?: boolean;
};

export type RoomSectionProps = { roomId: string; buildingId: string; user: SessionUser };
export type BuildingSectionProps = { buildingId: string; user: SessionUser };
export type DashboardWidgetProps = { user: SessionUser };

export type Section<P> = {
  id: string;
  title: string;
  order: number;
  permission: Permission;
  /** Server Component (async được). */
  Component: (props: P) => Promise<ReactNode> | ReactNode;
  /** Độ rộng trên dashboard: 'full' chiếm cả hàng */
  width?: "half" | "full";
};

export type ModuleManifest = {
  id: string;
  name: string;
  description: string;
  nav: NavItem[];
  roomSections?: Section<RoomSectionProps>[];
  buildingSections?: Section<BuildingSectionProps>[];
  dashboardWidgets?: Section<DashboardWidgetProps>[];
};
