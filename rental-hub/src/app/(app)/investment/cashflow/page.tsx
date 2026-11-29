import Link from "next/link";
import { ArrowDownLeft, ArrowUpRight, Flag, TriangleAlert, Wallet } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { INVESTMENT_STATUS } from "@/core/labels";
import { periodLabel, shiftPeriod } from "@/core/format";
import { LabelBadge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, PageHeader } from "@/components/ui/Page";
import { BigStat } from "@/components/ui/Stat";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { cn } from "@/components/ui/cn";
import { getCashflowOverview, isUuid } from "@/modules/investment/queries";
import { fmtMoneyShort } from "@/modules/investment/logic";
import { PlanActualChart } from "@/modules/investment/components/PlanActualChart";
import type { ProjectCashflow } from "@/modules/investment/cashflow";

export const metadata = { title: "Dòng tiền" };

type SP = Record<string, string | string[] | undefined>;
const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v) ?? "";
const short = (p: string | null) => (p ? `${p.slice(5)}/${p.slice(0, 4)}` : "—");

function MonthTable({ cf, period }: { cf: ProjectCashflow; period: string }) {
  // Hiện từ đầu tới kỳ hiện tại + 3 kỳ tới
  const firstFuture = cf.rows.findIndex((r) => r.period > period);
  const rows = firstFuture < 0 ? cf.rows : cf.rows.slice(0, firstFuture + 3);
  return (
    <Table>
      <THead>
        <TR>
          <TH>Kỳ</TH>
          <TH className="text-right">Thu KH</TH>
          <TH className="text-right">Thu thực tế</TH>
          <TH className="text-right">Chi đầu tư KH</TH>
          <TH className="text-right">Đã chi</TH>
          <TH className="text-right">Lũy kế KH</TH>
          <TH className="text-right">Lũy kế thực tế</TH>
        </TR>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={r.period} className={cn(r.future && "text-slate-400", r.period === period && "bg-brand-50/60")}>
            <TD className="whitespace-nowrap">{short(r.period)}</TD>
            <TD className="text-right tabular-nums">{fmtMoneyShort(r.planIn)}</TD>
            <TD className="text-right tabular-nums">{r.actualIn === null ? "—" : fmtMoneyShort(r.actualIn)}</TD>
            <TD className="text-right tabular-nums">{r.planInvest ? fmtMoneyShort(r.planInvest) : "—"}</TD>
            <TD className="text-right tabular-nums">{r.actualInvest === null ? "—" : r.actualInvest ? fmtMoneyShort(r.actualInvest) : "0"}</TD>
            <TD className={cn("text-right tabular-nums", r.planCum < 0 && "text-red-600")}>{fmtMoneyShort(r.planCum)}</TD>
            <TD className={cn("text-right font-medium tabular-nums", (r.actualCum ?? 0) < 0 && "text-red-600")}>{r.actualCum === null ? "—" : fmtMoneyShort(r.actualCum)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export default async function CashflowPage(props: { searchParams: Promise<SP> }) {
  const user = await requirePermission("investment.view");
  const sp = await props.searchParams;
  const raw = first(sp.projectId);
  const projectId = isUuid(raw) ? raw : undefined;
  const all = await getCashflowOverview(user);
  const { items, combined, period } = projectId ? await getCashflowOverview(user, { projectId }) : all;
  const ready = items.filter((i) => i.cf);
  const missing = items.filter((i) => !i.cf);
  const sum = (f: (c: ProjectCashflow) => number) => ready.reduce((s, i) => s + f(i.cf!), 0);
  const totals = {
    planInvest: sum((c) => c.toDate.planInvest), actualInvest: sum((c) => c.toDate.actualInvest),
    planIn: sum((c) => c.toDate.planIn), actualIn: sum((c) => c.toDate.actualIn),
    planCum: sum((c) => c.toDate.planCum), actualCum: sum((c) => c.toDate.actualCum),
  };
  const single = projectId && ready.length === 1 ? ready[0] : null;
  // Biểu đồ: chỉ hiện tới max(12 tháng sau hiện tại, 3 tháng sau kỳ hòa vốn kế hoạch) để phần thực tế không bị "lọt thỏm"
  const beMax = ready.reduce((m, i) => (i.cf!.planBreakEven && i.cf!.planBreakEven > m ? i.cf!.planBreakEven : m), period);
  const chartUntil = [shiftPeriod(period, 12), shiftPeriod(beMax, 3)].sort()[1];
  const chartPoints = combined.filter((p) => p.period <= chartUntil);

  const chip = (id: string, label: string) => (
    <Link key={id || "all"} href={id ? `/investment/cashflow?projectId=${id}` : "/investment/cashflow"}
      className={cn("max-w-64 truncate whitespace-nowrap rounded-full px-3 py-1.5 text-sm font-medium ring-1 ring-inset",
        (projectId ?? "") === id ? "bg-brand-600 text-white ring-brand-600" : "bg-white text-slate-600 ring-slate-200 hover:bg-slate-50")}>
      {label}
    </Link>
  );

  return (
    <>
      <PageHeader title="Dòng tiền" description={`Kế hoạch vs thực tế · tính đến ${periodLabel(period)}`} back={{ href: "/investment", label: "Dự án đầu tư" }} />
      {all.items.length > 1 && (
        <div className="-mx-4 mb-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
          {chip("", "Tất cả dự án")}
          {all.items.map((i) => chip(i.id, i.name))}
        </div>
      )}

      {items.length === 0 ? (
        <Card><EmptyState title="Chưa có dự án trong phạm vi" description="Lập dự án đầu tư để theo dõi dòng tiền." /></Card>
      ) : (
        <div className="space-y-4">
          {ready.length > 0 && (
            <>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <BigStat size="sm" icon={ArrowUpRight} label="Đã chi đầu tư" value={fmtMoneyShort(totals.actualInvest)}
                  sub={`Dự toán ${fmtMoneyShort(totals.planInvest)}`}
                  tone={totals.planInvest > 0 && totals.actualInvest > totals.planInvest * 1.1 ? "bad" : "default"} />
                <BigStat size="sm" icon={ArrowDownLeft} label="Đã thu" value={fmtMoneyShort(totals.actualIn)}
                  sub={`Kế hoạch ${fmtMoneyShort(totals.planIn)}`}
                  tone={totals.planIn > 0 && totals.actualIn < totals.planIn * 0.9 ? "warn" : "good"} />
                <BigStat size="sm" icon={Wallet} label="Lũy kế thực tế" value={fmtMoneyShort(totals.actualCum)}
                  sub={`Kế hoạch ${fmtMoneyShort(totals.planCum)}`} tone={totals.actualCum < 0 ? "bad" : "good"} />
                <BigStat size="sm" icon={Flag} label="Hòa vốn"
                  value={single ? (single.cf!.actualBreakEven ? short(single.cf!.actualBreakEven) : "Chưa") : `${ready.filter((i) => i.cf!.actualBreakEven).length}/${ready.length}`}
                  sub={single ? `Kế hoạch ${short(single.cf!.planBreakEven)}` : "dự án đã hòa vốn"} />
              </div>
              <Card>
                <CardHeader title="Lũy kế dòng tiền" />
                <CardBody>
                  <PlanActualChart points={chartPoints} planBreakEven={single?.cf?.planBreakEven} />
                  <p className="mt-2 text-xs text-slate-500">
                    Thực tế = tiền đã thu của tòa gắn dự án − khoản đã chi đầu tư. Chi vận hành thực tế (thuê nhà, lương, điện nước chung) chưa có trong hệ thống nên chưa trừ.
                  </p>
                </CardBody>
              </Card>
            </>
          )}

          {ready.map((i) => {
            const cf = i.cf!;
            return (
              <Card key={i.id}>
                <CardHeader
                  title={<Link href={`/investment/${i.id}`} className="hover:text-brand-700">{i.name}</Link>}
                  description={<span className="flex flex-wrap items-center gap-2"><LabelBadge map={INVESTMENT_STATUS} value={i.status} />{i.buildingName ? `Tòa ${i.buildingName}` : "Chưa gắn tòa — chưa có tiền thu thực tế"}</span>}
                />
                <CardBody className="space-y-3">
                  {cf.warnings.length > 0 ? (
                    <ul className="space-y-1.5">
                      {cf.warnings.map((w) => (
                        <li key={w.kind} className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
                          <TriangleAlert className="mt-0.5 size-4 shrink-0" /> {w.message}
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-800">Bám sát kế hoạch (lệch dưới 10%).</p>
                  )}
                  <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
                    <div><dt className="text-xs text-slate-500">Đã chi / dự toán</dt><dd className="font-semibold tabular-nums">{fmtMoneyShort(cf.toDate.actualInvest)} / {fmtMoneyShort(cf.toDate.planInvest)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Đã thu / kế hoạch</dt><dd className="font-semibold tabular-nums">{cf.hasIncome ? fmtMoneyShort(cf.toDate.actualIn) : "—"} / {fmtMoneyShort(cf.toDate.planIn)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Hòa vốn kế hoạch</dt><dd className="font-semibold">{short(cf.planBreakEven)}</dd></div>
                    <div><dt className="text-xs text-slate-500">Hòa vốn thực tế</dt><dd className="font-semibold">{cf.actualBreakEven ? short(cf.actualBreakEven) : "Chưa"}</dd></div>
                  </dl>
                  {!single && ready.length > 1 && <PlanActualChart points={cf.rows.filter((r) => r.period <= chartUntil)} planBreakEven={cf.planBreakEven} height={150} />}
                  <details className="group" open={!!single}>
                    <summary className="cursor-pointer select-none text-sm font-medium text-brand-700">Bảng theo tháng</summary>
                    <div className="mt-2"><MonthTable cf={cf} period={period} /></div>
                  </details>
                </CardBody>
              </Card>
            );
          })}

          {missing.length > 0 && (
            <Card>
              <CardHeader title="Chưa tính được dòng tiền" />
              <ul className="divide-y divide-slate-100">
                {missing.map((i) => (
                  <li key={i.id}>
                    <Link href={`/investment/${i.id}`} className="flex items-center justify-between gap-3 px-4 py-3 hover:bg-slate-50 sm:px-5">
                      <span className="min-w-0 truncate text-sm font-medium text-slate-900">{i.name}</span>
                      <span className="shrink-0 text-xs text-amber-700">{i.reason}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      )}
    </>
  );
}
