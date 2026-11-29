import Link from "next/link";
import { notFound } from "next/navigation";
import { CalendarClock, Eye, Search, ShieldAlert, Store } from "lucide-react";
import { can, requirePermission } from "@/core/auth/session";
import { formatDate, formatDateTime, formatVND, todayISO } from "@/core/format";
import { COMMISSION_STATUS, DEAL_STATUS, LEAD_SOURCES, LOST_REASONS, ROOM_TYPES, TENANT_SEGMENTS, VIEWING_OUTCOME, VIEWING_STATUS, REJECT_REASONS } from "@/core/labels";
import type { InventoryItem } from "@/core/inventory-logic";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { EmptyState, InfoList, PageHeader } from "@/components/ui/Page";
import { ButtonLink } from "@/components/ui/Button";
import { LabelBadge, Badge } from "@/components/ui/Badge";
import { ACTIVITY_TYPES, defaultViewingInput, featureLabel, one, type SearchParamsLike } from "@/modules/sales/logic";
import { getLeadDetail, listSalesPeople, suggestForLead } from "@/modules/sales/queries";
import { updateLeadAction } from "@/modules/sales/actions";
import { Budget, HoldBadge, ItemLink, StageBadge } from "@/modules/sales/components/bits";
import { InventoryPicker } from "@/modules/sales/components/InventoryPicker";
import { toCardItem } from "@/modules/sales/components/card-item";
import { ActivityForm, AssignForm, ClaimButton, ContactButtons, StageForm, ViewingResultForm } from "@/modules/sales/components/LeadActions";
import { DealForm, ReleaseHoldButton, ViewingForm, type DealItemOpt } from "@/modules/sales/components/ItemActions";
import { LeadForm } from "@/modules/sales/components/LeadForm";
import { ShareLinkRow } from "@/modules/sales/components/ShareResult";

export const metadata = { title: "Hồ sơ khách" };

const NOTICES: Record<string, string> = {
  existing: "SĐT này đã có trong danh sách của bạn — đã mở hồ sơ cũ (không tạo trùng).",
  claimed: "Khách đã có sẵn trong danh sách chưa có người nhận — bạn vừa nhận khách này.",
  reclaimed: "Khách cũ của sale khác đã quá 14 ngày không tương tác — đã chuyển cho bạn.",
};

