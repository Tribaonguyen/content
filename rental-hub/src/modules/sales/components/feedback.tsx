/**
 * Vòng phản hồi theo phòng: lượt xem, kết quả, lý do từ chối, lịch sử chốt — để quản lý sửa phòng / chỉnh giá.
 */
import Link from "next/link";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { COMMISSION_STATUS, DEAL_STATUS, REJECT_REASONS, VIEWING_OUTCOME, VIEWING_STATUS } from "@/core/labels";
import { formatDate, formatDateTime, formatVND } from "@/core/format";
import type { getItemFeedback } from "../queries";
import { HoldBadge } from "./bits";

type Feedback = Awaited<ReturnType<typeof getItemFeedback>>;

export function RejectBars({ stats, total }: { stats: Feedback["rejectStats"]; total: number }) {
  if (!stats.length) return <p className="text-sm text-slate-500">Chưa có lý do từ chối nào được ghi nhận.</p>;
  const max = Math.max(...stats.map((s) => s.count));
  return (
    <ul className="space-y-1.5">
      {stats.map((s) => (
        <li key={s.reason} className="grid grid-cols-[minmax(0,9rem)_1fr_auto] items-center gap-2 text-sm">
          <span className="truncate text-slate-700">{REJECT_REASONS[s.reason] ?? s.reason}</span>
          <span className="h-2 rounded-full bg-slate-100">
            <span className="block h-2 rounded-full bg-red-400" style={{ width: `${Math.max(8, (s.count / max) * 100)}%` }} />
          </span>
          <span className="tabular-nums text-xs text-slate-500">{s.count}{total ? ` · ${Math.round((s.count / total) * 100)}%` : ""}</span>
        </li>
      ))}
    </ul>
  );
}

export function ItemFeedbackView({ fb, userId, showLeadLinks = true }: { fb: Feedback; userId: string; showLeadLinks?: boolean }) {
  const outcomeEntries = Object.entries(fb.outcomes);
  return (
    <div className="space-y-5">
      {fb.hold && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <HoldBadge salesName={fb.hold.salesName} expiresAt={fb.hold.expiresAt} mine={fb.hold.salesId === userId} />
          {fb.hold.leadName && <span className="text-slate-600">cho khách {fb.hold.leadName}</span>}
        </div>
      )}
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-xl font-bold tabular-nums">{fb.total}</p><p className="text-xs text-slate-500">Lượt hẹn xem</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-xl font-bold tabular-nums">{fb.done}</p><p className="text-xs text-slate-500">Đã xem</p></div>
        <div className="rounded-lg bg-slate-50 p-2"><p className="text-xl font-bold tabular-nums">{fb.noShow}</p><p className="text-xs text-slate-500">Không đến</p></div>
      </div>
      {outcomeEntries.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {outcomeEntries.map(([k, n]) => (
            <Badge key={k} tone={VIEWING_OUTCOME[k]?.tone ?? "gray"}>{VIEWING_OUTCOME[k]?.label ?? k}: {n}</Badge>
          ))}
        </div>
      )}
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Lý do khách từ chối</p>
        <RejectBars stats={fb.rejectStats} total={fb.done} />
      </div>
      {fb.viewings.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Các lượt xem gần đây</p>
          <ul className="-mx-4 divide-y divide-slate-100 sm:-mx-5">
            {fb.viewings.slice(0, 10).map((v) => (
              <li key={v.id} className="space-y-1 px-4 py-2 text-sm sm:px-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-slate-800">
                    {formatDateTime(v.scheduledAt)} · {v.salesName}
                    {v.leadName && (showLeadLinks
                      ? <> · <Link href={`/sales/leads/${v.leadId}`} className="text-brand-700 hover:underline">{v.leadName}</Link></>
                      : <> · {v.leadName}</>)}
                  </span>
                  <span className="flex gap-1">
                    <LabelBadge map={VIEWING_STATUS} value={v.status} />
                    <LabelBadge map={VIEWING_OUTCOME} value={v.outcome} />
                  </span>
                </div>
                {v.rejectReasons.length > 0 && (
                  <p className="text-xs text-red-700">Lý do: {v.rejectReasons.map((r) => REJECT_REASONS[r] ?? r).join(", ")}</p>
                )}
                {v.feedback && <p className="text-xs text-slate-500">“{v.feedback}”</p>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {fb.deals.length > 0 && (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Lịch sử chốt</p>
          <ul className="space-y-1.5">
            {fb.deals.map((d) => (
              <li key={d.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
                <span className="text-slate-700">{formatDate(d.closedAt)} · {d.salesName}{d.leadName ? ` · ${d.leadName}` : ""} · <span className="tabular-nums">{formatVND(d.rentAmount)}</span></span>
                <span className="flex gap-1"><LabelBadge map={DEAL_STATUS} value={d.status} /><LabelBadge map={COMMISSION_STATUS} value={d.commissionStatus} /></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
