"use client";
/**
 * Form thao tác trên mặt hàng / khách: giữ chỗ, nhả, hẹn xem, thêm vào bộ sưu tập, ghi nhận chốt.
 */
import { useMemo, useState } from "react";
import { CalendarPlus, FilePlus2, FolderPlus, Handshake, Lock, Unlock } from "lucide-react";
import { Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { ButtonLink } from "@/components/ui/Button";
import { formatVND, parseMoney } from "@/core/format";
import { DEFAULT_SALES_SHARE_PCT, DEPOSIT_HOLDERS, HOLD_DEFAULT_HOURS, computeCommission, computeSalesShare, toLocalDateTimeInput } from "../logic";
import { addToCollectionAction, createDealAction, createHoldAction, createViewingAction, releaseHoldAction } from "../actions";
import { PendingButton, useActionForm } from "./form-kit";

type Opt = { id: string; label: string };

export function HoldForm({ itemRef, leads, defaultLeadId, fixedLead }: { itemRef: string; leads: Opt[]; defaultLeadId?: string; fixedLead?: boolean }) {
  const { state, pending, onSubmit } = useActionForm(createHoldAction);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="item" value={itemRef} />
      {fixedLead ? <input type="hidden" name="leadId" value={defaultLeadId ?? ""} /> : (
        <Field label="Giữ cho khách" htmlFor="hold-lead">
          <Select id="hold-lead" name="leadId" defaultValue={defaultLeadId ?? ""}>
            <option value="">— Chưa gắn khách —</option>
            {leads.map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </Select>
        </Field>
      )}
      <div className="grid grid-cols-[8rem_1fr] gap-2">
        <Field label="Thời gian" htmlFor="hold-hours" error={fieldError(state, "hours")}>
          <Select id="hold-hours" name="hours" defaultValue={String(HOLD_DEFAULT_HOURS)}>
            {[1, 2, 4, 8, 12, 24].map((h) => <option key={h} value={h}>{h} giờ</option>)}
          </Select>
        </Field>
        <Field label="Ghi chú" htmlFor="hold-note">
          <Input id="hold-note" name="note" placeholder="Khách hẹn chuyển cọc chiều nay" maxLength={300} />
        </Field>
      </div>
      <FormMessage state={state} />
      <PendingButton pending={pending} pendingText="Đang giữ..." className="w-full"><Lock className="size-4" /> Giữ chỗ</PendingButton>
    </form>
  );
}

export function ReleaseHoldButton({ holdId, label = "Nhả giữ chỗ" }: { holdId: string; label?: string }) {
  const { state, pending, onSubmit } = useActionForm(releaseHoldAction.bind(null, holdId));
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <PendingButton pending={pending} variant="secondary" size="sm" pendingText="Đang nhả..."><Unlock className="size-4" /> {label}</PendingButton>
      <FormMessage state={state} />
    </form>
  );
}

