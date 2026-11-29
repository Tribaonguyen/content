import type { Tone } from "@/core/labels";

/** Màu đặc (chấm/thanh) theo tone — bổ sung cho toneTile/Badge của UI kit. */
export const toneDot: Record<Tone, string> = {
  gray: "bg-slate-400",
  green: "bg-emerald-500",
  blue: "bg-blue-500",
  amber: "bg-amber-400",
  orange: "bg-orange-500",
  red: "bg-red-500",
  purple: "bg-violet-500",
  teal: "bg-teal-500",
};
