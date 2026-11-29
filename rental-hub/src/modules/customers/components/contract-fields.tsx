"use client";
/** Các mảnh form hợp đồng dùng lại: dịch vụ, người ở mới, chọn khách có sẵn. */
import { useMemo, useState } from "react";
import { Search } from "lucide-react";
import { Field, Input, Select } from "@/components/ui/Form";
import { cn } from "@/components/ui/cn";
import { SERVICE_KIND } from "@/core/labels";
import { formatVND, parseMoney } from "@/core/format";
import type { ServiceKind } from "@/db/schema/billing";
import { effectiveUnitPrice, estimateServiceAmount, foldVi, serviceQuantity } from "../logic";

/* ============================== Dịch vụ ============================== */

export type ServiceOption = { id: string; name: string; kind: ServiceKind; unit: string; unitPrice: number; inactive?: boolean };
export type ServiceLine = { serviceId: string; enabled: boolean; quantity: string; unitPrice: string };

/** Giá riêng đã parse: undefined = dùng giá tòa; null = nhập sai. */
export function parsedOverride(s: string): number | undefined | null {
  if (!s.trim()) return undefined;
  const n = parseMoney(s);
  return n === null || n < 0 ? null : n;
}

export function lineAmount(opt: ServiceOption, line: ServiceLine, occupants: number): number | null {
  const override = parsedOverride(line.unitPrice);
  const price = effectiveUnitPrice(typeof override === "number" ? override : null, opt.unitPrice);
  const qty = serviceQuantity(opt.kind, occupants, Number(line.quantity) || 1);
  return estimateServiceAmount(opt.kind, qty, price);
}

