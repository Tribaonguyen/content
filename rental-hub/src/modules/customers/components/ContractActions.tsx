"use client";
import { useState } from "react";
import { UserMinus } from "lucide-react";
import { Field, FormGrid, Input } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { formatDate, formatVND, parseMoney } from "@/core/format";
import {
  addMemberAction, cancelNoticeAction, extendContractAction, giveNoticeAction, removeMemberAction,
  setOccupantsAction, updateServicesAction,
} from "../actions";
import { PendingButton, useActionForm } from "./form-kit";
import {
  PersonFields, ServiceLinesEditor, TenantPicker, emptyPerson, personPayload,
  type PersonDraft, type ServiceLine, type ServiceOption, type TenantOption,
} from "./contract-fields";

export function NoticeForm({ contractId, today, defaultMoveOut }: { contractId: string; today: string; defaultMoveOut: string }) {
  const { state, pending, onSubmit } = useActionForm(giveNoticeAction);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="contractId" value={contractId} />
      <FormGrid>
        <Field label="Ngày khách báo" htmlFor="noticeDate" required error={fieldError(state, "noticeDate")}>
          <Input id="noticeDate" name="noticeDate" type="date" defaultValue={today} required />
        </Field>
        <Field label="Ngày dự kiến trả phòng" htmlFor="moveOutDate" required error={fieldError(state, "moveOutDate")}
          hint="Phòng chuyển “Sắp trống” — sales thấy ngày trống để dẫn khách">
          <Input id="moveOutDate" name="moveOutDate" type="date" defaultValue={defaultMoveOut} required />
        </Field>
      </FormGrid>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="secondary" className="w-full sm:w-auto">Ghi nhận báo trả</PendingButton>
    </form>
  );
}

export function CancelNoticeForm({ contractId }: { contractId: string }) {
  const { state, pending, onSubmit } = useActionForm(cancelNoticeAction);
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="contractId" value={contractId} />
      <p className="text-sm text-slate-600">Khách đổi ý, tiếp tục ở: phòng trở lại trạng thái “Đang ở”.</p>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="secondary" className="w-full sm:w-auto">Hủy báo trả</PendingButton>
    </form>
  );
}

export function ExtendForm({ contractId, currentEnd, currentRent, suggestedEnd }: {
  contractId: string; currentEnd: string | null; currentRent: number; suggestedEnd: string;
}) {
  const { state, pending, onSubmit } = useActionForm(extendContractAction);
  const [rent, setRent] = useState("");
  const parsed = rent.trim() ? parseMoney(rent) : undefined;
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="contractId" value={contractId} />
      <FormGrid>
        <Field label="Ngày kết thúc mới" htmlFor="newEndDate" required error={fieldError(state, "newEndDate")}
          hint={`Hiện tại: ${formatDate(currentEnd)}`}>
          <Input id="newEndDate" name="newEndDate" type="date" defaultValue={suggestedEnd} required />
        </Field>
        <Field label="Tiền phòng mới (tùy chọn)" htmlFor="newRent" error={fieldError(state, "newRent")}
          hint={parsed === null ? <span className="text-red-600">Không đọc được số tiền</span>
            : parsed !== undefined ? `= ${formatVND(parsed)} (áp dụng hóa đơn lập sau)` : `Bỏ trống = giữ ${formatVND(currentRent)}`}>
          <Input id="newRent" name="newRent" inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="vd 4tr5" />
        </Field>
      </FormGrid>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="secondary" className="w-full sm:w-auto">Gia hạn hợp đồng</PendingButton>
    </form>
  );
}

