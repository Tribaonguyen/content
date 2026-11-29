"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Plus, Trash2, UserPlus, Users } from "lucide-react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Field, FormGrid, Input, Textarea, Checkbox } from "@/components/ui/Form";
import { Button, buttonClass } from "@/components/ui/Button";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";
import { addMonths, formatDate, formatVND, parseMoney } from "@/core/format";
import { isValidISODate } from "../logic";
import { createContractAction } from "../actions";
import { PendingButton, useActionForm } from "./form-kit";
import {
  PersonFields, ServiceLinesEditor, TenantPicker, emptyPerson, lineAmount, personPayload,
  type PersonDraft, type ServiceLine, type ServiceOption, type TenantOption,
} from "./contract-fields";

export type ContractRoomInfo = {
  id: string;
  code: string;
  listPrice: number;
  depositAmount: number;
  maxOccupants: number;
  buildingCode: string;
  buildingName: string;
};

function MoneyHint({ raw }: { raw: string }) {
  if (!raw.trim()) return null;
  const n = parseMoney(raw);
  return n === null
    ? <span className="text-red-600">Không đọc được số tiền</span>
    : <span>= <b className="text-slate-700">{formatVND(n)}</b></span>;
}

export function ContractForm({
  room, services, tenantOptions, today, defaultRent, defaultDeposit,
}: {
  room: ContractRoomInfo;
  services: ServiceOption[];
  tenantOptions: TenantOption[];
  /** Ngày hôm nay (giờ VN) tính ở server — không dùng new Date() ở client để tránh lệch hydration. */
  today: string;
  /** Giá trị mặc định ô tiền, đã định dạng sẵn ở server. */
  defaultRent: string;
  defaultDeposit: string;
}) {
  const { state, pending, onSubmit } = useActionForm(createContractAction);
  const err = (k: string) => fieldError(state, k);

  const [tenantMode, setTenantMode] = useState<"new" | "existing">("new");
  const [tenantId, setTenantId] = useState("");
  const [newTenant, setNewTenant] = useState<PersonDraft>(emptyPerson);
  const [occupantIds, setOccupantIds] = useState<string[]>([]);
  const [pickOccupant, setPickOccupant] = useState("");
  const [newOccupants, setNewOccupants] = useState<PersonDraft[]>([]);
  const [startDate, setStartDate] = useState(today);
  const [termMonths, setTermMonths] = useState("12");
  const [rent, setRent] = useState(defaultRent);
  const [deposit, setDeposit] = useState(defaultDeposit);
  const [occupantsInput, setOccupantsInput] = useState<string | null>(null);
  const [confirmOver, setConfirmOver] = useState(false);
  const [lines, setLines] = useState<ServiceLine[]>(() =>
    services.map((s) => ({ serviceId: s.id, enabled: s.kind !== "per_unit", quantity: "1", unitPrice: "" })));
  const [note, setNote] = useState("");

  const memberCount = 1 + occupantIds.length + newOccupants.length;
  const occupants = occupantsInput === null ? memberCount : Math.max(0, Math.floor(Number(occupantsInput) || 0));
  const over = occupants > room.maxOccupants;
  const term = Math.floor(Number(termMonths));
  const endDate = isValidISODate(startDate) && term >= 1 && term <= 120 ? addMonths(startDate, term) : null;
  const reserved = isValidISODate(startDate) && startDate > today;
  const rentValue = parseMoney(rent);
  const monthlyServices = services.reduce((sum, s) => {
    const line = lines.find((l) => l.serviceId === s.id);
    return sum + (line?.enabled ? lineAmount(s, line, occupants) ?? 0 : 0);
  }, 0);
  const hasMetered = services.some((s) => s.kind === "metered" && lines.find((l) => l.serviceId === s.id)?.enabled);

  const enabledLines = lines.filter((l) => l.enabled);
  const payload = {
    roomId: room.id,
    tenantMode,
    tenantId: tenantMode === "existing" ? tenantId : undefined,
    newTenant: tenantMode === "new" ? personPayload(newTenant) : undefined,
    occupantIds,
    newOccupants: newOccupants.map(personPayload),
    startDate,
    termMonths,
    rentAmount: rent,
    depositAmount: deposit,
    occupants: String(occupants),
    confirmOverCapacity: confirmOver,
    services: enabledLines.map((l) => ({ serviceId: l.serviceId, quantity: l.quantity, unitPrice: l.unitPrice || undefined })),
    note: note || undefined,
  };
  const serviceErr = (serviceId: string, field: "quantity" | "unitPrice") => {
    const i = enabledLines.findIndex((l) => l.serviceId === serviceId);
    return i >= 0 ? err(`services.${i}.${field}`) : undefined;
  };
  const excludeIds = [tenantMode === "existing" ? tenantId : "", ...occupantIds].filter(Boolean);

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />

      {/* 1. Khách đứng tên */}
      <Card>
        <CardHeader title="1. Khách đứng tên hợp đồng" />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Nguồn khách">
            {([["new", "Khách mới"], ["existing", "Khách có sẵn trong tòa"]] as const).map(([k, label]) => (
              <button key={k} type="button" role="radio" aria-checked={tenantMode === k}
                onClick={() => setTenantMode(k)}
                disabled={k === "existing" && tenantOptions.length === 0}
                className={cn(buttonClass(tenantMode === k ? "primary" : "secondary"), "w-full")}>
                {label}
              </button>
            ))}
          </div>
          {tenantMode === "new" ? (
            <>
              <PersonFields required idPrefix="primary" value={newTenant} onChange={setNewTenant}
                errorFor={(f) => err(`newTenant.${f}`)} />
              <p className="text-xs text-slate-500">Các thông tin khác (ngày sinh, quê quán, nghề nghiệp...) bổ sung sau tại hồ sơ khách.</p>
            </>
          ) : (
            <TenantPicker id="primary-tenant" options={tenantOptions} value={tenantId} onChange={setTenantId}
              exclude={occupantIds} error={err("tenantId")} />
          )}
        </CardBody>
      </Card>

      {/* 2. Người ở cùng */}
      <Card>
        <CardHeader title="2. Người ở cùng" description="Không bắt buộc. Có thể bổ sung sau tại trang hợp đồng." />
        <CardBody className="space-y-4">
          {occupantIds.length > 0 && (
            <ul className="space-y-2">
              {occupantIds.map((id) => {
                const t = tenantOptions.find((o) => o.id === id);
                return (
                  <li key={id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm">
                    <span><Users className="mr-1.5 inline size-4 text-slate-400" />{t?.fullName}{t?.phone ? ` · ${t.phone}` : ""}</span>
                    <Button type="button" variant="ghost" size="sm" onClick={() => setOccupantIds(occupantIds.filter((x) => x !== id))} aria-label="Bỏ">
                      <Trash2 className="size-4" />
                    </Button>
                  </li>
                );
              })}
            </ul>
          )}
          {newOccupants.map((p, i) => (
            <div key={i} className="space-y-2 rounded-lg border border-dashed border-slate-300 p-3">
              <div className="flex items-center justify-between">
                <p className="text-sm font-medium text-slate-700">Người ở mới #{i + 1}</p>
                <Button type="button" variant="ghost" size="sm" onClick={() => setNewOccupants(newOccupants.filter((_, j) => j !== i))}>
                  <Trash2 className="size-4" /> Bỏ
                </Button>
              </div>
              <PersonFields idPrefix={`occ-${i}`} value={p}
                onChange={(np) => setNewOccupants(newOccupants.map((x, j) => (j === i ? np : x)))}
                errorFor={(f) => err(`newOccupants.${i}.${f}`)} />
            </div>
          ))}
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
            {tenantOptions.length > 0 && (
              <div className="flex flex-1 items-end gap-2">
                <div className="flex-1">
                  <TenantPicker id="occupant-picker" label="Thêm khách có sẵn" options={tenantOptions} value={pickOccupant}
                    onChange={setPickOccupant} exclude={excludeIds} />
                </div>
                <Button type="button" variant="secondary" disabled={!pickOccupant} className="mb-6"
                  onClick={() => { setOccupantIds([...occupantIds, pickOccupant]); setPickOccupant(""); }}>
                  <Plus className="size-4" /> Thêm
                </Button>
              </div>
            )}
            <Button type="button" variant="secondary" className="sm:mb-6" onClick={() => setNewOccupants([...newOccupants, emptyPerson()])}>
              <UserPlus className="size-4" /> Thêm người mới
            </Button>
          </div>
        </CardBody>
      </Card>

      {/* 3. Thời hạn & tiền */}
      <Card>
        <CardHeader title="3. Thời hạn, tiền phòng & cọc" description={`Phòng ${room.code} · giá niêm yết ${formatVND(room.listPrice)} · tối đa ${room.maxOccupants} người`} />
        <CardBody className="space-y-4">
          <FormGrid className="lg:grid-cols-4">
            <Field label="Ngày bắt đầu" htmlFor="startDate" required error={err("startDate")}
              hint={reserved ? "Sau hôm nay → phòng chuyển “Đã cọc / giữ chỗ”" : "Phòng chuyển “Đang ở”"}>
              <Input id="startDate" type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} />
            </Field>
            <Field label="Số tháng" htmlFor="termMonths" required error={err("termMonths")}
              hint={endDate ? <>Kết thúc: <b className="text-slate-700">{formatDate(endDate)}</b></> : "Nhập 1–120 tháng"}>
              <Input id="termMonths" type="number" inputMode="numeric" min={1} max={120} value={termMonths}
                onChange={(e) => setTermMonths(e.target.value)} />
            </Field>
            <Field label="Tiền phòng / tháng" htmlFor="rent" required error={err("rentAmount")} hint={<MoneyHint raw={rent} />}>
              <Input id="rent" inputMode="decimal" value={rent} onChange={(e) => setRent(e.target.value)} placeholder="vd 4tr2" />
            </Field>
            <Field label="Tiền cọc" htmlFor="deposit" required error={err("depositAmount")} hint={<MoneyHint raw={deposit} />}>
              <Input id="deposit" inputMode="decimal" value={deposit} onChange={(e) => setDeposit(e.target.value)} placeholder="vd 4tr2" />
            </Field>
          </FormGrid>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Field label="Số người ở" htmlFor="occupants" required error={err("occupants")}
              hint={occupantsInput === null ? "Tự tính theo danh sách người ở" : `Danh sách hiện có ${memberCount} người`}>
              <Input id="occupants" type="number" inputMode="numeric" min={1} max={50}
                value={occupantsInput ?? String(memberCount)} onChange={(e) => setOccupantsInput(e.target.value)} />
            </Field>
          </div>
          {over && (
            <div className="flex flex-col gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <p className="flex items-start gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" />
                Phòng {room.code} tối đa {room.maxOccupants} người — đang khai {occupants} người.</p>
              <Checkbox label="Xác nhận vượt số người (đã thỏa thuận với khách/CĐT)" checked={confirmOver}
                onChange={(e) => setConfirmOver(e.target.checked)} />
            </div>
          )}
        </CardBody>
      </Card>

      {/* 4. Dịch vụ */}
      <Card>
        <CardHeader title="4. Dịch vụ áp dụng" description="Theo bảng giá của tòa; có thể đặt giá riêng cho hợp đồng này." />
        <CardBody>
          <ServiceLinesEditor options={services} lines={lines} onChange={setLines} occupants={Math.max(1, occupants)} errorFor={serviceErr} />
        </CardBody>
      </Card>

      {/* 5. Ghi chú + tổng */}
      <Card>
        <CardBody className="space-y-4">
          <Field label="Ghi chú hợp đồng" htmlFor="note" error={err("note")}>
            <Textarea id="note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Thỏa thuận riêng, tình trạng bàn giao..." />
          </Field>
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm sm:grid-cols-4">
            <div><dt className="text-slate-500">Tiền phòng</dt><dd className="font-semibold tabular-nums">{formatVND(rentValue)}</dd></div>
            <div><dt className="text-slate-500">Dịch vụ cố định</dt><dd className="font-semibold tabular-nums">{formatVND(monthlyServices)}</dd></div>
            <div><dt className="text-slate-500">Dự kiến/tháng</dt><dd className="font-semibold tabular-nums text-brand-700">{formatVND((rentValue ?? 0) + monthlyServices)}{hasMetered ? " + điện/nước" : ""}</dd></div>
            <div><dt className="text-slate-500">Thu khi ký (cọc)</dt><dd className="font-semibold tabular-nums">{formatVND(parseMoney(deposit))}</dd></div>
          </dl>
          <FormMessage state={state} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link href={`/rooms/${room.id}`} className={buttonClass("secondary")}>Hủy</Link>
            <PendingButton pending={pending} pendingText="Đang lập hợp đồng...">
              {reserved ? "Lập hợp đồng & giữ phòng" : "Lập hợp đồng & nhận phòng"}
            </PendingButton>
          </div>
        </CardBody>
      </Card>
    </form>
  );
}
