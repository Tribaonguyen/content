/** Bản đồ tên icon → component (dùng cho menu module, truyền tên dạng chuỗi qua ranh giới server/client). */
import {
  LayoutDashboard, Building2, DoorOpen, Users, FileSignature, Gauge, Receipt, NotebookPen, Settings,
  Wallet, Wrench, ShieldCheck, BarChart3, ClipboardList, Tags,
} from "lucide-react";

export const ICONS = {
  dashboard: LayoutDashboard,
  building: Building2,
  room: DoorOpen,
  users: Users,
  contract: FileSignature,
  meter: Gauge,
  invoice: Receipt,
  logbook: NotebookPen,
  settings: Settings,
  wallet: Wallet,
  wrench: Wrench,
  shield: ShieldCheck,
  chart: BarChart3,
  clipboard: ClipboardList,
  tags: Tags,
} as const;

export type IconName = keyof typeof ICONS;
