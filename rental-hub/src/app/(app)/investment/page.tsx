import Link from "next/link";
import { Building2, ChartLine, Plus } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { INVESTMENT_STATUS } from "@/core/labels";
import { LabelBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { ProgressBar } from "@/components/ui/Stat";
import { cn } from "@/components/ui/cn";
import { listProjects, spentByProject } from "@/modules/investment/queries";
import { fmtMoneyShort, paybackTone } from "@/modules/investment/logic";

export const metadata = { title: "Dự án đầu tư" };

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

export default async function InvestmentListPage(props: { searchParams: Promise<SP> }) {
  const user = await requirePermission("investment.view");
  const sp = await props.searchParams;
  const status = first(sp.status);
  const investorId = first(sp.investorId);
  const projects = await listProjects(user, { status: status in INVESTMENT_STATUS ? status : undefined, investorId: investorId || undefined });
  const spent = await spentByProject(projects.map((p) => p.id));
  const canManage = can(user, "investment.manage");
  const newButton = canManage && <ButtonLink href="/investment/new" size="lg"><Plus className="size-5" /> Dự án mới</ButtonLink>;

  const chip = (value: string, label: string) => (
    <Link key={value || "all"} href={value ? `/investment?status=${value}` : "/investment"}
      className={cn("whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-inset",
        status === value ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50")}>
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader
        title="Dự án đầu tư"
        primaryAction={newButton}
        moreActions={[{ href: "/investment/cashflow", label: "Dòng tiền kế hoạch vs thực tế", icon: "chart" }]}
      />
      <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
        {chip("", "Tất cả")}
        {Object.entries(INVESTMENT_STATUS).map(([k, v]) => chip(k, v.label))}
      </div>

      {projects.length === 0 ? (
        <Card>
          <EmptyState
            title={status || investorId ? "Không có dự án phù hợp" : "Chưa có dự án đầu tư"}
            description="Tính vốn, hoàn vốn và dòng tiền trước khi lấy căn mới."
            action={newButton}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => {
            const s = p.summary;
            const pb = s ? paybackTone(s.paybackMonth ?? null, s.contractMonths ?? 0) : undefined;
            const budget = s?.initialInvestment ?? 0;
            const used = spent.get(p.id) ?? 0;
            const ratio = budget > 0 ? used / budget : null;
            return (
              <Link key={p.id} href={`/investment/${p.id}`} className="group">
                <Card className="flex h-full flex-col gap-3 p-4 transition-colors group-hover:border-brand-300">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="line-clamp-2 text-base font-semibold text-slate-900 group-hover:text-brand-700">{p.name}</h2>
                    <LabelBadge map={INVESTMENT_STATUS} value={p.status} />
                  </div>
                  {(p.investorName || p.buildingName) && (
                    <p className="-mt-2 flex items-center gap-1 truncate text-xs text-slate-500">
                      <Building2 className="size-3.5 shrink-0" />
                      <span className="truncate">{[p.investorName, p.buildingName].filter(Boolean).join(" · ")}</span>
                    </p>
                  )}
                  {s ? (
                    <>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <p className="text-xs text-slate-500">Tổng vốn</p>
                          <p className="text-2xl font-bold tabular-nums text-slate-900">{fmtMoneyShort(s.totalCapitalNeeded)}</p>
                        </div>
                        <div>
                          <p className="text-xs text-slate-500">Hoàn vốn sau</p>
                          <p className={cn("text-2xl font-bold tabular-nums", pb === "green" ? "text-emerald-700" : pb === "amber" ? "text-amber-700" : "text-red-600")}>
                            {s.paybackMonth != null ? `${s.paybackMonth} tháng` : "Không"}
                          </p>
                        </div>
                      </div>
                      <div className="mt-auto space-y-1">
                        <div className="flex justify-between text-xs text-slate-500">
                          <span>Đã chi / dự toán</span>
                          <span className={cn("tabular-nums", ratio !== null && ratio > 1 && "font-semibold text-red-600")}>
                            {fmtMoneyShort(used)} / {fmtMoneyShort(budget)}
                          </span>
                        </div>
                        <ProgressBar value={ratio} label="Đã chi so với dự toán" />
                      </div>
                    </>
                  ) : (
                    <p className="text-sm text-slate-500">Chưa có số liệu tính toán.</p>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      {projects.length > 0 && (
        <Link href="/investment/cashflow" className="mt-4 inline-flex items-center gap-2 text-sm font-medium text-brand-700 hover:underline">
          <ChartLine className="size-4" /> Xem dòng tiền kế hoạch vs thực tế
        </Link>
      )}
    </>
  );
}
