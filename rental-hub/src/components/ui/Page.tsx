import Link from "next/link";
import { ChevronLeft, Inbox } from "lucide-react";
import type { ReactNode } from "react";
import { cn } from "./cn";
import { ActionMenu, type ActionMenuItem } from "./ActionMenu";

/**
 * Đầu trang. Mô tả chỉ hiện 1 dòng trên điện thoại.
 * - `actions`: (cũ) nhóm nút tùy ý — vẫn hỗ trợ.
 * - `primaryAction`: 1 nút chính nổi bật. `moreActions`: hành động phụ → gom vào nút "⋯" (ActionMenu).
 *   `moreChildren`: phần tử client tùy ý (form/nút của module) đặt trong menu "⋯".
 */
export function PageHeader({
  title, description, actions, back, primaryAction, moreActions, moreChildren,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
  primaryAction?: ReactNode;
  moreActions?: ActionMenuItem[];
  moreChildren?: ReactNode;
}) {
  const hasMenu = (moreActions && moreActions.length > 0) || !!moreChildren;
  return (
    <div className="mb-5 space-y-2">
      {back && (
        <Link href={back.href} className="inline-flex max-w-full items-center gap-1 truncate text-sm text-slate-500 hover:text-slate-800">
          <ChevronLeft className="size-4 shrink-0" /> <span className="truncate">{back.label}</span>
        </Link>
      )}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-xl font-bold tracking-tight text-slate-900 sm:text-2xl">{title}</h1>
          {description && <div className="mt-1 line-clamp-1 text-sm text-slate-500 sm:line-clamp-none">{description}</div>}
        </div>
        {(actions || primaryAction || hasMenu) && (
          <div className="flex flex-wrap items-center gap-2">
            {actions}
            {primaryAction}
            {hasMenu && <ActionMenu items={moreActions}>{moreChildren}</ActionMenu>}
          </div>
        )}
      </div>
    </div>
  );
}

export function EmptyState({ title, description, action, className }: { title: string; description?: ReactNode; action?: ReactNode; className?: string }) {
  return (
    <div className={cn("flex flex-col items-center justify-center gap-2 px-4 py-10 text-center", className)}>
      <Inbox className="size-10 text-slate-300" />
      <p className="font-medium text-slate-700">{title}</p>
      {description && <p className="max-w-sm text-sm text-slate-500">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

export function StatCard({
  label, value, hint, tone = "default", href,
}: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "good" | "warn" | "bad"; href?: string }) {
  const toneCls = { default: "text-slate-900", good: "text-emerald-600", warn: "text-amber-600", bad: "text-red-600" }[tone];
  const inner = (
    <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition-colors hover:border-slate-300">
      <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cn("mt-1 text-2xl font-bold tabular-nums", toneCls)}>{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
  return href ? <Link href={href}>{inner}</Link> : inner;
}

/** Thanh tab dạng link (giữ trạng thái trên URL). */
export function TabLinks({ items }: { items: { href: string; label: ReactNode; active: boolean }[] }) {
  return (
    <div className="mb-4 flex gap-1 overflow-x-auto border-b border-slate-200">
      {items.map((it) => (
        <Link
          key={it.href}
          href={it.href}
          className={cn(
            "-mb-px whitespace-nowrap border-b-2 px-3 py-2 text-sm font-medium",
            it.active ? "border-brand-600 text-brand-700" : "border-transparent text-slate-500 hover:text-slate-800",
          )}
        >
          {it.label}
        </Link>
      ))}
    </div>
  );
}

/** Danh sách thông tin dạng nhãn — giá trị. */
export function InfoList({ items, className }: { items: { label: string; value: ReactNode }[]; className?: string }) {
  return (
    <dl className={cn("grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {items.map((it) => (
        <div key={it.label} className="min-w-0">
          <dt className="text-xs text-slate-500">{it.label}</dt>
          <dd className="mt-0.5 break-words text-sm font-medium text-slate-900">{it.value ?? "—"}</dd>
        </div>
      ))}
    </dl>
  );
}
