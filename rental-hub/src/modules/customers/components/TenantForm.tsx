"use client";
import Link from "next/link";
import { EyeOff } from "lucide-react";
import { Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { buttonClass } from "@/components/ui/Button";
import { LEAD_SOURCES, TEMP_RESIDENCE, TENANT_SEGMENTS } from "@/core/labels";
import { createTenantAction, updateTenantAction } from "../actions";
import { PendingButton, useActionForm } from "./form-kit";

export type TenantFormValues = {
  buildingId: string;
  fullName: string;
  phone: string | null;
  email: string | null;
  idNumber: string | null;
  idIssuedDate: string | null;
  dateOfBirth: string | null;
  gender: string | null;
  nationality: string | null;
  permanentAddress: string | null;
  occupation: string | null;
  workplace: string | null;
  segment: string | null;
  vehiclePlates: string | null;
  emergencyContact: string | null;
  tempResidenceStatus: string;
  source: string | null;
  note: string | null;
};

export function TenantForm({
  tenantId, buildings, initial, sensitive, cancelHref,
}: {
  tenantId?: string;
  buildings: { id: string; code: string; name: string }[];
  initial: Partial<TenantFormValues>;
  /** false → các ô nhạy cảm chỉ hiển thị giá trị đã che và không gửi lên (server giữ nguyên). */
  sensitive: boolean;
  cancelHref: string;
}) {
  const { state, pending, onSubmit } = useActionForm(tenantId ? updateTenantAction : createTenantAction);
  const err = (k: string) => fieldError(state, k);
  const v = (k: keyof TenantFormValues) => initial[k] ?? "";
  const lockHint = !sensitive ? <span className="inline-flex items-center gap-1"><EyeOff className="size-3" /> Đã che — bạn không có quyền xem/sửa</span> : undefined;

  return (
    <form onSubmit={onSubmit} className="space-y-6" noValidate>
      {tenantId && <input type="hidden" name="id" value={tenantId} />}

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Thông tin cơ bản</h2>
        <FormGrid>
          <Field label="Họ và tên" htmlFor="fullName" required error={err("fullName")} className="sm:col-span-2">
            <Input id="fullName" name="fullName" defaultValue={v("fullName")} autoComplete="off" required placeholder="Nguyễn Văn An" />
          </Field>
          <Field label="Tòa nhà đăng ký" htmlFor="buildingId" required error={err("buildingId")}>
            <Select id="buildingId" name="buildingId" defaultValue={v("buildingId")} required>
              <option value="" disabled>— Chọn tòa —</option>
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
            </Select>
          </Field>
          <Field label="Số điện thoại" htmlFor="phone" error={err("phone")} hint={lockHint ?? "Dùng để chặn trùng khách trong cùng CĐT"}>
            <Input id="phone" name={sensitive ? "phone" : undefined} type="tel" inputMode="tel" defaultValue={v("phone")} disabled={!sensitive} placeholder="0900 123 456" />
          </Field>
          <Field label="Số CCCD / hộ chiếu" htmlFor="idNumber" error={err("idNumber")} hint={lockHint}>
            <Input id="idNumber" name={sensitive ? "idNumber" : undefined} defaultValue={v("idNumber")} disabled={!sensitive} placeholder="079xxxxxxxxx" />
          </Field>
          <Field label="Ngày cấp CCCD" htmlFor="idIssuedDate" error={err("idIssuedDate")}>
            <Input id="idIssuedDate" name="idIssuedDate" type="date" defaultValue={v("idIssuedDate")} />
          </Field>
          <Field label="Ngày sinh" htmlFor="dateOfBirth" error={err("dateOfBirth")}>
            <Input id="dateOfBirth" name="dateOfBirth" type="date" defaultValue={v("dateOfBirth")} />
          </Field>
          <Field label="Giới tính" htmlFor="gender" error={err("gender")}>
            <Select id="gender" name="gender" defaultValue={v("gender")}>
              <option value="">— Không rõ —</option>
              <option value="nam">Nam</option>
              <option value="nu">Nữ</option>
              <option value="khac">Khác</option>
            </Select>
          </Field>
          <Field label="Quốc tịch" htmlFor="nationality" error={err("nationality")}>
            <Input id="nationality" name="nationality" defaultValue={v("nationality") || "Việt Nam"} />
          </Field>
          <Field label="Email" htmlFor="email" error={err("email")}>
            <Input id="email" name="email" type="email" defaultValue={v("email")} placeholder="khach@email.com" />
          </Field>
          <Field label="Địa chỉ thường trú" htmlFor="permanentAddress" error={err("permanentAddress")} hint={lockHint} className="sm:col-span-2">
            <Input id="permanentAddress" name={sensitive ? "permanentAddress" : undefined} defaultValue={v("permanentAddress")} disabled={!sensitive} placeholder="Xã/phường, tỉnh/thành" />
          </Field>
        </FormGrid>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Công việc & phân loại</h2>
        <FormGrid>
          <Field label="Nghề nghiệp" htmlFor="occupation" error={err("occupation")}>
            <Input id="occupation" name="occupation" defaultValue={v("occupation")} placeholder="Nhân viên văn phòng" />
          </Field>
          <Field label="Nơi làm việc / học" htmlFor="workplace" error={err("workplace")}>
            <Input id="workplace" name="workplace" defaultValue={v("workplace")} placeholder="Etown Cộng Hòa" />
          </Field>
          <Field label="Phân khúc" htmlFor="segment" error={err("segment")}>
            <Select id="segment" name="segment" defaultValue={v("segment")}>
              <option value="">— Chưa phân loại —</option>
              {Object.entries(TENANT_SEGMENTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </Select>
          </Field>
          <Field label="Nguồn khách" htmlFor="source" error={err("source")}>
            <Select id="source" name="source" defaultValue={v("source")}>
              <option value="">— Không rõ —</option>
              {Object.entries(LEAD_SOURCES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </Select>
          </Field>
        </FormGrid>
      </section>

      <section className="space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Lưu trú & liên hệ</h2>
        <FormGrid>
          <Field label="Tạm trú" htmlFor="tempResidenceStatus" error={err("tempResidenceStatus")}>
            <Select id="tempResidenceStatus" name="tempResidenceStatus" defaultValue={v("tempResidenceStatus") || "chua_dang_ky"}>
              {Object.entries(TEMP_RESIDENCE).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}
            </Select>
          </Field>
          <Field label="Biển số xe" htmlFor="vehiclePlates" error={err("vehiclePlates")} hint="Nhiều xe cách nhau bằng dấu phẩy">
            <Input id="vehiclePlates" name="vehiclePlates" defaultValue={v("vehiclePlates")} placeholder="59-X1 123.45" />
          </Field>
          <Field label="Liên hệ khẩn cấp" htmlFor="emergencyContact" error={err("emergencyContact")} hint={lockHint} className="sm:col-span-2">
            <Input id="emergencyContact" name={sensitive ? "emergencyContact" : undefined} defaultValue={v("emergencyContact")} disabled={!sensitive} placeholder="Mẹ — 0900 000 000" />
          </Field>
          <Field label="Ghi chú" htmlFor="note" error={err("note")} className="sm:col-span-2">
            <Textarea id="note" name="note" defaultValue={v("note")} rows={3} />
          </Field>
        </FormGrid>
      </section>

      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <Link href={cancelHref} className={buttonClass("secondary")}>Hủy</Link>
        <PendingButton pending={pending}>{tenantId ? "Lưu thay đổi" : "Tạo hồ sơ khách"}</PendingButton>
      </div>
    </form>
  );
}
