/** Khối "Nguồn nhà ngoài" trên trang tổng quan (Server Component). */
import Link from "next/link";
import { AlertTriangle, ArrowRight } from "lucide-react";
import type { DashboardWidgetProps } from "@/core/modules";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { daysSince } from "../logic";
import { getSourcesWidget } from "../queries";

function Stat({ label, value, tone, href }: { label: string; value: number; tone?: "good" | "warn"; href: string }) {
  return (
    <Link href={href} className="min-w-0 rounded-lg bg-slate-50 px-3 py-2 hover:bg-slate-100">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={cn("text-lg font-semibold tabular-nums", tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : "text-slate-900")}>{value}</p>
    </Link>
  );
}

export async function SourcesWidget({ user }: DashboardWidgetProps) {
  const w = await getSourcesWidget(user);
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Stat label="Tin trống" value={w.available} tone="good" href="/sources?tab=listings&status=available" />
        <Stat label="Sắp trống" value={w.soon} href="/sources?tab=listings&status=soon" />
        <Stat label="Đối tác" value={w.partners} href="/sources" />
      </div>
      {w.stale.length > 0 ? (
        <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900 ring-1 ring-amber-200">
          <p className="flex items-center gap-1.5 font-medium"><AlertTriangle className="size-4" /> {w.stale.length} đối tác lâu chưa cập nhật (&gt; 14 ngày)</p>
          <ul className="mt-1 space-y-0.5">
            {w.stale.slice(0, 4).map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2">
                <Link href={`/sources/partners/${p.id}`} className="min-w-0 truncate hover:underline">{p.name}</Link>
                <span className="shrink-0 text-xs">{p.freshness ? `${daysSince(p.freshness)} ngày` : "chưa nhập"}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800 ring-1 ring-emerald-200">Mọi đối tác đã cập nhật trong 14 ngày qua.</p>
      )}
      {w.pendingImports > 0 && (
        <Link href="/sources?tab=imports" className="block text-sm text-brand-700 hover:underline">{w.pendingImports} lần nhập đang chờ xác nhận</Link>
      )}
      <div className="flex flex-wrap gap-2">
        <Link href="/sources/import" className={buttonClass("secondary", "sm")}>Nhập dữ liệu <ArrowRight className="size-4" /></Link>
        <Link href="/market" className={buttonClass("ghost", "sm")}>Giá thị trường</Link>
      </div>
    </div>
  );
}
