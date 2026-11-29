/**
 * Biểu đồ SVG lũy kế dòng tiền: kế hoạch (nét đứt) vs thực tế (nét liền). Không dùng thư viện.
 */
import { fmtMoneyShort } from "../logic";

type Point = { period: string; planCum: number; actualCum: number | null };

export function PlanActualChart({ points, planBreakEven, height = 200 }: { points: Point[]; planBreakEven?: string | null; height?: number }) {
  if (points.length === 0) return null;
  const W = 640;
  const H = height;
  const padL = 8;
  const padR = 8;
  const padT = 14;
  const padB = 22;
  const vals = points.flatMap((p) => [p.planCum, ...(p.actualCum !== null ? [p.actualCum] : [])]);
  const max = Math.max(0, ...vals);
  const min = Math.min(0, ...vals);
  const span = max - min || 1;
  const x = (i: number) => padL + (points.length === 1 ? 0 : (i * (W - padL - padR)) / (points.length - 1));
  const y = (v: number) => padT + ((max - v) * (H - padT - padB)) / span;
  const path = (sel: (p: Point) => number | null) => {
    let d = "";
    points.forEach((p, i) => {
      const v = sel(p);
      if (v === null) return;
      d += `${d ? "L" : "M"}${x(i).toFixed(1)},${y(v).toFixed(1)}`;
    });
    return d;
  };
  const beIdx = planBreakEven ? points.findIndex((p) => p.period === planBreakEven) : -1;
  const lastActual = [...points].reverse().find((p) => p.actualCum !== null);
  const lastActualIdx = lastActual ? points.indexOf(lastActual) : -1;
  const tickEvery = Math.max(1, Math.ceil(points.length / 8));

  return (
    <figure className="space-y-2">
      <svg viewBox={`0 0 ${W} ${H}`} className="mx-auto h-auto max-h-72 w-full" role="img" aria-label="Lũy kế dòng tiền kế hoạch và thực tế">
        <line x1={padL} x2={W - padR} y1={y(0)} y2={y(0)} stroke="#cbd5e1" strokeWidth={1} />
        {beIdx >= 0 && (
          <g>
            <line x1={x(beIdx)} x2={x(beIdx)} y1={padT} y2={H - padB} stroke="#10b981" strokeDasharray="3 3" />
            <text x={x(beIdx) + 4} y={padT + 8} fontSize={11} fill="#047857">Hòa vốn KH</text>
          </g>
        )}
        <path d={path((p) => p.planCum)} fill="none" stroke="#94a3b8" strokeWidth={2} strokeDasharray="6 4" />
        <path d={path((p) => p.actualCum)} fill="none" stroke="#0d9488" strokeWidth={3} strokeLinejoin="round" />
        {lastActual && lastActualIdx >= 0 && (
          <circle cx={x(lastActualIdx)} cy={y(lastActual.actualCum!)} r={4.5} fill="#0d9488" />
        )}
        {points.map((p, i) => (i % tickEvery === 0 ? (points.length - 1 - i >= tickEvery / 2 || i === points.length - 1) : i === points.length - 1) && (
          <text key={p.period} x={x(i)} y={H - 6} fontSize={10} fill="#64748b" textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}>
            {p.period.slice(5)}/{p.period.slice(2, 4)}
          </text>
        ))}
      </svg>
      <figcaption className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
        <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-5 border-t-2 border-dashed border-slate-400" /> Kế hoạch</span>
        <span className="inline-flex items-center gap-1.5"><span className="h-1 w-5 rounded bg-brand-600" /> Thực tế</span>
        <span>Cao nhất {fmtMoneyShort(max)} · thấp nhất {fmtMoneyShort(min)}</span>
      </figcaption>
    </figure>
  );
}
