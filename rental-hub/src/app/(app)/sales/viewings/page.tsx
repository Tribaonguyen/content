import Link from "next/link";
import { can, requirePermission } from "@/core/auth/session";
import { todayISO } from "@/core/format";
import { VIEWING_OUTCOME, VIEWING_STATUS, REJECT_REASONS } from "@/core/labels";
import { Card } from "@/components/ui/Card";
import { EmptyState, PageHeader, TabLinks } from "@/components/ui/Page";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { ButtonLink } from "@/components/ui/Button";
import { buildQuery, dayLabel, groupByDay, one, type SearchParamsLike } from "@/modules/sales/logic";
import { countOverdueViewings, listViewings } from "@/modules/sales/queries";
import { ItemLink, StageBadge, WhenText } from "@/modules/sales/components/bits";
import { ViewingResultForm } from "@/modules/sales/components/LeadActions";

export const metadata = { title: "Lịch xem phòng" };

export default async function ViewingsPage(props: { searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const sp = await props.searchParams;
  const when = one(sp.when) === "past" ? "past" : "upcoming";
  const viewAll = can(user, "lead.view_all");
  const all = viewAll && one(sp.scope) === "all";
  const canManage = can(user, "lead.manage");
  const [rows, overdue] = await Promise.all([listViewings(user, { when, all }), countOverdueViewings(user)]);
  const today = todayISO();
  const groups = groupByDay(rows, (r) => r.scheduledAt);
  const href = (o: Record<string, string | undefined>) => `/sales/viewings${buildQuery({ when: when === "past" ? "past" : undefined, scope: all ? "all" : undefined, ...o })}`;

  return (
    <>
      <PageHeader
        title="Lịch xem phòng"
        description={overdue > 0 ? <span className="font-medium text-orange-700">{overdue} lịch đã qua chưa ghi kết quả</span> : "Ghi kết quả ngay sau khi dẫn khách — dữ liệu giúp sửa phòng & chỉnh giá."}
        actions={viewAll && (
          <div className="flex rounded-lg border border-slate-300 bg-white p-0.5 text-sm">
            <Link href={href({ scope: undefined })} className={`rounded-md px-3 py-1 ${!all ? "bg-slate-900 text-white" : "text-slate-600"}`}>Của tôi</Link>
            <Link href={href({ scope: "all" })} className={`rounded-md px-3 py-1 ${all ? "bg-slate-900 text-white" : "text-slate-600"}`}>Tất cả</Link>
          </div>
        )}
      />
      <TabLinks items={[
        { href: href({ when: undefined }), label: "Sắp tới", active: when === "upcoming" },
        { href: href({ when: "past" }), label: <>Đã qua {overdue > 0 && <span className="ml-1 rounded-full bg-orange-100 px-1.5 text-xs text-orange-700">{overdue}</span>}</>, active: when === "past" },
      ]} />

      {groups.length === 0 ? (
        <Card>
          <EmptyState title={when === "upcoming" ? "Chưa có lịch xem sắp tới" : "Chưa có lịch xem nào"}
            description="Hẹn xem từ hồ sơ khách hoặc trang chi tiết phòng."
            action={<ButtonLink href="/sales/leads" variant="secondary">Mở danh sách khách</ButtonLink>} />
        </Card>
      ) : (
        <div className="space-y-5">
          {groups.map((g) => (
            <section key={g.day}>
              <h2 className="mb-2 text-sm font-semibold text-slate-700">{dayLabel(g.day, today)} <span className="font-normal text-slate-400">· {g.items.length} lịch</span></h2>
              <Card>
                <ul className="divide-y divide-slate-100">
                  {g.items.map((v) => (
                    <li key={v.id} className="space-y-2 px-4 py-3 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0 space-y-0.5">
                          <p className="flex flex-wrap items-center gap-2 text-sm">
                            <b className="text-slate-900"><WhenText date={v.scheduledAt} /></b>
                            {v.leadVisible ? <Link href={`/sales/leads/${v.leadId}`} className="font-semibold text-slate-900 hover:text-brand-700">{v.leadName}</Link> : <span className="text-slate-500">Khách của sale khác</span>}
                            <StageBadge stage={v.leadStage} />
                          </p>
                          <p className="text-sm"><ItemLink item={v.item} /></p>
                          <p className="text-xs text-slate-500">
                            Sale dẫn: {v.salesName}{v.item?.addressApprox ? ` · ${v.item.addressApprox}` : ""}
                            {v.requestedViaShare && <Badge tone="teal" className="ml-1">Khách tự đặt qua link</Badge>}
                          </p>
                        </div>
                        <span className="flex gap-1"><LabelBadge map={VIEWING_STATUS} value={v.status} /><LabelBadge map={VIEWING_OUTCOME} value={v.outcome} /></span>
                      </div>
                      {v.rejectReasons.length > 0 && <p className="text-xs text-red-700">Lý do: {v.rejectReasons.map((r) => REJECT_REASONS[r] ?? r).join(", ")}</p>}
                      {v.feedback && v.leadVisible && <p className="text-xs text-slate-600">“{v.feedback}”</p>}
                      {canManage && v.canEdit && (
                        <details className="text-sm" open={v.status === "scheduled" && v.scheduledAt < new Date()}>
                          <summary className="cursor-pointer font-medium text-brand-700">{v.status === "scheduled" ? "Ghi kết quả" : "Sửa kết quả"}</summary>
                          <div className="mt-2"><ViewingResultForm viewingId={v.id} current={v} /></div>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              </Card>
            </section>
          ))}
        </div>
      )}
    </>
  );
}
