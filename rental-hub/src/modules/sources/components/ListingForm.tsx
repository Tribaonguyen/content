"use client";
/** Sửa đầy đủ 1 tin nguồn ngoài. */
import { useState } from "react";
import { Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { LISTING_STATUS, PROPERTY_TYPES, ROOM_FEATURES, ROOM_TYPES } from "@/core/labels";
import { formatVND, parseMoney } from "@/core/format";
import { updateListingAction } from "../actions";
import { PendingButton, useSubmitAction } from "./client-utils";

export type ListingFormValues = {
  id: string;
  externalCode: string | null;
  buildingName: string | null;
  address: string | null;
  wardNew: string | null;
  wardOld: string | null;
  districtOld: string | null;
  marketZone: string | null;
  propertyType: string;
  roomType: string;
  areaM2: number | null;
  price: number;
  priceNote: string | null;
  depositMonths: number | null;
  serviceFeeNote: string | null;
  status: string;
  availableFrom: string | null;
  features: Record<string, unknown>;
  commissionText: string | null;
  commissionPct: number | null;
  photosUrl: string | null;
  contactNote: string | null;
  note: string | null;
};

export function ListingForm({ initial, districts, zones }: { initial: ListingFormValues; districts: string[]; zones: string[] }) {
  const { state, onSubmit, pending } = useSubmitAction(updateListingAction);
  const [status, setStatus] = useState(initial.status);
  const [priceText, setPriceText] = useState(formatVND(initial.price, false));
  const parsed = parseMoney(priceText);
  const v = initial;
  const err = (k: string) => fieldError(state, k);
  return (
    <form onSubmit={onSubmit} className="space-y-6">
      <input type="hidden" name="listingId" value={v.id} />
      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Giá & tình trạng</h3>
        <FormGrid className="lg:grid-cols-4">
          <Field label="Giá thuê / tháng" htmlFor="price" required error={err("price")} hint={priceText && parsed === null ? "Chưa đọc được — vd 4tr1, 4.100.000" : parsed !== null ? `= ${formatVND(parsed)}` : undefined}>
            <Input id="price" name="price" value={priceText} onChange={(e) => setPriceText(e.target.value)} required className="tabular-nums" autoComplete="off" />
          </Field>
          <Field label="Trạng thái" htmlFor="status" required error={err("status")}>
            <Select id="status" name="status" value={status} onChange={(e) => setStatus(e.target.value)}>
              {Object.entries(LISTING_STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
            </Select>
          </Field>
          <Field label="Trống từ ngày" htmlFor="availableFrom" error={err("availableFrom")} hint={status === "available" ? "Đang trống — để trống" : "Ngày phòng trống dự kiến"}>
            <Input id="availableFrom" name="availableFrom" type="date" defaultValue={v.availableFrom ?? ""} disabled={status === "available"} />
          </Field>
          <Field label="Ghi chú giá" htmlFor="priceNote" error={err("priceNote")}>
            <Input id="priceNote" name="priceNote" defaultValue={v.priceNote ?? ""} maxLength={500} placeholder="HĐ 12 tháng giảm 5%" />
          </Field>
        </FormGrid>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Phòng</h3>
        <FormGrid className="lg:grid-cols-4">
          <Field label="Mã phòng" htmlFor="externalCode" error={err("externalCode")}>
            <Input id="externalCode" name="externalCode" defaultValue={v.externalCode ?? ""} maxLength={30} />
          </Field>
          <Field label="Loại phòng" htmlFor="roomType" required error={err("roomType")}>
            <Select id="roomType" name="roomType" defaultValue={v.roomType}>
              {Object.entries(ROOM_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Loại hình" htmlFor="propertyType" required error={err("propertyType")}>
            <Select id="propertyType" name="propertyType" defaultValue={v.propertyType}>
              {Object.entries(PROPERTY_TYPES).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Diện tích (m²)" htmlFor="areaM2" error={err("areaM2")}>
            <Input id="areaM2" name="areaM2" type="number" step="0.1" min={1} inputMode="decimal" defaultValue={v.areaM2 ?? ""} />
          </Field>
        </FormGrid>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {(Object.entries(ROOM_FEATURES) as [string, { label: string; options: Record<string, string> }][]).map(([k, def]) => (
            <Field key={k} label={def.label} htmlFor={`feature_${k}`}>
              <Select id={`feature_${k}`} name={`feature_${k}`} defaultValue={typeof v.features[k] === "string" ? (v.features[k] as string) : ""} className="h-9">
                <option value="">—</option>
                {Object.entries(def.options).map(([ok, ol]) => <option key={ok} value={ok}>{ol}</option>)}
              </Select>
            </Field>
          ))}
        </div>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Vị trí (địa chỉ đầy đủ chỉ nội bộ thấy)</h3>
        <FormGrid className="lg:grid-cols-3">
          <Field label="Tên tòa / nhà" htmlFor="buildingName" error={err("buildingName")}>
            <Input id="buildingName" name="buildingName" defaultValue={v.buildingName ?? ""} maxLength={200} />
          </Field>
          <Field label="Địa chỉ" htmlFor="address" error={err("address")} className="lg:col-span-2">
            <Input id="address" name="address" defaultValue={v.address ?? ""} maxLength={300} />
          </Field>
          <Field label="Quận (cũ)" htmlFor="districtOld" error={err("districtOld")} hint="Gõ tắt được: BT, Q.3, GV...">
            <Input id="districtOld" name="districtOld" list="district-options" defaultValue={v.districtOld ?? ""} maxLength={100} />
          </Field>
          <Field label="Phường mới" htmlFor="wardNew" error={err("wardNew")}>
            <Input id="wardNew" name="wardNew" defaultValue={v.wardNew ?? ""} maxLength={100} />
          </Field>
          <Field label="Phường cũ" htmlFor="wardOld" error={err("wardOld")}>
            <Input id="wardOld" name="wardOld" defaultValue={v.wardOld ?? ""} maxLength={100} />
          </Field>
          <Field label="Khu vực thị trường" htmlFor="marketZone" error={err("marketZone")} hint="Nhóm giá thị trường (vd Gò Vấp – quanh ĐH Công nghiệp)">
            <Input id="marketZone" name="marketZone" list="zone-options" defaultValue={v.marketZone ?? ""} maxLength={100} />
          </Field>
        </FormGrid>
        <datalist id="district-options">{districts.map((d) => <option key={d} value={d} />)}</datalist>
        <datalist id="zone-options">{zones.map((z) => <option key={z} value={z} />)}</datalist>
      </section>

      <section className="space-y-3">
        <h3 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Chính sách & liên hệ (nội bộ)</h3>
        <FormGrid className="lg:grid-cols-4">
          <Field label="Hoa hồng" htmlFor="commissionText" error={err("commissionText")}>
            <Input id="commissionText" name="commissionText" defaultValue={v.commissionText ?? ""} maxLength={100} placeholder="40–80%" />
          </Field>
          <Field label="Hoa hồng ước tính (%)" htmlFor="commissionPct" error={err("commissionPct")}>
            <Input id="commissionPct" name="commissionPct" type="number" min={0} max={300} inputMode="numeric" defaultValue={v.commissionPct ?? ""} />
          </Field>
          <Field label="Cọc (tháng)" htmlFor="depositMonths" error={err("depositMonths")}>
            <Input id="depositMonths" name="depositMonths" type="number" min={0} max={24} step="0.5" inputMode="decimal" defaultValue={v.depositMonths ?? ""} />
          </Field>
          <Field label="Người dẫn xem / SĐT" htmlFor="contactNote" error={err("contactNote")}>
            <Input id="contactNote" name="contactNote" defaultValue={v.contactNote ?? ""} maxLength={300} />
          </Field>
          <Field label="Phí dịch vụ" htmlFor="serviceFeeNote" error={err("serviceFeeNote")} className="sm:col-span-2">
            <Textarea id="serviceFeeNote" name="serviceFeeNote" defaultValue={v.serviceFeeNote ?? ""} maxLength={1000} rows={2} />
          </Field>
          <Field label="Link ảnh / video" htmlFor="photosUrl" error={err("photosUrl")} className="sm:col-span-2">
            <Input id="photosUrl" name="photosUrl" type="url" defaultValue={v.photosUrl ?? ""} maxLength={1000} placeholder="https://..." />
          </Field>
          <Field label="Ghi chú" htmlFor="note" error={err("note")} className="sm:col-span-2 lg:col-span-4">
            <Textarea id="note" name="note" defaultValue={v.note ?? ""} maxLength={2000} rows={3} />
          </Field>
        </FormGrid>
      </section>

      <FormMessage state={state} />
      <PendingButton pending={pending} pendingText="Đang lưu...">Lưu tin</PendingButton>
    </form>
  );
}
