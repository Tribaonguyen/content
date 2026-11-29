import {
  Banknote, ClipboardCheck, FireExtinguisher, LogIn, LogOut, Settings2, Sparkles, StickyNote, TriangleAlert, Wrench,
  type LucideIcon,
} from "lucide-react";
import type { LogCategory, LogSeverity, LogStatus } from "@/db/schema/logbook";
import type { Tone } from "@/core/labels";
import { LOG_CATEGORY } from "@/core/labels";
import { cn } from "@/components/ui/cn";

export const CATEGORY_ICON: Record<LogCategory, LucideIcon> = {
  note: StickyNote,
  incident: TriangleAlert,
  maintenance: Wrench,
  inspection: ClipboardCheck,
  safety: FireExtinguisher,
  cleaning: Sparkles,
  move_in: LogIn,
  move_out: LogOut,
  payment: Banknote,
  system: Settings2,
};

const ICON_BG: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-600",
  green: "bg-emerald-100 text-emerald-700",
  blue: "bg-blue-100 text-blue-700",
  amber: "bg-amber-100 text-amber-700",
  orange: "bg-orange-100 text-orange-700",
  red: "bg-red-100 text-red-700",
  purple: "bg-violet-100 text-violet-700",
  teal: "bg-teal-100 text-teal-700",
};

/** Ô icon tròn theo loại nhật ký. */
export function CategoryIcon({ category, className }: { category: LogCategory; className?: string }) {
  const Icon = CATEGORY_ICON[category] ?? StickyNote;
  return (
    <span className={cn("grid size-9 shrink-0 place-items-center rounded-full", ICON_BG[LOG_CATEGORY[category]?.tone ?? "gray"], className)}>
      <Icon className="size-[18px]" aria-hidden />
    </span>
  );
}

/** Viền trái nhấn màu: việc chưa xong theo mức độ, còn lại nhạt. */
export function accentClass(severity: LogSeverity, status: LogStatus | null) {
  if (status === "open" || status === "in_progress") {
    return {
      critical: "border-l-red-500",
      high: "border-l-orange-500",
      normal: "border-l-blue-400",
      low: "border-l-slate-300",
    }[severity];
  }
  return "border-l-transparent";
}

/** Chấm màu mức độ cho bộ đếm. */
export const SEVERITY_DOT: Record<LogSeverity, string> = {
  critical: "bg-red-500",
  high: "bg-orange-500",
  normal: "bg-blue-500",
  low: "bg-slate-400",
};

/** Màu chữ số đếm theo mức độ. */
export const SEVERITY_TEXT: Record<LogSeverity, string> = {
  critical: "text-red-600",
  high: "text-orange-600",
  normal: "text-blue-600",
  low: "text-slate-600",
};
