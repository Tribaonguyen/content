/**
 * Khối "Dự án đầu tư" trên trang tổng quan: số dự án theo trạng thái + 3 dự án cập nhật gần nhất.
 * Nền tảng đã bọc Card + tiêu đề; tự lọc phạm vi qua listProjects.
 */
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { DashboardWidgetProps } from "@/core/modules";
import { can } from "@/core/auth/session";
import { INVESTMENT_STATUS } from "@/core/labels";
import { Badge } from "@/components/ui/Badge";
import { buttonClass } from "@/components/ui/Button";
import { EmptyState } from "@/components/ui/Page";
import { getInvestmentWidget } from "../queries";
import { fmtMoneyShort, fmtPct } from "../logic";

export async function InvestmentWidget({ user }: DashboardWidgetProps) {
  const w = await getInvestmentWidget(user);
  if (w.total === 0) {
    return (
      <EmptyState title="Chưa có dự án đầu tư" className="py-4"
        action={can(user, "investment.manage") ? <Link href="/investment/new" className={buttonClass("secondary", "sm")}>Lập dự án</Link> : undefined} />
    );
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(INVESTMENT_STATUS).filter(([k]) => w.byStatus[k]).map(([k, s]) => (
          <Link key={k} href={`/investment?status=${k}`}><Badge tone={s.tone}>{s.label}: {w.byStatus[k]}</Badge></Link>
        ))}
      </div>
      <ul className="divide-y divide-slate-100">
        {w.recent.map((p) => (
          <li key={p.id}>
            <Link href={`/investment/${p.id}`} className="block py-2 hover:bg-slate-50">
              <p className="truncate text-sm font-medium text-slate-900">{p.name}</p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-slate-500 tabular-nums">
                <span>Vốn <b className="text-slate-700">{fmtMoneyShort(p.summary?.totalCapitalNeeded)}</b></span>
                <span>Hoàn vốn <b className="text-slate-700">{p.summary?.paybackMonth != null ? `T${p.summary.paybackMonth}` : "—"}</b></span>
                <span>IRR <b className="text-slate-700">{fmtPct(p.summary?.irrAnnual)}</b></span>
              </p>
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/investment" className="inline-flex items-center gap-1 text-sm font-medium text-brand-700 hover:underline">
        Tất cả {w.total} dự án <ArrowRight className="size-4" />
      </Link>
    </div>
  );
}
