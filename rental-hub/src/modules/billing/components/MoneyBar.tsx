import { cn } from "@/components/ui/cn";

/** Thanh tiến độ đơn giản (0..1). */
export function ProgressBar({ value, tone = "brand", className }: { value: number; tone?: "brand" | "green" | "amber"; className?: string }) {
  const pct = Math.max(0, Math.min(1, value)) * 100;
  const color = { brand: "bg-brand-500", green: "bg-emerald-500", amber: "bg-amber-500" }[tone];
  return (
    <div className={cn("h-2 w-full overflow-hidden rounded-full bg-slate-100", className)} role="progressbar" aria-valuenow={Math.round(pct)} aria-valuemin={0} aria-valuemax={100}>
      <div className={cn("h-full rounded-full transition-all", color)} style={{ width: `${pct}%` }} />
    </div>
  );
}

export const percent = (v: number) => `${(Math.round(v * 1000) / 10).toLocaleString("vi-VN")}%`;
