/** Bảng giá thị trường (Server Component): bảng trên desktop, thẻ khu vực trên điện thoại. */
import { formatVND, formatVNDShort } from "@/core/format";
import { ROOM_TYPES } from "@/core/labels";
import type { MarketRow, PriceStats } from "@/core/market-logic";
import { Table, TBody, TD, TH, THead, TR } from "@/components/ui/Table";
import { cn } from "@/components/ui/cn";
import { groupByArea, type Valuation } from "../logic";

const HIDDEN_TEXT = "Chưa đủ dữ liệu (< 3 HĐ)";

function Range({ s, kind }: { s: PriceStats; kind: "closed" | "asking" }) {
  if (s.hidden) return <span className="text-xs text-slate-400">{HIDDEN_TEXT}</span>;
  if (!s.count || s.median === null) return <span className="text-xs text-slate-300">—</span>;
  return (
    <span className="inline-flex flex-col" title={`P25 ${formatVND(s.p25)} · trung vị ${formatVND(s.median)} · P75 ${formatVND(s.p75)}`}>
      <span className={cn("font-semibold tabular-nums", kind === "closed" ? "text-slate-900" : "text-slate-700")}>{formatVNDShort(s.median)}</span>
      <span className="text-[11px] tabular-nums text-slate-500">{formatVNDShort(s.p25)} – {formatVNDShort(s.p75)} · n={s.count}</span>
    </span>
  );
}

/** % rao vs chốt — ẩn khi giá chốt bị ẩn (nếu không sẽ suy ngược được giá chốt). */
function Diff({ pct, hidden }: { pct: number | null; hidden?: boolean }) {
  if (pct === null || hidden) return <span className="text-slate-300">—</span>;
  return <span className={cn("tabular-nums font-medium", pct > 10 ? "text-red-600" : pct > 0 ? "text-amber-700" : "text-emerald-700")}>{pct > 0 ? "+" : ""}{pct.toLocaleString("vi-VN")}%</span>;
}

const perM2 = (v: number | null | undefined) => (v ? `${formatVNDShort(Math.round(v))}/m²` : "—");

export function MarketTable({ rows, areaLabel }: { rows: MarketRow[]; areaLabel: string }) {
  return (
    <Table>
      <THead>
        <tr>
          <TH>{areaLabel}</TH><TH>Loại phòng</TH>
          <TH>Giá CHỐT <span className="normal-case text-slate-400">(TV · P25–P75)</span></TH>
          <TH>Giá RAO <span className="normal-case text-slate-400">(TV · P25–P75)</span></TH>
          <TH className="text-right">Rao vs chốt</TH><TH className="text-right">Giá/m² (chốt · rao)</TH>
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => (
          <TR key={`${r.area}|${r.roomType}`}>
            <TD className="font-medium text-slate-900">{r.area}</TD>
            <TD>{ROOM_TYPES[r.roomType] ?? r.roomType}</TD>
            <TD><Range s={r.closed} kind="closed" /></TD>
            <TD><Range s={r.asking} kind="asking" /></TD>
            <TD className="text-right"><Diff pct={r.askingVsClosedPct} hidden={r.closed.hidden} /></TD>
            <TD className="whitespace-nowrap text-right text-xs tabular-nums text-slate-600">{r.closed.hidden ? "—" : perM2(r.closed.medianPerM2)} · {perM2(r.asking.medianPerM2)}</TD>
          </TR>
        ))}
      </TBody>
    </Table>
  );
}

export function MarketCards({ rows }: { rows: MarketRow[] }) {
  return (
    <div className="space-y-3">
      {groupByArea(rows).map((g) => (
        <div key={g.area} className="rounded-xl border border-slate-200 bg-white shadow-sm">
          <p className="border-b border-slate-100 px-4 py-2 font-semibold text-slate-900">{g.area}</p>
          <ul className="divide-y divide-slate-100">
            {g.rows.map((r) => (
              <li key={r.roomType} className="px-4 py-2.5">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-sm font-medium text-slate-800">{ROOM_TYPES[r.roomType] ?? r.roomType}</p>
                  <Diff pct={r.askingVsClosedPct} hidden={r.closed.hidden} />
                </div>
                <div className="mt-1 grid grid-cols-2 gap-2 text-sm">
                  <div><p className="text-[11px] uppercase text-slate-400">Giá chốt</p><Range s={r.closed} kind="closed" /></div>
                  <div><p className="text-[11px] uppercase text-slate-400">Giá rao</p><Range s={r.asking} kind="asking" /></div>
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
}

export function ValuationResult({ v, areaName, roomType, areaM2 }: { v: Valuation; areaName: string; roomType: string; areaM2: number | null }) {
  const typeLabel = ROOM_TYPES[roomType] ?? roomType;
  if (!v.basis) {
    return (
      <div className="rounded-lg bg-slate-50 px-3 py-3 text-sm text-slate-600">
        Chưa đủ dữ liệu cho <b>{typeLabel}</b> ở <b>{areaName}</b>. Thử khu vực lân cận hoặc nhóm theo quận/khu vực khác.
      </div>
    );
  }
  return (
    <div className="space-y-2 rounded-lg bg-brand-50 px-4 py-3 ring-1 ring-brand-200">
      <p className="text-sm text-brand-900">{typeLabel} · {areaName}{areaM2 ? ` · ${areaM2} m²` : ""}</p>
      <p className="text-2xl font-bold tabular-nums text-brand-900">
        {formatVNDShort(v.low)} – {formatVNDShort(v.high)}
        <span className="ml-2 text-base font-medium text-brand-800">(trung vị {formatVND(v.mid)})</span>
      </p>
      {v.byArea !== null && <p className="text-sm text-brand-900">Theo diện tích: ≈ <b>{formatVND(v.byArea)}</b> (trung vị giá/m² × {areaM2} m²)</p>}
      <p className="text-xs text-brand-800">
        Dựa trên {v.count} {v.basis === "closed" ? "hợp đồng thật (giá CHỐT)" : "tin đang rao (giá RAO — chưa đủ HĐ thật, nên trả giá thấp hơn)"}
        {v.basis === "closed" && v.askingVsClosedPct !== null ? ` · giá rao đang cao hơn chốt ${v.askingVsClosedPct}%` : ""}.
      </p>
    </div>
  );
}