export function ServicesForm({ contractId, options, initial, occupants }: {
  contractId: string; options: ServiceOption[]; initial: ServiceLine[]; occupants: number;
}) {
  const { state, pending, onSubmit } = useActionForm(updateServicesAction);
  const [lines, setLines] = useState(initial);
  const payload = {
    contractId,
    services: lines.map((l) => ({ serviceId: l.serviceId, enabled: l.enabled, quantity: l.quantity, unitPrice: l.unitPrice || undefined })),
  };
  const errorFor = (serviceId: string, field: "quantity" | "unitPrice") =>
    fieldError(state, `services.${lines.findIndex((l) => l.serviceId === serviceId)}.${field}`);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <ServiceLinesEditor options={options} lines={lines} onChange={setLines} occupants={occupants} errorFor={errorFor} />
      <p className="text-xs text-slate-500">Thay đổi áp dụng cho các hóa đơn lập sau, không sửa hóa đơn đã phát hành.</p>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="secondary" className="w-full sm:w-auto">Lưu dịch vụ</PendingButton>
    </form>
  );
}

export function AddMemberForm({ contractId, tenantOptions, excludeIds }: {
  contractId: string; tenantOptions: TenantOption[]; excludeIds: string[];
}) {
  const { state, pending, onSubmit } = useActionForm(addMemberAction);
  const [mode, setMode] = useState<"new" | "existing">("new");
  const [tenantId, setTenantId] = useState("");
  const [person, setPerson] = useState<PersonDraft>(emptyPerson);
  const payload = {
    contractId, mode,
    tenantId: mode === "existing" ? tenantId : undefined,
    person: mode === "new" ? personPayload(person) : undefined,
  };
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />
      <div className="grid grid-cols-2 gap-2">
        {([["new", "Người mới"], ["existing", "Khách có sẵn"]] as const).map(([k, label]) => (
          <button key={k} type="button" onClick={() => setMode(k)} aria-pressed={mode === k}
            disabled={k === "existing" && tenantOptions.length === 0}
            className={cn(buttonClass(mode === k ? "primary" : "secondary", "sm"), "w-full")}>{label}</button>
        ))}
      </div>
      {mode === "new" ? (
        <PersonFields idPrefix="add-member" value={person} onChange={setPerson} errorFor={(f) => fieldError(state, `person.${f}`)} />
      ) : (
        <TenantPicker id="add-member-picker" options={tenantOptions} value={tenantId} onChange={setTenantId}
          exclude={excludeIds} error={fieldError(state, "tenantId")} />
      )}
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="secondary" className="w-full sm:w-auto">Thêm người ở</PendingButton>
    </form>
  );
}

export function RemoveMemberButton({ contractId, tenantId, name }: { contractId: string; tenantId: string; name: string }) {
  const { state, pending, onSubmit } = useActionForm(removeMemberAction);
  return (
    <form
      onSubmit={(e) => {
        if (!window.confirm(`Bớt ${name} khỏi hợp đồng?`)) { e.preventDefault(); return; }
        onSubmit(e);
      }}
      className="inline-flex flex-col items-end"
    >
      <input type="hidden" name="contractId" value={contractId} />
      <input type="hidden" name="tenantId" value={tenantId} />
      <PendingButton pending={pending} variant="ghost" size="sm" pendingText="..." aria-label={`Bớt ${name}`}>
        <UserMinus className="size-4" /> Bớt
      </PendingButton>
      {state && !state.ok && <span className="text-xs text-red-600">{state.error}</span>}
    </form>
  );
}

export function OccupantsForm({ contractId, occupants, maxOccupants }: { contractId: string; occupants: number; maxOccupants: number }) {
  const { state, pending, onSubmit } = useActionForm(setOccupantsAction);
  const [value, setValue] = useState(String(occupants));
  const over = Number(value) > maxOccupants;
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="contractId" value={contractId} />
      <div className="flex items-end gap-2">
        <Field label="Số người ở thực tế" htmlFor="occupants-input" error={fieldError(state, "occupants")} className="flex-1"
          hint={over ? <span className="text-amber-700">Vượt tối đa {maxOccupants} người của phòng</span> : "Dịch vụ tính theo người cập nhật theo"}>
          <Input id="occupants-input" name="occupants" type="number" inputMode="numeric" min={1} max={50} value={value} onChange={(e) => setValue(e.target.value)} />
        </Field>
        <PendingButton pending={pending} variant="secondary" className="mb-6">Lưu</PendingButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
