"use client";
/**
 * Thao tác trên hồ sơ khách: đổi giai đoạn, ghi hoạt động, nhận khách, chuyển sale, gọi/Zalo, ghi kết quả xem, hoa hồng & hủy chốt.
 */
import { useState } from "react";
import { HandHelping, MessageCircle, Phone, Send, UserCog, CheckCircle2, XCircle, FileCheck2 } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { LEAD_STAGE, LOST_REASONS, REJECT_REASONS, VIEWING_OUTCOME } from "@/core/labels";
import { formatVND } from "@/core/format";
import {
  addActivityAction, assignLeadAction, cancelDealAction, changeStageAction, claimLeadAction, markSignedAction, quickContactAction,
  recordViewingAction, updateCommissionAction,
} from "../actions";
import { ChipGroup } from "./bits";
import { PendingButton, useActionForm } from "./form-kit";

export function StageForm({ leadId, stage, lostReason }: { leadId: string; stage: string; lostReason?: string | null }) {
  const { state, pending, onSubmit } = useActionForm(changeStageAction.bind(null, leadId));
  const [value, setValue] = useState(stage);
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <div className="flex gap-2">
        <Select name="stage" value={value} onChange={(e) => setValue(e.target.value)} aria-label="Giai đoạn" className="flex-1">
          {Object.entries(LEAD_STAGE).map(([k, v]) => (
            <option key={k} value={k} disabled={k === "won" && stage !== "won"}>{v.label}{k === "won" && stage !== "won" ? " (qua Ghi nhận chốt)" : ""}</option>
          ))}
        </Select>
        <PendingButton pending={pending} variant="secondary" pendingText="..." disabled={value === stage}>Đổi</PendingButton>
      </div>
      {value === "lost" && (
        <Field label="Lý do thất bại" htmlFor="lost-reason" required error={fieldError(state, "lostReason")}>
          <Select id="lost-reason" name="lostReason" defaultValue={lostReason ?? ""} required>
            <option value="" disabled>— Chọn lý do —</option>
            {Object.entries(LOST_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      )}
      <FormMessage state={state} />
    </form>
  );
}

export function ActivityForm({ leadId }: { leadId: string }) {
  const { state, pending, onSubmit } = useActionForm(addActivityAction.bind(null, leadId), { resetOnSuccess: true });
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <ChipGroup name="type" type="radio" size="sm" selected={["note"]}
        options={[{ value: "note", label: "Ghi chú" }, { value: "call", label: "Đã gọi" }, { value: "zalo", label: "Đã nhắn Zalo" }]} />
      <Textarea name="content" rows={2} placeholder="Khách muốn xem tối nay, ưu tiên có ban công..." required aria-label="Nội dung" />
      <FormMessage state={state} />
      <PendingButton pending={pending} size="sm"><Send className="size-4" /> Ghi lại</PendingButton>
    </form>
  );
}

export function ClaimButton({ leadId, label = "Nhận khách", size = "md" }: { leadId: string; label?: string; size?: "sm" | "md" }) {
  const { state, pending, onSubmit } = useActionForm(claimLeadAction.bind(null, leadId));
  return (
    <form onSubmit={onSubmit} className="space-y-1">
      <PendingButton pending={pending} size={size} pendingText="Đang nhận..."><HandHelping className="size-4" /> {label}</PendingButton>
      {state && !state.ok && <FormMessage state={state} />}
    </form>
  );
}

