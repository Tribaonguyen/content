"use client";
/**
 * Biểu đồ đường LŨY KẾ DÒNG TIỀN theo tháng (SVG tự vẽ) — đánh dấu tháng hoàn vốn, có crosshair + tooltip khi rê/chạm.
 * Một chuỗi duy nhất → không cần chú giải (tiêu đề đã gọi tên); vùng âm/dương tô nền rất nhạt.
 */
import { useId, useMemo, useState } from "react";
import { formatVND } from "@/core/format";
import { fmtMoneyShort } from "../logic";

const W = 760;
const H = 260;
const PAD = { l: 64, r: 16, t: 16, b: 30 };

function niceTicks(min: number, max: number, count = 5): number[] {
  const span = max - min || Math.abs(max) || 1;
  const raw = span / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= count) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 1e-9; v += step) out.push(Math.round(v));
  return out;
}

export function CashflowChart({ cumulative, paybackMonth, className }: { cumulative: number[]; paybackMonth: number | null; className?: string }) {
  const clipId = useId();
  const [hover, setHover] = useState<number | null>(null);
  const N = cumulative.length - 1;
  const { ticks, x, y, path, zeroY } = useMemo(() => {
    const lo = Math.min(0, ...cumulative);
    const hi = Math.max(0, ...cumulative);
    const ticks = niceTicks(lo, hi);
    const yMin = Math.min(lo, ticks[0]);
    const yMax = Math.max(hi, ticks[ticks.length - 1]);
    const x = (m: number) => PAD.l + (N > 0 ? (m / N) * (W - PAD.l - PAD.r) : 0);
    const y = (v: number) => PAD.t + (yMax === yMin ? 0.5 : (yMax - v) / (yMax - yMin)) * (H - PAD.t - PAD.b);
    const path = cumulative.map((v, m) => `${m === 0 ? "M" : "L"}${x(m).toFixed(1)},${y(v).toFixed(1)}`).join(" ");
    return { ticks, x, y, path, zeroY: y(0) };
  }, [cumulative, N]);

  if (N < 1) return null;
  const years = Math.ceil(N / 12);
  const yearStep = years > 6 ? 2 : 1;
  const h = hover !== null ? { m: hover, v: cumulative[hover] } : null;

  function onMove(e: React.PointerEvent<SVGRectElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const px = ((e.clientX - rect.left) / rect.width) * (W - PAD.l - PAD.r);
    setHover(Math.max(0, Math.min(N, Math.round((px / (W - PAD.l - PAD.r)) * N))));
  }

  return (
    <figure className={className}>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full select-none" role="img" aria-label="Lũy kế dòng tiền theo tháng">
        <defs>
          <clipPath id={`${clipId}-pos`}><rect x={PAD.l} y={0} width={W} height={Math.max(0, zeroY)} /></clipPath>
          <clipPath id={`${clipId}-neg`}><rect x={PAD.l} y={zeroY} width={W} height={Math.max(0, H - zeroY)} /></clipPath>
        </defs>
        {/* lưới & trục */}
        {ticks.map((t) => (
          <g key={t}>
            <line x1={PAD.l} x2={W - PAD.r} y1={y(t)} y2={y(t)} stroke={t === 0 ? "#64748b" : "#e2e8f0"} strokeWidth={t === 0 ? 1 : 1} />
            <text x={PAD.l - 8} y={y(t)} textAnchor="end" dominantBaseline="middle" className="fill-slate-500 text-[11px] tabular-nums">{fmtMoneyShort(t)}</text>
          </g>
        ))}
        {Array.from({ length: Math.floor(years / yearStep) + 1 }, (_, i) => i * yearStep * 12).filter((m) => m <= N).map((m) => (
          <text key={m} x={x(m)} y={H - 10} textAnchor="middle" className="fill-slate-500 text-[11px]">{m === 0 ? "Ký HĐ" : `Năm ${m / 12}`}</text>
        ))}
        {/* vùng dương / âm */}
        <path d={`${path} L${x(N)},${zeroY} L${x(0)},${zeroY} Z`} fill="#10b981" fillOpacity={0.1} clipPath={`url(#${clipId}-pos)`} />
        <path d={`${path} L${x(N)},${zeroY} L${x(0)},${zeroY} Z`} fill="#ef4444" fillOpacity={0.08} clipPath={`url(#${clipId}-neg)`} />
        <path d={path} fill="none" stroke="#0d9488" strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
        {/* tháng hoàn vốn */}
        {paybackMonth !== null && paybackMonth <= N && (
          <g>
            <line x1={x(paybackMonth)} x2={x(paybackMonth)} y1={PAD.t} y2={H - PAD.b} stroke="#0f766e" strokeDasharray="4 4" strokeWidth={1} />
            <circle cx={x(paybackMonth)} cy={y(cumulative[paybackMonth])} r={5} fill="#0d9488" stroke="#fff" strokeWidth={2} />
            <text x={x(paybackMonth) + 8} y={PAD.t + 12} className="fill-slate-700 text-[12px] font-semibold">{`Hoàn vốn tháng ${paybackMonth}`}</text>
          </g>
        )}
        {/* crosshair */}
        {h && (
          <g pointerEvents="none">
            <line x1={x(h.m)} x2={x(h.m)} y1={PAD.t} y2={H - PAD.b} stroke="#94a3b8" strokeWidth={1} />
            <circle cx={x(h.m)} cy={y(h.v)} r={4.5} fill="#0d9488" stroke="#fff" strokeWidth={2} />
          </g>
        )}
        <rect
          x={PAD.l} y={PAD.t} width={W - PAD.l - PAD.r} height={H - PAD.t - PAD.b} fill="transparent"
          onPointerMove={onMove} onPointerDown={onMove} onPointerLeave={() => setHover(null)}
        />
      </svg>
      <figcaption className="mt-1 flex min-h-5 flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        {h ? (
          <span className="text-slate-700">
            <b>Tháng {h.m}</b>{h.m > 0 ? ` (năm ${Math.ceil(h.m / 12)})` : " (ký HĐ)"} · Lũy kế{" "}
            <b className={h.v >= 0 ? "text-emerald-700" : "text-red-600"}>{formatVND(h.v)}</b>
          </span>
        ) : (
          <span>Rê / chạm vào biểu đồ để xem lũy kế từng tháng.</span>
        )}
        <span>Đơn vị: VND</span>
      </figcaption>
    </figure>
  );
}