export default async function LeadDetailPage(props: { params: Promise<{ id: string }>; searchParams: Promise<SearchParamsLike> }) {
  const user = await requirePermission("sales.view");
  const { id } = await props.params;
  const sp = await props.searchParams;
  const d = await getLeadDetail(user, id);
  if (!d) notFound();
  const { lead } = d;
  const today = todayISO();
  const canManage = can(user, "lead.manage");
  const canDeal = can(user, "deal.manage");
  const viewAll = can(user, "lead.view_all");
  const isOpen = lead.stage !== "won" && lead.stage !== "lost";
  const notice = NOTICES[one(sp.r) ?? ""];

  const [suggestions, people] = await Promise.all([
    isOpen ? suggestForLead(user, lead, 10) : Promise.resolve([]),
    viewAll ? listSalesPeople() : Promise.resolve([]),
  ]);

  // Phòng ứng viên cho hẹn xem / chốt: đang giữ + đã xem + gợi ý
  const candidates = new Map<string, InventoryItem>();
  for (const h of d.holds) if (h.active && h.item) candidates.set(h.item.key, h.item);
  for (const v of d.viewings) if (v.item) candidates.set(v.item.key, v.item);
  for (const s of suggestions) candidates.set(s.item.key, s.item);
  const itemOpts = [...candidates.values()].map((i) => ({ id: i.key, label: `${i.title} · ${formatVND(i.price)}` }));
  const dealOpts: DealItemOpt[] = [...candidates.values()].map((i) => ({
    ref: i.key, label: `${i.title} · ${formatVND(i.price)}`, price: i.price, deposit: i.depositAmount, commissionPct: i.commissionPct, isRoom: i.kind === "room",
  }));
  const must = Object.entries(lead.needs?.mustHave ?? {});
  const nice = Object.entries(lead.needs?.niceToHave ?? {});
  const contactName = lead.fullName;

  return (
    <>
      <PageHeader
        back={{ href: "/sales/leads", label: "Khách tiềm năng" }}
        title={<span className="inline-flex flex-wrap items-center gap-2">{lead.fullName} <StageBadge stage={lead.stage} /></span>}
        description={
          <span className="flex flex-wrap gap-x-3 gap-y-1">
            {lead.phone && <span className="tabular-nums">{lead.phone}</span>}
            {d.owner ? <span>Sale: <b className="text-slate-700">{d.owner.name}</b>{d.retentionUntil && ` · giữ khách đến ${formatDate(d.retentionUntil)}`}</span> : <span className="font-medium text-orange-700">Chưa có người nhận</span>}
            {lead.source && <span>Nguồn: {LEAD_SOURCES[lead.source] ?? lead.source}</span>}
          </span>
        }
        actions={canManage && isOpen && <ButtonLink href={`/sales/inventory?leadId=${lead.id}`} variant="secondary"><Store className="size-4" /> Tìm trong kho</ButtonLink>}
      />

      {notice && <div className="mb-4 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-800">{notice}</div>}
      {!d.owner && canManage && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2 text-sm text-orange-800">
          <span className="inline-flex items-center gap-1.5"><ShieldAlert className="size-4" /> Khách chưa có người nhận — nhận khách để xem SĐT đầy đủ và chăm sóc.</span>
          <ClaimButton leadId={lead.id} size="sm" />
        </div>
      )}

      {/* Thao tác nhanh: gọi / Zalo / giai đoạn */}
      <Card className="mb-4">
        <CardBody className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {d.rawPhone ? <ContactButtons leadId={lead.id} phone={d.rawPhone} zalo={lead.zalo} /> : <p className="self-center text-sm text-slate-500">SĐT đang được che.</p>}
          {canManage ? <StageForm leadId={lead.id} stage={lead.stage} lostReason={lead.lostReason} /> : <div className="self-center"><StageBadge stage={lead.stage} /></div>}
          {lead.stage === "lost" && lead.lostReason && <p className="text-sm text-slate-600 sm:col-span-2">Lý do thất bại: <b>{LOST_REASONS[lead.lostReason] ?? lead.lostReason}</b></p>}
        </CardBody>
      </Card>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
        <div className="space-y-4 lg:col-span-2">
          {isOpen && (
            <Card>
              <CardHeader title="Gợi ý phòng" description="Top 10 hợp nhu cầu — chọn rồi bấm “Gửi khách”. Hoa hồng hiển thị riêng, không ảnh hưởng thứ hạng." />
              <CardBody>
                {suggestions.length === 0 ? (
                  <EmptyState className="py-6" title="Chưa có phòng khớp tiêu chí bắt buộc" description="Nới ngân sách, bỏ bớt tiêu chí bắt buộc hoặc thêm quận."
                    action={<ButtonLink href={`/sales/inventory?leadId=${lead.id}`} variant="secondary"><Search className="size-4" /> Tìm thủ công</ButtonLink>} />
                ) : (
                  <InventoryPicker
                    compact
                    items={suggestions.map((s) => toCardItem(s.item, user.id, { score: s.score, reasons: s.reasons }))}
                    leads={[{ id: lead.id, label: contactName }]}
                    defaultLeadId={lead.id}
                    defaultTitle={`Phòng phù hợp cho ${contactName}`}
                    canShare={canManage}
                    today={today}
                  />
                )}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Lịch xem" description={`${d.viewings.length} lượt`} />
            <CardBody>
              {d.viewings.length === 0 ? <p className="text-sm text-slate-500">Chưa có lịch xem.</p> : (
                <ul className="-mx-4 divide-y divide-slate-100 sm:-mx-5">
                  {d.viewings.map((v) => (
                    <li key={v.id} className="space-y-2 px-4 py-3 sm:px-5">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <ItemLink item={v.item} />
                          <p className="text-xs text-slate-500">
                            <CalendarClock className="mr-1 inline size-3.5" />{formatDateTime(v.scheduledAt)} · {v.salesName}
                            {v.requestedViaShare && <Badge tone="teal" className="ml-1">Khách tự đặt qua link</Badge>}
                          </p>
                        </div>
                        <span className="flex gap-1"><LabelBadge map={VIEWING_STATUS} value={v.status} /><LabelBadge map={VIEWING_OUTCOME} value={v.outcome} /></span>
                      </div>
                      {v.rejectReasons.length > 0 && <p className="text-xs text-red-700">Lý do: {v.rejectReasons.map((r) => REJECT_REASONS[r] ?? r).join(", ")}</p>}
                      {v.feedback && <p className="text-xs text-slate-600">“{v.feedback}”</p>}
                      {canManage && (
                        <details className="text-sm" open={v.status === "scheduled" && v.scheduledAt < new Date()}>
                          <summary className="cursor-pointer font-medium text-brand-700">{v.status === "scheduled" ? "Ghi kết quả" : "Sửa kết quả"}</summary>
                          <div className="mt-2"><ViewingResultForm viewingId={v.id} current={v} /></div>
                        </details>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          <Card>
            <CardHeader title="Dòng thời gian chăm sóc" />
            <CardBody className="space-y-4">
              {canManage && <ActivityForm leadId={lead.id} />}
              <ol className="relative space-y-3 border-l border-slate-200 pl-4">
                {d.activities.map((a) => (
                  <li key={a.id} className="relative">
                    <span className="absolute -left-[21px] top-1.5 size-2.5 rounded-full bg-brand-500 ring-2 ring-white" />
                    <p className="text-xs text-slate-500">{formatDateTime(a.createdAt)} · {ACTIVITY_TYPES[a.type] ?? a.type}{a.userName ? ` · ${a.userName}` : " · Khách / hệ thống"}</p>
                    {a.content && <p className="whitespace-pre-line text-sm text-slate-800">{a.content}</p>}
                  </li>
                ))}
              </ol>
            </CardBody>
          </Card>
        </div>

        <div className="space-y-4">
          <Card>
            <CardHeader title="Nhu cầu" />
            <CardBody className="space-y-3">
              <InfoList className="sm:grid-cols-1" items={[
                { label: "Ngân sách", value: <Budget min={lead.budgetMin} max={lead.budgetMax} /> },
                { label: "Khu vực", value: lead.desiredAreas.join(", ") || "—" },
                { label: "Loại phòng", value: lead.roomTypes.map((t) => ROOM_TYPES[t] ?? t).join(", ") || "—" },
                { label: "Dọn vào", value: formatDate(lead.moveInDate) },
                { label: "Số người · số xe", value: `${lead.occupants} người · ${lead.vehicles} xe` },
                { label: "Bắt buộc", value: must.length ? must.map(([k, v]) => featureLabel(k, v)).join(", ") : "—" },
                { label: "Ưu tiên", value: nice.length ? nice.map(([k, v]) => featureLabel(k, v)).join(", ") : "—" },
                { label: "Nơi làm việc", value: lead.workplace ?? "—" },
                { label: "Phân khúc", value: lead.segment ? TENANT_SEGMENTS[lead.segment] ?? lead.segment : "—" },
              ]} />
              {lead.note && <p className="whitespace-pre-line rounded-lg bg-slate-50 p-2 text-sm text-slate-700">{lead.note}</p>}
              {canManage && d.phoneVisible && (
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium text-brand-700">Sửa thông tin & nhu cầu</summary>
                  <div className="mt-3">
                    <LeadForm action={updateLeadAction.bind(null, lead.id)} mode="edit" values={{ ...lead, phone: d.rawPhone }} />
                  </div>
                </details>
              )}
            </CardBody>
          </Card>

          {canManage && isOpen && (
            <Card>
              <CardHeader title="Hẹn xem" />
              <CardBody>
                {itemOpts.length ? <ViewingForm leadId={lead.id} items={itemOpts} defaultAt={defaultViewingInput(new Date())} /> : <p className="text-sm text-slate-500">Chưa có phòng gợi ý — tìm trong kho rồi hẹn xem từ trang phòng.</p>}
              </CardBody>
            </Card>
          )}

          <Card>
            <CardHeader title="Giữ chỗ" />
            <CardBody>
              {d.holds.filter((h) => h.active).length === 0 ? <p className="text-sm text-slate-500">Không có giữ chỗ đang hiệu lực. Giữ chỗ từ trang chi tiết phòng.</p> : (
                <ul className="space-y-3">
                  {d.holds.filter((h) => h.active).map((h) => (
                    <li key={h.id} className="space-y-1.5 text-sm">
                      <ItemLink item={h.item} />
                      <div><HoldBadge salesName={h.salesName} expiresAt={h.expiresAt} mine={h.salesId === user.id} /></div>
                      {(h.salesId === user.id || viewAll) && canManage && <ReleaseHoldButton holdId={h.id} />}
                    </li>
                  ))}
                </ul>
              )}
            </CardBody>
          </Card>

          {(d.deals.length > 0 || (canDeal && isOpen)) && (
            <Card>
              <CardHeader title="Chốt phòng" />
              <CardBody className="space-y-4">
                {d.deals.map((x) => (
                  <div key={x.id} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <ItemLink item={x.item} />
                      <span className="flex gap-1"><LabelBadge map={DEAL_STATUS} value={x.status} /><LabelBadge map={COMMISSION_STATUS} value={x.commissionStatus} /></span>
                    </div>
                    <p className="text-xs text-slate-600">
                      {formatDate(x.closedAt)} · tiền phòng {formatVND(x.rentAmount)} · cọc {formatVND(x.depositAmount)}{x.depositReceivedBy ? ` (${x.depositReceivedBy} giữ)` : ""}
                      <br />Hoa hồng {formatVND(x.commissionAmount)} ({x.commissionPct ?? 0}%) · đã nhận {formatVND(x.commissionReceived)} · phần sale {formatVND(x.salesShareAmount)}
                    </p>
                    {x.status === "deposited" && x.roomId && can(user, "contract.manage") && (
                      <ButtonLink href={`/contracts/new?roomId=${x.roomId}`} size="sm">Lập hợp đồng</ButtonLink>
                    )}
                  </div>
                ))}
                {canDeal && isOpen && <DealForm items={dealOpts} leadId={lead.id} canContract={can(user, "contract.manage")} />}
                {d.deals.length > 0 && <Link href="/sales/deals" className="block text-sm font-medium text-brand-700 hover:underline">Quản lý hoa hồng →</Link>}
              </CardBody>
            </Card>
          )}

          {d.collections.length > 0 && (
            <Card>
              <CardHeader title="Link đã gửi khách" />
              <CardBody>
                <ul className="space-y-3">
                  {d.collections.map((c) => (
                    <li key={c.id} className="space-y-1.5 text-sm">
                      <p className="font-medium text-slate-800">{c.title}</p>
                      <p className="text-xs text-slate-500">
                        {c.itemCount} phòng · <Eye className="inline size-3.5" /> {c.viewCount} lượt mở{c.lastViewedAt ? ` (gần nhất ${formatDateTime(c.lastViewedAt)})` : ""} · {c.expired ? <span className="text-red-600">đã hết hạn</span> : `hết hạn ${formatDate(c.expiresAt)}`}
                      </p>
                      {!c.expired && (
                        <ShareLinkRow path={`/s/${c.token}`} info={{
                          expiresAt: c.expiresAt.toISOString(), count: c.itemCount, title: c.title, message: c.message,
                          customerName: lead.fullName, customerPhone: d.rawPhone, salesName: c.creatorName, salesPhone: c.creatorPhone,
                        }} />
                      )}
                    </li>
                  ))}
                </ul>
              </CardBody>
            </Card>
          )}

          {viewAll && (
            <Card>
              <CardHeader title="Chuyển cho sale khác" />
              <CardBody><AssignForm leadId={lead.id} ownerId={d.owner?.id ?? null} people={people} /></CardBody>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}
