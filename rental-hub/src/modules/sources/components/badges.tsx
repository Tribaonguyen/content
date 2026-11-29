/** Badge & chip hiển thị (server-safe). */
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { LISTING_STATUS, ROOM_FEATURES } from "@/core/labels";
import { formatDate } from "@/core/format";
import { BATCH_STATUS, IMPORT_ACTION, daysSince } from "../logic";
import type { ImportAction } from "../normalize";

export function ListingStatusBadge({ status }: { status: string }) {
  return <LabelBadge map={LISTING_STATUS} value={status} />;
}

export function ImportActionBadge({ action }: { action: string }) {
  return <LabelBadge map={IMPORT_ACTION} value={action as ImportAction} />;
}

export function BatchStatusBadge({ status }: { status: string }) {
  return <LabelBadge map={BATCH_STATUS} value={status} />;
}

/** { window: "troi", pet: "khong" } → ["Cửa sổ trời", "Thú cưng: Không"]. */
export function featureLabels(features: Record<string, unknown> | null | undefined): string[] {
  const out: string[] = [];
  for (const [k, v] of Object.entries(features ?? {})) {
    const def = ROOM_FEATURES[k as keyof typeof ROOM_FEATURES];
    if (!def || typeof v !== "string") continue;
    const opt = (def.options as Record<string, string>)[v];
    if (!opt) continue;
    out.push(k === "window" || k === "furniture" || k === "kitchen" ? opt : `${def.label}: ${opt}`);
  }
  return out;
}

export function FeatureChips({ features, className }: { features: Record<string, unknown> | null | undefined; className?: string }) {
  const labels = featureLabels(features);
  if (!labels.length) return null;
  return (
    <div className={`flex flex-wrap gap-1 ${className ?? ""}`}>
      {labels.map((l) => (
        <span key={l} className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">{l}</span>
      ))}
    </div>
  );
}

/** "28/11/2026 · 3 ngày trước" + cảnh báo khi quá hạn cập nhật. */
export function Freshness({ date, stale, label = "Chưa nhập lần nào" }: { date: Date | null; stale: boolean; label?: string }) {
  if (!date) return <Badge tone="amber">{label}</Badge>;
  const n = daysSince(date) ?? 0;
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <span className="whitespace-nowrap text-slate-700">{formatDate(date)}</span>
      {stale ? <Badge tone="amber">{n} ngày chưa cập nhật</Badge> : <span className="text-xs text-slate-400">{n === 0 ? "hôm nay" : `${n} ngày trước`}</span>}
    </span>
  );
}
