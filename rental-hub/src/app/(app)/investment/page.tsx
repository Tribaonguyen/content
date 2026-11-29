import Link from "next/link";
import { Building2, Plus, TrendingUp } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { INVESTMENT_MODEL, INVESTMENT_STATUS } from "@/core/labels";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select } from "@/components/ui/Form";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { cn } from "@/components/ui/cn";
import { listInvestorOptions, listProjects } from "@/modules/investment/queries";
import { fmtMoneyShort, fmtPct, paybackTone } from "@/modules/investment/logic";

export const metadata = { title: "Kế hoạch đầu tư" };

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";

function M({ label, value, tone }: { label: string; value: React.ReactNode; tone?: "good" | "warn" | "bad" }) {
  return (
    <div className="min-w-0">
      <p className="text-[11px] uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cn("truncate text-sm font-semibold tabular-nums", tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : tone === "bad" ? "text-red-600" : "text-slate-900")}>{value}</p>
    </div>
  );
}

export default async function InvestmentListPage(props: { searchParams: Promise<SP> }) {
  const user = await requirePermission("investment.view");
  const sp = await props.searchParams;
  const status = first(sp.status);
  const investorId = first(sp.investorId);
  const [projects, investorOpts] = await Promise.all([
    listProjects(user, { status: status in INVESTMENT_STATUS ? status : undefined, investorId: investorId || undefined }),
    listInvestorOptions(user),
  ]);
  const canManage = can(user, "investment.manage");

  return (
    <>
      <PageHeader
        title="Kế hoạch đầu tư"
        description="Lập, so sánh và trình bày dự án Thuê nhà → Cải tạo → Cho thuê lại: vốn, dòng tiền, hoàn vốn, IRR, độ nhạy, chia lợi nhuận."
        actions={canManage && <ButtonLink href="/investment/new"><Plus className="size-4" /> Lập dự án</ButtonLink>}
      />

      <form method="get" className="mb-4 flex flex-wrap items-end gap-2">
        <Select name="status" defaultValue={status} aria-label="Lọc trạng thái" className="w-auto min-w-40">
          <option value="">Mọi trạng thái</option>
          {Object.entries(INVESTMENT_STATUS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </Select>
        {investorOpts.length > 1 && (
          <Select name="investorId" defaultValue={investorId} aria-label="Lọc chủ đầu tư" className="w-auto min-w-44">
            <option value="">Mọi chủ đầu tư</option>
            {investorOpts.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </Select>
        )}
        <Button type="submit" variant="secondary">Lọc</Button>
        {(status || investorId) && <Link href="/investment" className="px-2 py-2 text-sm text-slate-500 hover:text-slate-800">Bỏ lọc</Link>}
      </form>

      {projects.length === 0 ? (
        <Card>
          <EmptyState
            title={status || investorId ? "Không có dự án phù hợp bộ lọc" : "Chưa có dự án đầu tư"}
            description="Dự án giúp tính vốn cần chuẩn bị, thời gian hoàn vốn, IRR và độ nhạy trước khi quyết định thuê nhà."
            action={canManage && <ButtonLink href="/investment/new" variant="secondary"><Plus className="size-4" /> Lập dự án đầu tiên</ButtonLink>}
          />
        </Card>
      ) : (
        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((p) => {
            const s = p.summary;
            const pb = s ? paybackTone(s.paybackMonth ?? null, s.contractMonths ?? 0) : undefined;
            return (
              <Link key={p.id} href={`/investment/${p.id}`} className="group">
                <Card className="flex h-full flex-col p-4 transition-colors group-hover:border-brand-300">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-mono text-xs text-slate-400">{p.code}</p>
                      <h2 className="line-clamp-2 font-semibold text-slate-900 group-hover:text-brand-700">{p.name}</h2>
                    </div>
                    <LabelBadge map={INVESTMENT_STATUS} value={p.status} />
                  </div>
                  <p className="mt-1 flex items-center gap-1 text-xs text-slate-500"><TrendingUp className="size-3.5" /> {INVESTMENT_MODEL[p.model] ?? p.model}</p>
                  {(p.investorName || p.buildingName || p.address) && (
                    <p className="mt-0.5 flex items-center gap-1 truncate text-xs text-slate-500">
                      <Building2 className="size-3.5 shrink-0" />
                      <span className="truncate">{[p.investorName, p.buildingName, p.address].filter(Boolean).join(" · ")}</span>
                    </p>
                  )}
                  {s ? (
                    <div className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 border-t border-slate-100 pt-3">
                      <M label="Vốn cần" value={fmtMoneyShort(s.totalCapitalNeeded)} />
                      <M label="Hoàn vốn" value={s.paybackMonth != null ? `${s.paybackMonth} tháng` : "Không"} tone={pb === "green" ? "good" : pb === "amber" ? "warn" : "bad"} />
                      <M label="IRR" value={fmtPct(s.irrAnnual)} />
                      <M label="LN ròng / tháng" value={fmtMoneyShort(s.stableMonthlyProfitYear1)} tone={(s.stableMonthlyProfitYear1 ?? 0) > 0 ? undefined : "bad"} />
                      <M label="Số phòng" value={s.totalRooms ?? "—"} />
                      <M label="Thời hạn HĐ" value={s.contractMonths ? `${s.contractMonths} th` : "—"} />
                    </div>
                  ) : (
                    <p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-500">Chưa có số liệu tính toán.</p>
                  )}
                </Card>
              </Link>
            );
          })}
        </div>
      )}
      {projects.length > 0 && <p className="mt-3 text-xs text-slate-500"><Badge>{projects.length}</Badge> dự án</p>}
    </>
  );
}
