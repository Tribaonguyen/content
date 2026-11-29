import Link from "next/link";
import { ChevronLeft, ChevronRight, EyeOff } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";
import { daysLeftLabel, daysLeftTone, TENANT_RENTAL_STATUS, type TenantRentalStatus } from "../logic";

export function DaysLeftBadge({ days }: { days: number | null }) {
  if (days === null) return null;
  return <Badge tone={daysLeftTone(days)}>{daysLeftLabel(days)}</Badge>;
}

export function TenantStatusBadge({ status }: { status: TenantRentalStatus }) {
  const s = TENANT_RENTAL_STATUS[status];
  return <Badge tone={s.tone}>{s.label}</Badge>;
}

export function NoticeBadge() {
  return <Badge tone="orange">Đã báo trả</Badge>;
}

/**
 * Dùng <span> (không phải <p>): khối này hay được đặt trong CardHeader.description vốn đã là <p>.
 * <p> lồng <p> là HTML sai → trình duyệt tự đóng thẻ → lỗi hydration #418 (chỉ gặp với user bị che dữ liệu).
 */
export function MaskedHint({ className }: { className?: string }) {
  return (
    <span className={cn("flex items-center gap-1.5 text-xs text-slate-500", className)}>
      <EyeOff className="size-3.5 shrink-0" /> SĐT, CCCD, địa chỉ thường trú đã được che theo phân quyền.
    </span>
  );
}

/** Dựng URL giữ nguyên bộ lọc hiện tại. */
export function hrefWith(base: string, params: Record<string, string | undefined>, patch: Record<string, string | undefined> = {}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries({ ...params, ...patch })) if (v) q.set(k, v);
  const s = q.toString();
  return s ? `${base}?${s}` : base;
}

export function Pagination({
  base, params, page, total, pageSize,
}: { base: string; params: Record<string, string | undefined>; page: number; total: number; pageSize: number }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  const link = (p: number) => hrefWith(base, params, { page: p > 1 ? String(p) : undefined });
  const cls = "inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-700 hover:bg-slate-50";
  return (
    <div className="flex items-center justify-between gap-3 border-t border-slate-100 px-4 py-3 text-sm text-slate-500">
      <span>Trang {page}/{pages} · {total} kết quả</span>
      <div className="flex gap-2">
        {page > 1 ? <Link href={link(page - 1)} className={cls}><ChevronLeft className="size-4" /> Trước</Link> : null}
        {page < pages ? <Link href={link(page + 1)} className={cls}>Sau <ChevronRight className="size-4" /></Link> : null}
      </div>
    </div>
  );
}

/** Đọc searchParams an toàn (chỉ lấy chuỗi đơn). */
export function readParams(sp: Record<string, string | string[] | undefined>, keys: readonly string[]) {
  const out: Record<string, string | undefined> = {};
  for (const k of keys) {
    const v = sp[k];
    const s = typeof v === "string" ? v.trim() : undefined;
    out[k] = s ? s.slice(0, 200) : undefined;
  }
  return out;
}

export function pageNumber(v: string | undefined) {
  const n = Number(v);
  return Number.isFinite(n) && n >= 1 ? Math.floor(n) : 1;
}