/** Hẹn xem: chọn khách (trang phòng) hoặc chọn phòng (trang khách). */
export function ViewingForm({ itemRef, items, leadId, leads }: { itemRef?: string; items?: Opt[]; leadId?: string; leads?: Opt[] }) {
  const { state, pending, onSubmit } = useActionForm(createViewingAction, { resetOnSuccess: true });
  const defaultAt = useMemo(() => {
    const d = new Date(Date.now() + 2 * 3_600_000);
    d.setMinutes(0, 0, 0);
    return toLocalDateTimeInput(d);
  }, []);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {itemRef && <input type="hidden" name="item" value={itemRef} />}
      {leadId && <input type="hidden" name="leadId" value={leadId} />}
      {!leadId && (
        <Field label="Khách" htmlFor="v-lead" required error={fieldError(state, "leadId")}>
          <Select id="v-lead" name="leadId" defaultValue="" required>
            <option value="" disabled>— Chọn khách —</option>
            {(leads ?? []).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </Select>
        </Field>
      )}
      {!itemRef && (
        <Field label="Phòng" htmlFor="v-item" required error={fieldError(state, "item")}>
          <Select id="v-item" name="item" defaultValue="" required>
            <option value="" disabled>— Chọn phòng —</option>
            {(items ?? []).map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
          </Select>
        </Field>
      )}
      <Field label="Thời gian xem" htmlFor="v-at" required error={fieldError(state, "scheduledAt")}>
        <Input id="v-at" name="scheduledAt" type="datetime-local" defaultValue={defaultAt} required />
      </Field>
      <Field label="Ghi chú" htmlFor="v-note">
        <Input id="v-note" name="note" placeholder="Hẹn ở cổng, gọi trước 15 phút..." maxLength={500} />
      </Field>
      <FormMessage state={state} />
      <PendingButton pending={pending} className="w-full"><CalendarPlus className="size-4" /> Hẹn xem</PendingButton>
    </form>
  );
}

export function AddToCollectionForm({ itemRef, collections }: { itemRef: string; collections: Opt[] }) {
  const { state, pending, onSubmit } = useActionForm(addToCollectionAction);
  if (!collections.length) return <p className="text-sm text-slate-500">Chưa có bộ sưu tập còn hạn — dùng “Gửi khách” để tạo mới.</p>;
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="item" value={itemRef} />
      <div className="flex gap-2">
        <Select name="collectionId" defaultValue={collections[0].id} aria-label="Bộ sưu tập" className="flex-1">
          {collections.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
        </Select>
        <PendingButton pending={pending} variant="secondary" pendingText="..."><FolderPlus className="size-4" /> Thêm</PendingButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

export type DealItemOpt = { ref: string; label: string; price: number; deposit: number | null; commissionPct: number | null; isRoom: boolean };

/** Ghi nhận chốt: tiền phòng (mặc định giá), cọc, ai cầm cọc, thời hạn, ngày vào, % hoa hồng → tự tính hoa hồng & phần sale. */
export function DealForm({ items, leads, leadId, canContract }: { items: DealItemOpt[]; leads?: Opt[]; leadId?: string; canContract: boolean }) {
  const { state, pending, onSubmit } = useActionForm<{ dealId: string; roomId: string | null }>(createDealAction);
  const [ref, setRef] = useState(items[0]?.ref ?? "");
  const item = items.find((i) => i.ref === ref) ?? items[0];
  const [rentText, setRentText] = useState("");
  const [pctText, setPctText] = useState("");
  const [shareText, setShareText] = useState(String(DEFAULT_SALES_SHARE_PCT));
  const rent = (rentText ? parseMoney(rentText) : null) ?? item?.price ?? 0;
  const pct = pctText !== "" ? Number(pctText) : item?.commissionPct ?? 0;
  const commission = computeCommission(rent, Number.isFinite(pct) ? pct : 0);
  const share = computeSalesShare(commission, Number(shareText) || 0);

  if (state?.ok && state.data) {
    return (
      <div className="space-y-3">
        <FormMessage state={state} />
        {state.data.roomId && canContract && (
          <ButtonLink href={`/contracts/new?roomId=${state.data.roomId}`} className="w-full"><FilePlus2 className="size-4" /> Lập hợp đồng</ButtonLink>
        )}
        <ButtonLink href="/sales/deals" variant="secondary" className="w-full">Xem chốt & hoa hồng</ButtonLink>
      </div>
    );
  }
  if (!item) return <p className="text-sm text-slate-500">Chưa có phòng để chốt — hẹn xem hoặc giữ chỗ trước.</p>;

  return (
    <form onSubmit={onSubmit} className="space-y-3">
      {leadId && <input type="hidden" name="leadId" value={leadId} />}
      {items.length === 1 ? <input type="hidden" name="item" value={item.ref} /> : (
        <Field label="Phòng chốt" htmlFor="d-item" required>
          <Select id="d-item" name="item" value={ref} onChange={(e) => { setRef(e.target.value); setRentText(""); setPctText(""); }}>
            {items.map((i) => <option key={i.ref} value={i.ref}>{i.label}</option>)}
          </Select>
        </Field>
      )}
      {!leadId && (
        <Field label="Khách" htmlFor="d-lead" required error={fieldError(state, "leadId")}>
          <Select id="d-lead" name="leadId" defaultValue="" required>
            <option value="" disabled>— Chọn khách —</option>
            {(leads ?? []).map((l) => <option key={l.id} value={l.id}>{l.label}</option>)}
          </Select>
        </Field>
      )}
      <FormGrid className="grid-cols-2 gap-3">
        <Field label="Tiền phòng" htmlFor="d-rent" error={fieldError(state, "rentAmount")} hint={`Mặc định ${formatVND(item.price)}`}>
          <Input id="d-rent" name="rentAmount" value={rentText} onChange={(e) => setRentText(e.target.value)} placeholder={String(item.price)} inputMode="text" />
        </Field>
        <Field label="Tiền cọc" htmlFor="d-dep" error={fieldError(state, "depositAmount")}>
          <Input id="d-dep" name="depositAmount" defaultValue={item.deposit ?? ""} key={`dep-${item.ref}`} placeholder="4tr5" />
        </Field>
        <Field label="Ai cầm cọc" htmlFor="d-holder">
          <Select id="d-holder" name="depositReceivedBy" defaultValue={item.isRoom ? "Công ty" : "Đối tác"} key={`h-${item.ref}`}>
            {DEPOSIT_HOLDERS.map((h) => <option key={h} value={h}>{h}</option>)}
          </Select>
        </Field>
        <Field label="Thời hạn (tháng)" htmlFor="d-term" error={fieldError(state, "termMonths")}>
          <Input id="d-term" name="termMonths" type="number" min={1} max={120} defaultValue={12} />
        </Field>
        <Field label="Ngày vào ở" htmlFor="d-move" error={fieldError(state, "moveInDate")}>
          <Input id="d-move" name="moveInDate" type="date" />
        </Field>
        <Field label="Ngày chốt" htmlFor="d-closed" error={fieldError(state, "closedAt")}>
          <Input id="d-closed" name="closedAt" type="date" />
        </Field>
        <Field label="% hoa hồng" htmlFor="d-pct" error={fieldError(state, "commissionPct")} hint="% của 1 tháng tiền phòng">
          <Input id="d-pct" name="commissionPct" type="number" min={0} max={300} value={pctText} onChange={(e) => setPctText(e.target.value)} placeholder={String(item.commissionPct ?? 0)} />
        </Field>
        <Field label="% phần sale" htmlFor="d-share" error={fieldError(state, "salesSharePct")}>
          <Input id="d-share" name="salesSharePct" type="number" min={0} max={100} value={shareText} onChange={(e) => setShareText(e.target.value)} />
        </Field>
      </FormGrid>
      <div className="grid grid-cols-2 gap-2 rounded-lg bg-amber-50 p-3 text-sm ring-1 ring-amber-200">
        <div><p className="text-xs text-amber-800">Hoa hồng dự kiến</p><p className="font-bold tabular-nums text-amber-900">{formatVND(commission)}</p></div>
        <div><p className="text-xs text-amber-800">Phần sale</p><p className="font-bold tabular-nums text-amber-900">{formatVND(share)}</p></div>
      </div>
      <Field label="Ghi chú" htmlFor="d-note"><Textarea id="d-note" name="note" rows={2} /></Field>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="success" className="w-full" pendingText="Đang ghi nhận..."><Handshake className="size-4" /> Ghi nhận chốt</PendingButton>
      {item.isRoom && <p className="text-xs text-slate-500">Phòng nội bộ sẽ chuyển sang “Đã cọc / giữ chỗ”, các giữ chỗ khác của phòng được nhả.</p>}
    </form>
  );
}
