/**
 * Panel của trang chi tiết dự án: Giải ngân thực tế · Kế hoạch vs thực tế.
 * Trang tự query (queries.ts — đã kiểm tra phạm vi) rồi truyền dữ liệu vào đây.
 */
import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import type { SessionUser } from "@/core/auth/session";
import { can } from "@/core/auth/session";
import { currentPeriod, formatDate, formatVND, periodLabel } from "@/core/format";
import { Badge } from "@/components/ui/Badge";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, StatCard } from "@/components/ui/Page";
import { cn } from "@/components/ui/cn";
import { EXPENSE_CATEGORIES, type InvestmentInputs, type InvestmentResult } from "../model";
import { budgetByCategory, comparePlanActual, fmtPct, summarizeExpenses } from "../logic";
import type { getBuildingActuals, listExpenses } from "../queries";
import { ExpenseForm } from "./ExpenseForm";

const num = "tabular-nums whitespace-nowrap";

function UsageBar({ pct, over }: { pct: number | null; over: boolean }) {
  const w = pct === null ? 0 : Math.min(100, pct * 100);
  return (
    <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
      <div className={cn("h-full rounded-full", over ? "bg-red-500" : (pct ?? 0) > 0.9 ? "bg-amber-500" : "bg-brand-500")} style={{ width: `${w}%` }} />
    </div>
  );
}

type Expense = NonNullable<Awaited<ReturnType<typeof listExpenses>>>[number];
type Actuals = Awaited<ReturnType<typeof getBuildingActuals>>;

