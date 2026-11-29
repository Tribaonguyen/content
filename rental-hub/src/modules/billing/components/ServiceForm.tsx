"use client";
import Link from "next/link";
import { useActionState } from "react";
import { Checkbox, Field, FormGrid, Input, Select } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { buttonClass } from "@/components/ui/Button";
import { SERVICE_KIND } from "@/core/labels";
import { saveServiceAction } from "../actions";

type ServiceValue = {
  id: string; name: string; code: string; kind: string; unit: string; unitPrice: number; active: boolean; sortOrder: number;
};

/** Thêm / sửa dịch vụ trong bảng giá của tòa. */
export function ServiceForm({ buildingId, service, nextOrder, cancelHref }: {
  buildingId: string; service?: ServiceValue; nextOrder: number; cancelHref: string;
}) {
  const [state, action] = useActionState(saveServiceAction, null);
  return (
    <form action={action} className="space-y-4">
      <input type="hidden" name="buildingId" value={buildingId} />
      {service && <input type="hidden" name="id" value={service.id} />}
      <FormGrid>
        <Field label="Tên dịch vụ" htmlFor="svc-name" required error={fieldError(state, "name")}>
          <Input id="svc-name" name="name" defaultValue={service?.name} placeholder="VD: Tiền điện" />
        </Field>
        <Field label="Mã" htmlFor="svc-code" required error={fieldError(state, "code")} hint="Không dấu: dien, nuoc, internet, xe...">
          <Input id="svc-code" name="code" defaultValue={service?.code} placeholder="dien" autoCapitalize="none" autoComplete="off" />
        </Field>
        <Field label="Cách tính" htmlFor="svc-kind" required error={fieldError(state, "kind")}>
          <Select id="svc-kind" name="kind" defaultValue={service?.kind ?? "per_room"}>
            {Object.entries(SERVICE_KIND).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Đơn vị" htmlFor="svc-unit" required error={fieldError(state, "unit")} hint="kWh, m³, người, phòng, xe...">
          <Input id="svc-unit" name="unit" defaultValue={service?.unit} placeholder="kWh" />
        </Field>
        <Field label="Đơn giá (₫)" htmlFor="svc-price" required error={fieldError(state, "unitPrice")} hint='Gõ "3.800", "100k", "1tr2"'>
          <Input id="svc-price" name="unitPrice" inputMode="numeric" defaultValue={service ? service.unitPrice.toLocaleString("vi-VN") : ""} autoComplete="off" />
        </Field>
        <Field label="Thứ tự hiển thị" htmlFor="svc-order" error={fieldError(state, "sortOrder")}>
          <Input id="svc-order" name="sortOrder" type="number" min={0} max={999} defaultValue={service?.sortOrder ?? nextOrder} />
        </Field>
      </FormGrid>
      <Checkbox name="active" label="Đang áp dụng (bỏ chọn để tắt dịch vụ)" defaultChecked={service?.active ?? true} />
      <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800 ring-1 ring-amber-200">
        Thay đổi chỉ áp dụng cho hóa đơn lập sau. Hóa đơn đã lập (kể cả nháp) giữ nguyên giá cũ — muốn áp giá mới cho hóa đơn nháp thì hủy nháp rồi lập lại.
      </p>
      <FormMessage state={state} />
      <div className="flex flex-wrap gap-2">
        <SubmitButton pendingText="Đang lưu...">{service ? "Lưu thay đổi" : "Thêm dịch vụ"}</SubmitButton>
        <Link href={cancelHref} className={buttonClass("ghost")}>Hủy</Link>
      </div>
    </form>
  );
}
