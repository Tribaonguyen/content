/**
 * Khối ghép vào trang khác qua manifest: tổng quan "/" và trang phòng "/rooms/[id]".
 */
import Link from "next/link";
import type { DashboardWidgetProps, RoomSectionProps } from "@/core/modules";
import { can } from "@/core/auth/session";
import { formatVND } from "@/core/format";
import { LEAD_STAGE } from "@/core/labels";
import { StatCard } from "@/components/ui/Page";
import { ButtonLink } from "@/components/ui/Button";
import { PIPELINE_STAGES } from "../logic";
import { getRoomSalesFeedback, getSalesMonthWidget } from "../queries";
import { ItemFeedbackView } from "./feedback";

/** Tổng quan: khách theo giai đoạn, lịch xem hôm nay, chốt & hoa hồng tháng. */
export async function SalesMonthWidget({ user }: DashboardWidgetProps) {
  const d = await getSalesMonthWidget(user);
  const total = PIPELINE_STAGES.reduce((s, k) => s + d.stages[k], 0);
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-3 gap-2">
        <StatCard label="Lịch xem hôm nay" value={d.viewingsToday} tone={d.viewingsToday ? "warn" : "default"} href="/sales/viewings" />
        <StatCard label="Chốt tháng này" value={d.deals} tone={d.deals ? "good" : "default"} href="/sales/deals" />
        <StatCard label="Hoa hồng" value={<span className="text-base">{formatVND(d.expected)}</span>} hint={`Đã nhận ${formatVND(d.received)}`} href="/sales/deals" />
      </div>
      <div>
        <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">Khách theo giai đoạn · {d.scopeLabel} ({total})</p>
        <div className="flex flex-wrap gap-1.5">
          {PIPELINE_STAGES.map((s) => (
            <Link key={s} href={`/sales/leads?stage=${s}`} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200">
              {LEAD_STAGE[s].label}: <b>{d.stages[s]}</b>
            </Link>
          ))}
        </div>
      </div>
      <Link href="/sales" className="block text-sm font-medium text-brand-700 hover:underline">Mở bảng điều khiển sale →</Link>
    </div>
  );
}

/** Trang phòng: giữ chỗ hiện tại, các lượt xem + thống kê lý do từ chối, lịch sử chốt — vòng phản hồi để sửa phòng/chỉnh giá. */
export async function RoomSalesSection({ roomId, user }: RoomSectionProps) {
  const fb = await getRoomSalesFeedback(user, roomId);
  if (!fb) return null;
  return (
    <div className="space-y-4">
      <ItemFeedbackView fb={fb} userId={user.id} showLeadLinks={can(user, "sales.view")} />
      <ButtonLink href={`/sales/inventory/room/${roomId}`} variant="secondary" size="sm">Mở trong kho phòng bán</ButtonLink>
    </div>
  );
}