export function ExpensesPanel({ user, projectId, r, expenses }: { user: SessionUser; projectId: string; r: InvestmentResult; expenses: Expense[] }) {
  const s = summarizeExpenses(budgetByCategory(r), expenses);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Dự toán (vốn ban đầu)" value={formatVND(s.totalBudget)} />
        <StatCard label="Đã chi" value={formatVND(s.totalSpent)} tone={s.totalSpent > s.totalBudget ? "bad" : "default"} />
        <StatCard label="% sử dụng" value={fmtPct(s.usedPct)} tone={(s.usedPct ?? 0) > 1 ? "bad" : (s.usedPct ?? 0) > 0.9 ? "warn" : "good"} />
        <StatCard label="Hạng mục vượt dự toán" value={s.overCount} tone={s.overCount ? "bad" : "good"} />
      </div>
      {s.overCount > 0 && (
        <div className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-800">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          <span>Vượt dự toán: {s.rows.filter((x) => x.over).map((x) => `${x.label} (+${formatVND(x.spent - x.budget)})`).join("; ")}.</span>
        </div>
      )}
      <Card>
        <CardHeader title="Dự toán vs đã chi theo hạng mục" />
        <CardBody className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-right text-xs uppercase tracking-wide text-slate-500">
                <th className="px-3 py-2 text-left font-medium">Hạng mục</th>
                <th className="px-3 py-2 font-medium">Dự toán</th>
                <th className="px-3 py-2 font-medium">Đã chi</th>
                <th className="px-3 py-2 font-medium">Còn lại</th>
                <th className="w-40 px-3 py-2 text-left font-medium">% sử dụng</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {s.rows.map((x) => (
                <tr key={x.key} className={cn(x.over && "bg-red-50/50")}>
                  <td className="px-3 py-2">{x.label}{x.count > 0 && <span className="ml-1 text-xs text-slate-400">({x.count} khoản)</span>}</td>
                  <td className={cn("px-3 py-2 text-right", num)}>{formatVND(x.budget, false)}</td>
                  <td className={cn("px-3 py-2 text-right font-medium", num)}>{formatVND(x.spent, false)}</td>
                  <td className={cn("px-3 py-2 text-right", num, x.over ? "text-red-600" : "text-slate-600")}>{formatVND(x.budget - x.spent, false)}</td>
                  <td className="px-3 py-2">
                    <div className="flex items-center gap-2">
                      <UsageBar pct={x.usedPct} over={x.over} />
                      <span className={cn("w-14 shrink-0 text-right text-xs", num, x.over && "font-semibold text-red-600")}>{x.usedPct === null ? (x.spent ? "ngoài DT" : "—") : fmtPct(x.usedPct, 0)}</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="border-t-2 border-slate-300 font-semibold">
                <td className="px-3 py-2">Cộng</td>
                <td className={cn("px-3 py-2 text-right", num)}>{formatVND(s.totalBudget, false)}</td>
                <td className={cn("px-3 py-2 text-right", num)}>{formatVND(s.totalSpent, false)}</td>
                <td className={cn("px-3 py-2 text-right", num)}>{formatVND(s.totalBudget - s.totalSpent, false)}</td>
                <td className="px-3 py-2 text-xs">{fmtPct(s.usedPct)}</td>
              </tr>
            </tfoot>
          </table>
        </CardBody>
      </Card>
      {can(user, "investment.manage") && (
        <Card>
          <CardHeader title="Ghi khoản chi" description="Không xóa khoản đã ghi — sai thì ghi khoản điều chỉnh (số âm) kèm lý do." />
          <CardBody><ExpenseForm projectId={projectId} /></CardBody>
        </Card>
      )}
      <Card>
        <CardHeader title={`Nhật ký chi (${expenses.length})`} />
        {expenses.length === 0 ? (
          <EmptyState title="Chưa có khoản chi nào" className="py-6" />
        ) : (
          <ul className="divide-y divide-slate-100">
            {expenses.map((e) => (
              <li key={e.id} className="flex items-start justify-between gap-3 px-4 py-2.5 sm:px-5">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-slate-900">{e.description}</p>
                  <p className="text-xs text-slate-500">
                    {formatDate(e.spentAt)} · <Badge>{EXPENSE_CATEGORIES[e.category] ?? e.category}</Badge>
                    {e.vendor && ` · ${e.vendor}`}
                  </p>
                  {e.note && <p className="mt-0.5 text-xs text-slate-500">{e.note}</p>}
                </div>
                <p className={cn("shrink-0 text-sm font-semibold", num, e.amount < 0 && "text-red-600")}>{formatVND(e.amount)}</p>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

export function PlanActualPanel({
  user, buildingId, buildingName, inputs, r, projectId, actuals: a,
}: { user: SessionUser; buildingId: string; buildingName: string | null; inputs: InvestmentInputs; r: InvestmentResult; projectId: string; actuals: Actuals }) {
  if (!a) return <Card><EmptyState title="Không có quyền xem số liệu của tòa này" className="py-8" /></Card>;
  const period = currentPeriod();
  const cmp = comparePlanActual(inputs, r, a.periods, period);
  const occTone = a.rooms.occupancy === null ? "default" : a.rooms.occupancy >= cmp.currentPlanOccupancy - 0.02 ? "good" : a.rooms.occupancy >= cmp.currentPlanOccupancy - 0.1 ? "warn" : "bad";
  const withPlan = cmp.rows.filter((x) => x.planRevenue !== null);
  const planSum = withPlan.reduce((s, x) => s + (x.planRevenue ?? 0), 0);
  const collectedSum = withPlan.reduce((s, x) => s + x.collected, 0);
  return (
    <div className="space-y-4">
      <p className="text-sm text-slate-600">
        So kế hoạch với số liệu thật của tòa <Link href={`/buildings/${buildingId}`} className="font-medium text-brand-700 hover:underline">{buildingName ?? "đã gắn"}</Link> (chỉ đọc).
      </p>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Lấp đầy hiện tại" value={fmtPct(a.rooms.occupancy)} hint={`${a.rooms.occupied}/${a.rooms.total} phòng có khách`} tone={occTone} />
        <StatCard label="Lấp đầy kế hoạch" value={fmtPct(cmp.currentPlanOccupancy)} hint={cmp.currentPlanMonth ? `Tháng ${cmp.currentPlanMonth} của HĐ` : "Mức ổn định"} />
        <StatCard label="Kế hoạch (các kỳ dưới)" value={withPlan.length ? formatVND(planSum) : "—"} />
        <StatCard label="Đã thu (các kỳ dưới)" value={formatVND(collectedSum)} tone={withPlan.length ? (collectedSum >= planSum ? "good" : "warn") : "default"}
          hint={withPlan.length && planSum > 0 ? `đạt ${fmtPct(collectedSum / planSum, 0)} kế hoạch` : undefined} />
      </div>
      {!inputs.startDate && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
          Chưa nhập <b>ngày ký HĐ thuê nhà</b> nên chưa ghép được tháng kế hoạch với tháng thực tế.{" "}
          {can(user, "investment.manage") && <Link href={`/investment/${projectId}/edit#lease`} className="font-medium underline">Bổ sung ngày ký</Link>}
        </div>
      )}
      <Card>
        <CardHeader title="Doanh thu theo kỳ" description="Kế hoạch = tiền phòng + thu khác + mặt bằng. Thực tế = hóa đơn đã phát hành / tiền đã thu theo kỳ hóa đơn." />
        {cmp.rows.length === 0 ? (
          <EmptyState title="Chưa có số liệu" className="py-6" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-sm">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-right text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-3 py-2 text-left font-medium">Kỳ</th>
                  <th className="px-3 py-2 font-medium">Tháng KH</th>
                  <th className="px-3 py-2 font-medium">Lấp đầy KH</th>
                  <th className="px-3 py-2 font-medium">DT kế hoạch</th>
                  <th className="px-3 py-2 font-medium">Đã lập HĐ</th>
                  <th className="px-3 py-2 font-medium">Đã thu</th>
                  <th className="px-3 py-2 font-medium">Chênh lệch</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {cmp.rows.map((x) => (
                  <tr key={x.period}>
                    <td className="px-3 py-2">{periodLabel(x.period)}</td>
                    <td className="px-3 py-2 text-right text-slate-500">{x.month ?? "—"}</td>
                    <td className={cn("px-3 py-2 text-right", num)}>{x.planOccupancy === null ? "—" : fmtPct(x.planOccupancy, 0)}</td>
                    <td className={cn("px-3 py-2 text-right", num)}>{x.planRevenue === null ? "—" : formatVND(x.planRevenue, false)}</td>
                    <td className={cn("px-3 py-2 text-right", num)}>{formatVND(x.invoiced, false)}</td>
                    <td className={cn("px-3 py-2 text-right font-medium", num)}>{formatVND(x.collected, false)}</td>
                    <td className={cn("px-3 py-2 text-right", num, x.diff !== null && x.diff < 0 ? "text-red-600" : "text-emerald-700")}>
                      {x.diff === null ? "—" : `${x.diff > 0 ? "+" : ""}${formatVND(x.diff, false)}`}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
