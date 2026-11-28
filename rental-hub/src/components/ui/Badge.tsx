import type { ReactNode } from "react";
import type { Tone } from "@/core/labels";
import { cn } from "./cn";

const tones: Record<Tone, string> = {
  gray: "bg-slate-100 text-slate-700 ring-slate-200",
  green: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  blue: "bg-blue-50 text-blue-700 ring-blue-200",
  amber: "bg-amber-50 text-amber-800 ring-amber-200",
  orange: "bg-orange-50 text-orange-700 ring-orange-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  purple: "bg-violet-50 text-violet-700 ring-violet-200",
  teal: "bg-teal-50 text-teal-700 ring-teal-200",
};

export function Badge({ tone = "gray", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ring-1 ring-inset whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}

/** Badge cho giá trị enum có trong labels.ts: <LabelBadge map={ROOM_STATUS} value={room.status} /> */
export function LabelBadge<K extends string>({
  map, value, className,
}: { map: Record<K, { label: string; tone: Tone }>; value: K | null | undefined; className?: string }) {
  if (!value || !map[value]) return null;
  return <Badge tone={map[value].tone} className={className}>{map[value].label}</Badge>;
}

/** Lớp màu nền/viền cho ô phòng trên sơ đồ theo tone. */
export const toneTile: Record<Tone, string> = {
  gray: "bg-slate-100 border-slate-300 text-slate-700",
  green: "bg-emerald-50 border-emerald-300 text-emerald-800",
  blue: "bg-blue-50 border-blue-300 text-blue-800",
  amber: "bg-amber-50 border-amber-300 text-amber-900",
  orange: "bg-orange-50 border-orange-300 text-orange-800",
  red: "bg-red-50 border-red-300 text-red-800",
  purple: "bg-violet-50 border-violet-300 text-violet-800",
  teal: "bg-teal-50 border-teal-300 text-teal-800",
};
