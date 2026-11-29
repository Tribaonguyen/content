/**
 * Các khối báo cáo đầu tư (thuần hiển thị, không hook, không CSDL) — dùng chung cho trang chi tiết,
 * trang in hồ sơ và phần xem trước trong form.
 */
import type { ReactNode } from "react";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { formatNumber, formatVND } from "@/core/format";
import { ROOM_TYPES } from "@/core/labels";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";
import { CAPEX_LABEL, leaseRentForYear, type InvestmentInputs, type InvestmentResult } from "../model";
import { fmtMoneyShort, fmtMonths, fmtMultiple, fmtPct, paybackTone, type Conclusion } from "../logic";

const num = "tabular-nums whitespace-nowrap";

export function SectionTitle({ n, children, sub }: { n?: number | string; children: ReactNode; sub?: ReactNode }) {
  return (
    <div className="mb-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
      <h2 className="text-base font-bold text-slate-900 sm:text-lg">
        {n !== undefined && <span className="mr-2 text-brand-600">{n}.</span>}
        {children}
      </h2>
      {sub && <p className="text-sm text-slate-500">{sub}</p>}
    </div>
  );
}

function Metric({ label, value, hint, tone = "default", big }: { label: string; value: ReactNode; hint?: ReactNode; tone?: "default" | "good" | "warn" | "bad"; big?: boolean }) {
  const toneCls = { default: "text-slate-900", good: "text-emerald-700", warn: "text-amber-700", bad: "text-red-600" }[tone];
  return (
    <div className={cn("min-w-0 rounded-xl border border-slate-200 bg-white p-3 sm:p-4 print:break-inside-avoid print:rounded-lg print:p-2.5", big && "bg-gradient-to-br from-brand-50 to-white")}>
      <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500">{label}</p>
      <p className={cn("mt-1 font-bold leading-tight tabular-nums", big ? "text-xl @lg:text-2xl @4xl:text-3xl" : "text-lg @lg:text-xl @4xl:text-2xl", toneCls)}>{value}</p>
      {hint && <p className="mt-0.5 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

/** 1) Chỉ số chính — thẻ lớn. */
export function KeyMetrics({ inputs, r }: { inputs: InvestmentInputs; r: InvestmentResult }) {
  const N = inputs.contractMonths;
  const extra = r.totalCapitalNeeded - r.initialInvestment;
  const pbTone = paybackTone(r.paybackMonth, N);
  return (
    <div className="@container"><div className="grid grid-cols-2 gap-2 @lg:gap-3 @2xl:grid-cols-4">
      <Metric big label="Tổng vốn cần chuẩn bị" value={fmtMoneyShort(r.totalCapitalNeeded)}
        hint={<>{formatVND(r.totalCapitalNeeded)}{extra > 1000 ? ` · gồm ${fmtMoneyShort(extra)} bù lỗ` : ""}</>} />
      <Metric big label="Hoàn vốn" value={r.paybackMonth !== null ? `Tháng ${r.paybackMonth}` : "Chưa hoàn vốn"}
        tone={pbTone === "green" ? "good" : pbTone === "amber" ? "warn" : "bad"}
        hint={r.paybackMonth !== null ? `≈ ${fmtMonths(r.paybackMonth / 12)} năm · HĐ ${N} tháng` : `trong ${N} tháng HĐ`} />
      <Metric big label="LN ròng / tháng ổn định" value={fmtMoneyShort(r.stableMonthlyProfitYear1)} tone={r.stableMonthlyProfitYear1 > 0 ? "good" : "bad"}
        hint={`${formatVND(r.stableMonthlyProfitYear1)} · năm 1`} />
      <Metric big label="IRR / năm" value={fmtPct(r.irrAnnual)} tone={(r.irrAnnual ?? -1) > inputs.discountRate ? "good" : "bad"}
        hint={`So với chiết khấu ${fmtPct(inputs.discountRate, 0)}`} />
      <Metric label="Tổng LN ròng cả HĐ" value={fmtMoneyShort(r.totalNetProfit)} tone={r.totalNetProfit > 0 ? "good" : "bad"} hint={formatVND(r.totalNetProfit)} />
      <Metric label="ROI / năm" value={fmtPct(r.roiAnnual)} hint="LN ròng ÷ vốn cần ÷ số năm" />
      <Metric label={`NPV @ ${fmtPct(inputs.discountRate, 0)}`} value={fmtMoneyShort(r.npv)} tone={r.npv > 0 ? "good" : "bad"} hint={formatVND(r.npv)} />
      <Metric label="Lấp đầy hòa vốn" value={r.breakEvenOccupancy === null ? "—" : fmtPct(r.breakEvenOccupancy)}
        tone={r.breakEvenOccupancy === null || r.breakEvenOccupancy > inputs.revenue.stableOccupancy ? "bad" : inputs.revenue.stableOccupancy - r.breakEvenOccupancy < 0.15 ? "warn" : "good"}
        hint={`Ổn định kế hoạch ${fmtPct(inputs.revenue.stableOccupancy, 0)}`} />
    </div></div>
  );
}

/** 2) Kết luận nhanh. */
export function ConclusionBlock({ c }: { c: Conclusion }) {
  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 text-sm">
        <span className="text-slate-500">Đánh giá:</span>
        <Badge tone={c.verdict.tone} className="text-sm">{c.verdict.label}</Badge>
      </div>
      <ul className="space-y-1.5 text-sm text-slate-800">
        {c.points.map((p, i) => (
          <li key={i} className="flex gap-2"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-brand-600" /><span>{p}</span></li>
        ))}
      </ul>
      {c.risks.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50/70 p-3 print:break-inside-avoid">
          <p className="mb-1.5 text-xs font-semibold uppercase tracking-wide text-amber-800">Rủi ro cần lưu ý</p>
          <ul className="space-y-1 text-sm text-amber-900">
            {c.risks.map((p, i) => (
              <li key={i} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /><span>{p}</span></li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="divide-y divide-slate-100 text-sm">
      {items.map(([k, v]) => (
        <div key={k} className="flex items-baseline justify-between gap-3 py-1.5">
          <dt className="text-slate-500">{k}</dt>
          <dd className="text-right font-medium text-slate-900 tabular-nums">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** 3) Mô hình kinh doanh. */
export function BusinessModel({ inputs, r }: { inputs: InvestmentInputs; r: InvestmentResult }) {
  const { lease, revenue: rev, opex } = inputs;
  const years = Math.ceil(inputs.contractMonths / 12);
  const rentPath = Array.from({ length: years }, (_, i) => leaseRentForYear(lease, i + 1));
  const rentChanges = rentPath.map((v, i) => ({ y: i + 1, v })).filter((x, i) => i === 0 || Math.abs(x.v - rentPath[i - 1]) > 0.5);
  const otherSum = rev.otherIncomePerOccupiedRoom.reduce((s, x) => s + x.amount, 0);
  const sumAmt = (xs: { amount: number }[]) => xs.reduce((s, x) => s + x.amount, 0);
  return (
    <div className="@container"><div className="grid grid-cols-1 gap-5 @xl:grid-cols-2 @4xl:grid-cols-3 print:gap-4">
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Thuê nhà</p>
        <KV items={[
          ["Thời hạn HĐ", `${inputs.contractMonths} tháng`],
          ["Giá thuê năm 1", `${formatVND(lease.monthlyRentYear1)}/th`],
          ["Tăng giá", lease.annualIncrease > 0 ? `${fmtPct(lease.annualIncrease)}/năm` : lease.steps.length ? rentChanges.slice(1).map((c) => `N${c.y}: ${fmtMoneyShort(c.v)}`).join(" · ") : "Không tăng"],
          ["Cọc", `${formatVND(lease.depositAmount)}${inputs.refundDeposit ? " (hoàn cuối HĐ)" : " (không hoàn)"}`],
          ["Miễn tiền thuê", `${lease.freeMonths} tháng`],
          ["Trả trước lúc ký", `${lease.prepaidMonths} tháng`],
          ["Thời gian cải tạo", `${formatNumber(lease.renovationMonths, 1)} tháng`],
          ["Chi phí ký HĐ", formatVND(lease.signingCost)],
        ]} />
      </div>
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Doanh thu · {r.totalRooms} phòng</p>
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
              <th className="py-1 font-medium">Loại phòng</th><th className="py-1 pl-2 text-right font-medium">SL</th>
              <th className="py-1 pl-3 text-right font-medium">Giá cũ</th><th className="py-1 pl-3 text-right font-medium">Giá mới</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {rev.roomTypes.map((t, i) => (
              <tr key={i}>
                <td className="py-1.5 pr-2">{t.name}{t.type && ROOM_TYPES[t.type] && <span className="block text-xs text-slate-400">{ROOM_TYPES[t.type]}</span>}</td>
                <td className={cn("py-1.5 pl-2 text-right", num)}>{t.count}</td>
                <td className={cn("py-1.5 pl-3 text-right text-slate-500", num)}>{t.oldRent ? fmtMoneyShort(t.oldRent) : "—"}</td>
                <td className={cn("py-1.5 pl-3 text-right font-semibold", num)}>{fmtMoneyShort(t.rent)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <KV items={[
          ["Tăng giá phòng", `${fmtPct(rev.rentIncrease)} / 12 tháng KD`],
          ["Lấp đầy giai đoạn đầu", rev.occupancyRamp.length ? rev.occupancyRamp.map((o) => fmtPct(o, 0)).join(" → ") : "—"],
          ["Lấp đầy ổn định", fmtPct(rev.stableOccupancy, 0)],
          ["Thu khác / phòng có khách", `${formatVND(otherSum)}/th`],
          ...(rev.wholeUnitLease && rev.wholeUnitLease.monthlyRent > 0
            ? [["Mặt bằng nguyên căn", `${formatVND(rev.wholeUnitLease.monthlyRent)}/th từ T${rev.wholeUnitLease.startMonth}`] as [string, ReactNode]]
            : []),
        ]} />
      </div>
      <div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Vận hành</p>
        <KV items={[
          ["Chi cố định", `${formatVND(sumAmt(opex.fixedMonthly))}/th`],
          ["Giao tế, linh tinh", `${formatVND(sumAmt(opex.miscMonthly))}/th`],
          ["Chi theo phòng có khách", `${formatVND(sumAmt(opex.perOccupiedRoom))}/phòng`],
          ...opex.percentOfRevenue.filter((p) => p.pct > 0).map((p) => [p.name, `${fmtPct(p.pct)} doanh thu`] as [string, ReactNode]),
          ["Chiết khấu (NPV)", `${fmtPct(inputs.discountRate, 0)}/năm`],
          ["Thu hồi cuối HĐ", formatVND(inputs.salvageValue)],
        ]} />
      </div>
    </div></div>
  );
}

/** 4) Cơ cấu vốn — bảng + thanh tỷ trọng. */
const BAR_COLORS = ["#0d9488", "#2563eb", "#7c3aed", "#db2777", "#ea580c", "#ca8a04", "#16a34a", "#64748b", "#0891b2", "#9333ea", "#be123c", "#4d7c0f"];

export function CapitalStructure({ r }: { r: InvestmentResult }) {
  const lines = r.capitalStructure.filter((l) => l.amount > 0);
  return (
    <div className="space-y-3">
      <div className="flex h-4 w-full gap-0.5 overflow-hidden rounded-full bg-slate-100" aria-hidden>
        {lines.map((l, i) => (
          <div key={l.key} style={{ width: `${l.share * 100}%`, background: BAR_COLORS[i % BAR_COLORS.length] }} title={`${l.label}: ${fmtPct(l.share)}`} />
        ))}
      </div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
              <th className="py-1.5 font-medium">Hạng mục</th>
              <th className="py-1.5 text-right font-medium">Số tiền</th>
              <th className="py-1.5 pl-3 font-medium">Tỷ trọng</th>
              <th className="py-1.5 text-right font-medium">/ phòng</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {lines.map((l, i) => (
              <tr key={l.key}>
                <td className="py-1.5 pr-2">
                  <span className="mr-2 inline-block size-2.5 rounded-sm align-middle" style={{ background: BAR_COLORS[i % BAR_COLORS.length] }} />
                  {l.label}
                  {l.fromQuickEstimate === false && <span className="ml-1 text-xs text-slate-400">(chi tiết)</span>}
                </td>
                <td className={cn("py-1.5 text-right font-medium", num)}>{formatVND(l.amount)}</td>
                <td className="py-1.5 pl-3">
                  <div className="flex items-center gap-2">
                    <div className="h-1.5 w-16 overflow-hidden rounded-full bg-slate-100 sm:w-24"><div className="h-full rounded-full bg-brand-500" style={{ width: `${Math.min(100, l.share * 100)}%` }} /></div>
                    <span className={cn("text-xs text-slate-600", num)}>{fmtPct(l.share)}</span>
                  </div>
                </td>
                <td className={cn("py-1.5 text-right text-slate-600", num)}>{formatVND(l.perRoom)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t-2 border-slate-300 font-semibold">
              <td className="py-2">Vốn đầu tư ban đầu</td>
              <td className={cn("py-2 text-right", num)}>{formatVND(r.initialInvestment)}</td>
              <td className="py-2 pl-3 text-xs text-slate-500">100%</td>
              <td className={cn("py-2 text-right", num)}>{r.totalRooms > 0 ? formatVND(Math.round(r.initialInvestment / r.totalRooms)) : "—"}</td>
            </tr>
            {r.totalCapitalNeeded - r.initialInvestment > 1000 && (
              <tr className="text-slate-600">
                <td className="py-1">+ Bù lỗ giai đoạn đầu</td>
                <td className={cn("py-1 text-right", num)}>{formatVND(r.totalCapitalNeeded - r.initialInvestment)}</td>
                <td colSpan={2} />
              </tr>
            )}
            <tr className="font-bold text-brand-800">
              <td className="py-1">Tổng vốn cần chuẩn bị</td>
              <td className={cn("py-1 text-right", num)}>{formatVND(r.totalCapitalNeeded)}</td>
              <td colSpan={2} />
            </tr>
          </tfoot>
        </table>
      </div>
    </div>
  );
}

/** 5) Kết quả theo năm. */
export function YearlyTable({ r }: { r: InvestmentResult }) {
  const tot = (k: "revenue" | "leaseRent" | "opex" | "operatingProfit" | "investment" | "netCashFlow") => r.years.reduce((s, y) => s + y[k], 0);
  const cell = (v: number, strong?: boolean) => (
    <td className={cn("px-2 py-1.5 text-right", num, v < 0 && "text-red-600", strong && "font-semibold")}>{formatVND(v, false)}</td>
  );
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[720px] text-sm">
        <thead>
          <tr className="border-b border-slate-200 bg-slate-50 text-right text-xs uppercase tracking-wide text-slate-500">
            <th className="px-2 py-2 text-left font-medium">Năm</th>
            <th className="px-2 py-2 font-medium">Doanh thu</th>
            <th className="px-2 py-2 font-medium">Tiền thuê nhà</th>
            <th className="px-2 py-2 font-medium">Chi phí vận hành</th>
            <th className="px-2 py-2 font-medium">LN hoạt động</th>
            <th className="px-2 py-2 font-medium">Đầu tư / thu hồi</th>
            <th className="px-2 py-2 font-medium">Dòng tiền ròng</th>
            <th className="px-2 py-2 font-medium">Lũy kế</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {r.years.map((y) => (
            <tr key={y.year}>
              <td className="px-2 py-1.5 font-medium">Năm {y.year}</td>
              {cell(y.revenue)}{cell(y.leaseRent)}{cell(y.opex)}{cell(y.operatingProfit, true)}{cell(y.investment)}{cell(y.netCashFlow, true)}{cell(y.cumulative)}
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="border-t-2 border-slate-300 bg-slate-50 font-semibold">
            <td className="px-2 py-2">Cộng</td>
            {cell(tot("revenue"))}{cell(tot("leaseRent"))}{cell(tot("opex"))}{cell(tot("operatingProfit"))}{cell(tot("investment"))}{cell(tot("netCashFlow"))}
            <td />
          </tr>
        </tfoot>
      </table>
      <p className="mt-1 text-xs text-slate-500">Đơn vị: VND. Năm 1 gồm dòng đầu tư lúc ký HĐ (tháng 0).</p>
    </div>
  );
}

const TONE_CELL = {
  green: "bg-emerald-50 text-emerald-800",
  amber: "bg-amber-50 text-amber-800",
  red: "bg-red-50 text-red-700",
} as const;

/** 6) Độ nhạy: lấp đầy × giá phòng → số tháng hoàn vốn ước tính nhanh. */
export function SensitivityTable({ inputs, r }: { inputs: InvestmentInputs; r: InvestmentResult }) {
  const N = inputs.contractMonths;
  const s = r.sensitivity;
  const rows = [...s.cells].reverse(); // 100% ở trên
  return (
    <div className="space-y-2">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[440px] border-separate border-spacing-0.5 text-sm">
          <thead>
            <tr className="text-xs text-slate-500">
              <th className="px-2 py-1.5 text-left font-medium">Lấp đầy \ Giá phòng</th>
              {s.priceDeltas.map((d) => (
                <th key={d} className={cn("px-2 py-1.5 text-center font-semibold", d === 0 && "text-slate-900")}>{d === 0 ? "Giá KH" : `${d > 0 ? "+" : "−"}${Math.abs(d * 100)}%`}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row[0].occupancy}>
                <th className="px-2 py-1.5 text-left text-xs font-semibold text-slate-700">{fmtPct(row[0].occupancy, 0)}</th>
                {row.map((c) => {
                  const tone = paybackTone(c.paybackMonths, N);
                  return (
                    <td key={c.priceDelta} className={cn("rounded px-2 py-1.5 text-center font-semibold", num, TONE_CELL[tone], c.priceDelta === 0 && "ring-1 ring-inset ring-slate-300")}
                      title={`LN tháng ổn định: ${formatVND(c.monthlyProfit)}`}>
                      {c.paybackMonths === null ? "Lỗ" : fmtMonths(c.paybackMonths)}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
        <span><span className="mr-1 inline-block size-2.5 rounded-sm bg-emerald-200 align-middle" />≤ {Math.floor(N / 2)} tháng (½ HĐ)</span>
        <span><span className="mr-1 inline-block size-2.5 rounded-sm bg-amber-200 align-middle" />≤ {N} tháng (trong HĐ)</span>
        <span><span className="mr-1 inline-block size-2.5 rounded-sm bg-red-200 align-middle" />Vượt thời hạn HĐ / Lỗ</span>
      </div>
      <p className="text-xs text-slate-500">
        Số tháng hoàn vốn ước tính nhanh = vốn đầu tư ban đầu ({fmtMoneyShort(s.base)}) ÷ lợi nhuận tháng ổn định năm 1 tại mỗi điểm (giá phòng chỉ áp cho tiền phòng).
      </p>
    </div>
  );
}

/** Chia lợi nhuận nhà đầu tư. */
export function ProfitSharingBlock({ inputs, r }: { inputs: InvestmentInputs; r: InvestmentResult }) {
  const ps = r.profitSharing;
  if (!ps) return <p className="text-sm text-slate-500">Dự án chưa thiết lập chia lợi nhuận cho nhà đầu tư.</p>;
  const years = r.years.map((y) => y.year);
  return (
    <div className="space-y-4">
      <div className="@container"><div className="grid grid-cols-1 gap-3 @xl:grid-cols-2 @5xl:grid-cols-3">
        {ps.investors.map((inv, i) => (
          <div key={i} className="rounded-xl border border-slate-200 bg-white p-4 print:break-inside-avoid">
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-semibold text-slate-900">{inv.name}</p>
              <p className="text-xs text-slate-500">góp {fmtPct(inv.capitalPct, 0)} vốn · GĐ1 {fmtPct(inv.phase1Pct, 0)} · GĐ2 {fmtPct(inv.phase2Pct, 0)}</p>
            </div>
            <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
              <div><p className="text-xs text-slate-500">Vốn góp</p><p className={cn("font-semibold", num)}>{formatVND(inv.capital)}</p></div>
              <div><p className="text-xs text-slate-500">Tổng nhận (gồm hoàn cọc)</p><p className={cn("font-semibold", num)}>{formatVND(inv.totalReceived)}</p></div>
              <div><p className="text-xs text-slate-500">Lợi nhuận ròng</p><p className={cn("font-semibold", num, inv.netProfit >= 0 ? "text-emerald-700" : "text-red-600")}>{formatVND(inv.netProfit)}</p></div>
              <div><p className="text-xs text-slate-500">Bội số vốn</p><p className={cn("font-semibold", num)}>{fmtMultiple(inv.multiple)}</p></div>
              <div><p className="text-xs text-slate-500">ROI / năm · IRR</p><p className={cn("font-semibold", num)}>{fmtPct(inv.roiAnnual)} · {fmtPct(inv.irrAnnual)}</p></div>
              <div><p className="text-xs text-slate-500">Hoàn vốn</p><p className="font-semibold">{inv.paybackMonth !== null ? `Tháng ${inv.paybackMonth}` : "Chưa hoàn vốn"}</p></div>
            </div>
            <div className="mt-3 space-y-1 border-t border-slate-100 pt-2 text-sm">
              <p className="flex justify-between gap-2"><span className="text-slate-600">GĐ1 · tháng {inv.phase1.fromMonth}→{inv.phase1.toMonth} ({fmtPct(inv.phase1Pct, 0)})</span><b className={num}>{formatVND(inv.phase1.amount)}</b></p>
              {inv.phase2 && <p className="flex justify-between gap-2"><span className="text-slate-600">GĐ2 · tháng {inv.phase2.fromMonth}→{inv.phase2.toMonth} ({fmtPct(inv.phase2Pct, 0)})</span><b className={num}>{formatVND(inv.phase2.amount)}</b></p>}
            </div>
          </div>
        ))}
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4 print:break-inside-avoid">
          <p className="font-semibold text-slate-900">Nhà vận hành</p>
          <p className="text-xs text-slate-500">góp {fmtPct(ps.operator.capitalPct, 0)} vốn · nhận phần lợi nhuận còn lại</p>
          <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
            <div><p className="text-xs text-slate-500">Vốn góp</p><p className={cn("font-semibold", num)}>{formatVND(ps.operator.capital)}</p></div>
            <div><p className="text-xs text-slate-500">Tổng nhận</p><p className={cn("font-semibold", num)}>{formatVND(ps.operator.totalReceived)}</p></div>
            <div><p className="text-xs text-slate-500">Lợi nhuận ròng</p><p className={cn("font-semibold", num)}>{formatVND(ps.operator.netProfit)}</p></div>
          </div>
        </div>
      </div></div>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-right text-xs uppercase tracking-wide text-slate-500">
              <th className="px-2 py-2 text-left font-medium">Năm</th>
              {ps.investors.map((inv, i) => <th key={i} className="px-2 py-2 font-medium">{inv.name}</th>)}
              <th className="px-2 py-2 font-medium">Nhà vận hành</th>
              <th className="px-2 py-2 font-medium">Tổng chia</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {years.map((y, yi) => {
              const total = ps.investors.reduce((s, inv) => s + inv.byYear[yi], 0) + ps.operator.byYear[yi];
              return (
                <tr key={y}>
                  <td className="px-2 py-1.5 font-medium">Năm {y}</td>
                  {ps.investors.map((inv, i) => <td key={i} className={cn("px-2 py-1.5 text-right", num)}>{formatVND(inv.byYear[yi], false)}</td>)}
                  <td className={cn("px-2 py-1.5 text-right", num)}>{formatVND(ps.operator.byYear[yi], false)}</td>
                  <td className={cn("px-2 py-1.5 text-right font-semibold", num)}>{formatVND(total, false)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <p className="mt-1 text-xs text-slate-500">
          Chỉ chia tháng có lợi nhuận hoạt động dương (tháng lỗ được bù từ vốn đã chuẩn bị). Năm cuối gồm hoàn cọc / thu hồi {formatVND(ps.endRecovery)} chia theo % vốn góp.
          {inputs.profitSharing && ` Vốn góp tính trên tổng vốn cần chuẩn bị ${formatVND(r.totalCapitalNeeded)}.`}
        </p>
      </div>
    </div>
  );
}

/** Bảng dòng tiền theo tháng (cột như sheet). */
export function MonthlyTable({ r }: { r: InvestmentResult }) {
  const cols: { k: keyof InvestmentResult["months"][number]; label: string; strong?: boolean }[] = [
    { k: "roomRevenue", label: "Tiền phòng" },
    { k: "otherIncome", label: "Thu khác" },
    { k: "revenue", label: "Tổng doanh thu", strong: true },
    { k: "leaseRent", label: "Thuê nhà" },
    { k: "fixedCost", label: "Chi cố định" },
    { k: "miscCost", label: "Giao tế, LT" },
    { k: "perRoomCost", label: "Chi theo phòng" },
    { k: "percentCost", label: "Chi % DT" },
    { k: "totalCost", label: "Tổng chi", strong: true },
    { k: "operatingProfit", label: "LN hoạt động", strong: true },
    { k: "investment", label: "Đầu tư / thu hồi" },
    { k: "netCashFlow", label: "Dòng tiền ròng", strong: true },
    { k: "cumulative", label: "Lũy kế" },
  ];
  return (
    <div className="max-h-[70vh] overflow-auto rounded-lg border border-slate-200">
      <table className="min-w-max text-xs sm:text-sm">
        <thead className="sticky top-0 z-10 bg-slate-50">
          <tr className="text-right text-[11px] uppercase tracking-wide text-slate-500">
            <th className="sticky left-0 z-10 bg-slate-50 px-2 py-2 text-left font-medium">Tháng</th>
            <th className="px-2 py-2 font-medium">Năm</th>
            <th className="px-2 py-2 font-medium">Lấp đầy</th>
            <th className="px-2 py-2 font-medium">Phòng có khách</th>
            {cols.map((c) => <th key={c.k} className="px-2 py-2 font-medium">{c.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {r.months.map((m) => (
            <tr key={m.month} className={cn(m.month === r.paybackMonth && "bg-emerald-50", m.month > 0 && m.month % 12 === 0 && "border-b-2 border-b-slate-200")}>
              <td className={cn("sticky left-0 bg-white px-2 py-1 font-medium", m.month === r.paybackMonth && "bg-emerald-50")}>
                {m.month === 0 ? "0 · Ký HĐ" : m.month}{m.month === r.paybackMonth && <span className="ml-1 text-[10px] font-semibold text-emerald-700">hoàn vốn</span>}
              </td>
              <td className="px-2 py-1 text-right text-slate-500">{m.year || "—"}</td>
              <td className={cn("px-2 py-1 text-right", num)}>{m.month === 0 ? "—" : fmtPct(m.occupancy)}</td>
              <td className={cn("px-2 py-1 text-right", num)}>{m.month === 0 ? "—" : formatNumber(m.occupiedRooms, 2)}</td>
              {cols.map((c) => {
                const v = m[c.k] as number;
                return <td key={c.k} className={cn("px-2 py-1 text-right", num, v < 0 && "text-red-600", c.strong && "font-semibold")}>{v === 0 ? <span className="text-slate-300">0</span> : formatVND(v, false)}</td>;
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Danh sách hạng mục capex có chi tiết (cho trang chi tiết / in). */
export function CapexDetails({ inputs }: { inputs: InvestmentInputs }) {
  const cats = inputs.capex.categories.filter((c) => c.items.length > 0);
  if (!cats.length) return null;
  return (
    <div className="space-y-3">
      {cats.map((c) => (
        <div key={c.key}>
          <p className="text-sm font-semibold text-slate-800">{CAPEX_LABEL[c.key]}{c.quickEstimate != null && <span className="ml-2 text-xs font-normal text-amber-700">(đang dùng ước tính nhanh {formatVND(c.quickEstimate)})</span>}</p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <tbody className="divide-y divide-slate-100">
                {c.items.map((it, i) => (
                  <tr key={i}>
                    <td className="py-1 pr-2">{it.name}{it.note && <span className="block text-xs text-slate-400">{it.note}</span>}</td>
                    <td className={cn("py-1 text-right text-slate-600", num)}>{formatNumber(it.qty)} {it.unit}</td>
                    <td className={cn("py-1 text-right text-slate-600", num)}>× {formatVND(it.unitPrice, false)}</td>
                    <td className={cn("py-1 text-right font-medium", num)}>{formatVND(Math.round(it.qty * it.unitPrice), false)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ))}
    </div>
  );
}