export function ServiceLinesEditor({
  options, lines, onChange, occupants, errorFor,
}: {
  options: ServiceOption[];
  lines: ServiceLine[];
  onChange: (lines: ServiceLine[]) => void;
  occupants: number;
  errorFor?: (serviceId: string, field: "quantity" | "unitPrice") => string | undefined;
}) {
  const set = (id: string, patch: Partial<ServiceLine>) =>
    onChange(lines.map((l) => (l.serviceId === id ? { ...l, ...patch } : l)));
  if (options.length === 0) {
    return <p className="text-sm text-slate-500">Tòa chưa có bảng giá dịch vụ. Thiết lập tại trang Bảng giá dịch vụ của tòa.</p>;
  }
  return (
    <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200">
      {options.map((opt) => {
        const line = lines.find((l) => l.serviceId === opt.id);
        if (!line) return null;
        const override = parsedOverride(line.unitPrice);
        const amount = line.enabled ? lineAmount(opt, line, occupants) : null;
        const qtyErr = errorFor?.(opt.id, "quantity");
        const priceErr = errorFor?.(opt.id, "unitPrice") ?? (override === null ? "Giá không hợp lệ (vd 120k, 120.000)" : undefined);
        return (
          <li key={opt.id} className={cn("p-3", !line.enabled && "bg-slate-50/60")}>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                type="checkbox"
                className="mt-0.5 size-5 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                checked={line.enabled}
                onChange={(e) => set(opt.id, { enabled: e.target.checked })}
              />
              <span className="min-w-0 flex-1">
                <span className="flex flex-wrap items-baseline justify-between gap-x-3">
                  <span className="font-medium text-slate-900">{opt.name}{opt.inactive && <span className="ml-1 text-xs text-amber-700">(tòa đã ngưng)</span>}</span>
                  {amount !== null && <span className="text-sm font-semibold tabular-nums text-slate-900">{formatVND(amount)}/tháng</span>}
                </span>
                <span className="block text-xs text-slate-500">
                  {SERVICE_KIND[opt.kind]} · giá tòa {formatVND(opt.unitPrice)}/{opt.unit}
                </span>
              </span>
            </label>
            {line.enabled && (
              <div className="mt-3 grid grid-cols-2 gap-3 pl-8">
                {opt.kind === "per_unit" ? (
                  <Field label={`Số lượng (${opt.unit})`} error={qtyErr}>
                    <Input type="number" inputMode="numeric" min={1} max={99} value={line.quantity}
                      onChange={(e) => set(opt.id, { quantity: e.target.value })} />
                  </Field>
                ) : (
                  <div className="space-y-1.5">
                    <p className="text-sm font-medium text-slate-700">Số lượng</p>
                    <p className="flex h-10 items-center text-sm text-slate-600">
                      {opt.kind === "metered" ? "Theo chỉ số hằng tháng" : opt.kind === "per_person" ? `${occupants} người (theo số người ở)` : `1 ${opt.unit}`}
                    </p>
                  </div>
                )}
                <Field label="Giá riêng (tùy chọn)" error={priceErr}
                  hint={typeof override === "number" ? `= ${formatVND(override)}/${opt.unit}` : "Bỏ trống = giá tòa"}>
                  <Input inputMode="decimal" value={line.unitPrice} placeholder={formatVND(opt.unitPrice, false)}
                    onChange={(e) => set(opt.id, { unitPrice: e.target.value })} />
                </Field>
              </div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/* ============================== Người mới ============================== */

export type PersonDraft = { fullName: string; phone: string; idNumber: string };
export const emptyPerson = (): PersonDraft => ({ fullName: "", phone: "", idNumber: "" });

export function PersonFields({
  value, onChange, errorFor, required = false, idPrefix,
}: {
  value: PersonDraft;
  onChange: (p: PersonDraft) => void;
  errorFor: (field: keyof PersonDraft) => string | undefined;
  /** true = bắt buộc đủ họ tên, SĐT, CCCD (khách đứng tên) */
  required?: boolean;
  idPrefix: string;
}) {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
      <Field label="Họ và tên" htmlFor={`${idPrefix}-name`} required error={errorFor("fullName")}>
        <Input id={`${idPrefix}-name`} value={value.fullName} autoComplete="off"
          onChange={(e) => onChange({ ...value, fullName: e.target.value })} placeholder="Nguyễn Văn An" />
      </Field>
      <Field label="Số điện thoại" htmlFor={`${idPrefix}-phone`} required={required} error={errorFor("phone")}>
        <Input id={`${idPrefix}-phone`} type="tel" inputMode="tel" value={value.phone} autoComplete="off"
          onChange={(e) => onChange({ ...value, phone: e.target.value })} placeholder="0900 123 456" />
      </Field>
      <Field label="CCCD / hộ chiếu" htmlFor={`${idPrefix}-id`} required={required} error={errorFor("idNumber")}>
        <Input id={`${idPrefix}-id`} value={value.idNumber} autoComplete="off"
          onChange={(e) => onChange({ ...value, idNumber: e.target.value })} placeholder="079xxxxxxxxx" />
      </Field>
    </div>
  );
}

/** Gửi lên server: chuỗi rỗng → undefined để schema hiểu là "không nhập". */
export function personPayload(p: PersonDraft) {
  return { fullName: p.fullName, phone: p.phone || undefined, idNumber: p.idNumber || undefined };
}

/* ============================== Chọn khách có sẵn ============================== */

export type TenantOption = { id: string; fullName: string; phone: string | null; idNumber: string | null; rentingRooms: string[] };

export function TenantPicker({
  options, value, onChange, exclude = [], error, label = "Khách có sẵn trong tòa", id,
}: {
  options: TenantOption[];
  value: string;
  onChange: (id: string) => void;
  exclude?: string[];
  error?: string;
  label?: string;
  id: string;
}) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const f = foldVi(q);
    const digits = q.replace(/\D/g, "");
    return options.filter((o) => !exclude.includes(o.id) && (
      !q.trim()
      || foldVi(o.fullName).includes(f)
      || (digits.length >= 3 && ((o.phone ?? "").includes(digits) || (o.idNumber ?? "").includes(digits)))
    ));
  }, [options, exclude, q]);
  const selected = options.find((o) => o.id === value);
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" placeholder="Lọc theo tên hoặc SĐT..." aria-label="Lọc khách" />
      </div>
      <Field label={label} htmlFor={id} error={error} hint={`${filtered.length} khách phù hợp`}>
        <Select id={id} value={value} onChange={(e) => onChange(e.target.value)}>
          <option value="">— Chọn khách —</option>
          {selected && !filtered.includes(selected) && <option value={selected.id}>{selected.fullName}</option>}
          {filtered.slice(0, 300).map((o) => (
            <option key={o.id} value={o.id}>
              {o.fullName}{o.phone ? ` · ${o.phone}` : ""}{o.rentingRooms.length ? ` · đang ở P.${o.rentingRooms.join(", ")}` : ""}
            </option>
          ))}
        </Select>
      </Field>
    </div>
  );
}