export function AssignForm({ leadId, ownerId, people }: { leadId: string; ownerId: string | null; people: { id: string; name: string }[] }) {
  const { state, pending, onSubmit } = useActionForm(assignLeadAction.bind(null, leadId));
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <div className="flex gap-2">
        <Select name="ownerId" defaultValue={ownerId ?? ""} aria-label="Chuyển cho sale" className="flex-1">
          <option value="">— Chưa giao (danh sách chung) —</option>
          {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
        <PendingButton pending={pending} variant="secondary" pendingText="..."><UserCog className="size-4" /> Chuyển</PendingButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}

/** Nút gọi / Zalo: mở ứng dụng và ghi nhận hoạt động. */
export function ContactButtons({ leadId, phone, zalo }: { leadId: string; phone: string; zalo?: string | null }) {
  const z = (zalo || phone).replace(/\D/g, "");
  return (
    <div className="grid grid-cols-2 gap-2">
      <a href={`tel:${phone}`} onClick={() => { void quickContactAction(leadId, "call"); }} className={buttonClass("primary", "lg", "w-full")}>
        <Phone className="size-5" /> Gọi
      </a>
      <a href={`https://zalo.me/${z}`} target="_blank" rel="noreferrer" onClick={() => { void quickContactAction(leadId, "zalo"); }}
        className={buttonClass("secondary", "lg", "w-full border-blue-300 text-blue-700")}>
        <MessageCircle className="size-5" /> Zalo
      </a>
    </div>
  );
}

/** Ghi kết quả buổi xem: đã xem / không đến / hủy + phản hồi + lý do từ chối (chip) + ghi chú. */
export function ViewingResultForm({ viewingId, current }: {
  viewingId: string;
  current?: { status: string; outcome: string | null; rejectReasons: string[]; feedback: string | null };
}) {
  const { state, pending, onSubmit } = useActionForm(recordViewingAction.bind(null, viewingId));
  const [status, setStatus] = useState(current?.status && current.status !== "scheduled" ? current.status : "done");
  const [outcome, setOutcome] = useState(current?.outcome ?? "");
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <div className="grid grid-cols-3 gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {[["done", "Đã xem"], ["no_show", "Khách không đến"], ["cancelled", "Hủy lịch"]].map(([v, l]) => (
          <label key={v} className={cn("cursor-pointer rounded-md px-2 py-1.5 text-center font-medium", status === v ? "bg-white text-slate-900 shadow-sm" : "text-slate-500")}>
            <input type="radio" name="status" value={v} checked={status === v} onChange={() => setStatus(v)} className="sr-only" />{l}
          </label>
        ))}
      </div>
      {status === "done" && (
        <>
          <Field label="Khách phản hồi" required error={fieldError(state, "outcome")}>
            <div className="flex flex-wrap gap-2">
              {Object.entries(VIEWING_OUTCOME).map(([k, v]) => (
                <label key={k} className={cn("cursor-pointer rounded-full border px-3 py-1.5 text-sm font-medium",
                  outcome === k ? "border-brand-600 bg-brand-600 text-white" : "border-slate-300 bg-white text-slate-700")}>
                  <input type="radio" name="outcome" value={k} checked={outcome === k} onChange={() => setOutcome(k)} className="sr-only" />{v.label}
                </label>
              ))}
            </div>
          </Field>
          {(outcome === "rejected" || outcome === "considering") && (
            <Field label="Lý do chưa chốt / từ chối">
              <ChipGroup name="rejectReasons" size="sm" selected={current?.rejectReasons ?? []}
                options={Object.entries(REJECT_REASONS).map(([k, v]) => ({ value: k, label: v }))} />
            </Field>
          )}
        </>
      )}
      <Textarea name="feedback" rows={2} defaultValue={current?.feedback ?? ""} placeholder="Khách nói gì về phòng? (giúp quản lý sửa phòng / chỉnh giá)" aria-label="Ghi chú phản hồi" />
      <FormMessage state={state} />
      <PendingButton pending={pending} size="sm"><CheckCircle2 className="size-4" /> Lưu kết quả</PendingButton>
    </form>
  );
}

export function CommissionForm({ dealId, received, expected }: { dealId: string; received: number; expected: number }) {
  const { state, pending, onSubmit } = useActionForm(updateCommissionAction.bind(null, dealId));
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <div className="flex gap-2">
        <Input name="commissionReceived" defaultValue={received || ""} placeholder={`Dự kiến ${formatVND(expected)}`} aria-label="Hoa hồng đã nhận" className="flex-1" />
        <PendingButton pending={pending} variant="secondary" size="md" pendingText="...">Lưu</PendingButton>
      </div>
      <Input name="note" placeholder="Ghi chú (vd: đối tác CK đợt 1)" aria-label="Ghi chú" />
      <FormMessage state={state} />
    </form>
  );
}

export function SignDealButton({ dealId }: { dealId: string }) {
  const { state, pending, onSubmit } = useActionForm(markSignedAction.bind(null, dealId));
  return (
    <form onSubmit={onSubmit} className="space-y-1">
      <PendingButton pending={pending} variant="secondary" size="sm" pendingText="..."><FileCheck2 className="size-4" /> Đã ký HĐ</PendingButton>
      {state && !state.ok && <FormMessage state={state} />}
    </form>
  );
}

export function CancelDealForm({ dealId }: { dealId: string }) {
  const { state, pending, onSubmit } = useActionForm(cancelDealAction.bind(null, dealId));
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <Field label="Lý do hủy" htmlFor={`cancel-${dealId}`} required error={fieldError(state, "reason")}>
        <Input id={`cancel-${dealId}`} name="reason" placeholder="Khách đổi ý, bỏ cọc..." required minLength={3} />
      </Field>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="danger" size="sm" pendingText="Đang hủy..."><XCircle className="size-4" /> Hủy chốt</PendingButton>
    </form>
  );
}
