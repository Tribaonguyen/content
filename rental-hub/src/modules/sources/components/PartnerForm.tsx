"use client";
/** Form thêm / sửa đối tác nguồn nhà. */
import { Field, FormGrid, Input, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import type { ActionResult } from "@/core/action";
import { PendingButton, useSubmitAction } from "./client-utils";

export type PartnerFormValues = {
  id?: string;
  name: string;
  contactName: string | null;
  phone: string | null;
  zalo: string | null;
  sheetUrl: string | null;
  defaultCommissionText: string | null;
  defaultCommissionPct: number | null;
  policyNote: string | null;
  note: string | null;
};

export function PartnerForm({
  action, initial, submitLabel = "Lưu",
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  initial?: PartnerFormValues;
  submitLabel?: string;
}) {
  const { state, onSubmit, pending } = useSubmitAction(action);
  const v = initial;
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {v?.id && <input type="hidden" name="partnerId" value={v.id} />}
      <FormGrid>
        <Field label="Tên đối tác" htmlFor="name" required error={fieldError(state, "name")} className="sm:col-span-2" hint="Chủ nhà, chuỗi CHDV hoặc môi giới — vd: Nhà Xinh Bình Thạnh">
          <Input id="name" name="name" defaultValue={v?.name ?? ""} required maxLength={150} />
        </Field>
        <Field label="Người liên hệ" htmlFor="contactName" error={fieldError(state, "contactName")}>
          <Input id="contactName" name="contactName" defaultValue={v?.contactName ?? ""} maxLength={100} placeholder="Chị Hạnh" />
        </Field>
        <Field label="SĐT xem phòng" htmlFor="phone" error={fieldError(state, "phone")}>
          <Input id="phone" name="phone" type="tel" inputMode="tel" defaultValue={v?.phone ?? ""} maxLength={30} placeholder="0900xxxxxx" />
        </Field>
        <Field label="Zalo" htmlFor="zalo" error={fieldError(state, "zalo")}>
          <Input id="zalo" name="zalo" defaultValue={v?.zalo ?? ""} maxLength={100} />
        </Field>
        <Field label="Link Google Sheet gốc" htmlFor="sheetUrl" error={fieldError(state, "sheetUrl")} hint="Để nhập lại định kỳ bằng link (sheet cần mở “Bất kỳ ai có đường liên kết”).">
          <Input id="sheetUrl" name="sheetUrl" type="url" defaultValue={v?.sheetUrl ?? ""} maxLength={1000} placeholder="https://docs.google.com/spreadsheets/d/..." />
        </Field>
        <Field label="Hoa hồng mặc định" htmlFor="defaultCommissionText" error={fieldError(state, "defaultCommissionText")} hint="Ghi như đối tác báo — vd: 40–80% tháng đầu">
          <Input id="defaultCommissionText" name="defaultCommissionText" defaultValue={v?.defaultCommissionText ?? ""} maxLength={100} />
        </Field>
        <Field label="Hoa hồng ước tính (% 1 tháng)" htmlFor="defaultCommissionPct" error={fieldError(state, "defaultCommissionPct")} hint="Mức thấp, dùng để ước tính hoa hồng trong kho bán.">
          <Input id="defaultCommissionPct" name="defaultCommissionPct" type="number" min={0} max={300} step={1} inputMode="numeric" defaultValue={v?.defaultCommissionPct ?? ""} />
        </Field>
        <Field label="Chính sách chung" htmlFor="policyNote" error={fieldError(state, "policyNote")} className="sm:col-span-2" hint="Cọc, bỏ cọc không chia, giờ xem phòng... (sale thấy trong kho bán, KHÔNG gửi khách)">
          <Textarea id="policyNote" name="policyNote" defaultValue={v?.policyNote ?? ""} maxLength={2000} rows={3} />
        </Field>
        <Field label="Ghi chú nội bộ" htmlFor="note" error={fieldError(state, "note")} className="sm:col-span-2">
          <Textarea id="note" name="note" defaultValue={v?.note ?? ""} maxLength={2000} rows={2} />
        </Field>
      </FormGrid>
      <FormMessage state={state} />
      <PendingButton pending={pending} pendingText="Đang lưu...">{submitLabel}</PendingButton>
    </form>
  );
}
