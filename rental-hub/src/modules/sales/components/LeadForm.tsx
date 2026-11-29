"use client";
/**
 * Form khách tiềm năng — tối ưu điện thoại (≤ 60 giây): ô bắt buộc ít, phần lớn là chip chạm nhanh.
 */
import { ChevronDown, UserPlus, Save } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { LEAD_SOURCES, ROOM_TYPES, TENANT_SEGMENTS } from "@/core/labels";
import { FEATURE_CHIPS, HCM_DISTRICTS, needsToChips } from "../logic";
import { ChipGroup } from "./bits";
import { PendingButton, useActionForm, type FormAction } from "./form-kit";

export type LeadFormValues = {
  fullName?: string; phone?: string | null; zalo?: string | null; source?: string | null; segment?: string | null;
  budgetMin?: number | null; budgetMax?: number | null; desiredAreas?: string[]; roomTypes?: string[]; workplace?: string | null;
  moveInDate?: string | null; occupants?: number; vehicles?: number;
  needs?: { mustHave?: Record<string, string>; niceToHave?: Record<string, string> } | null; note?: string | null;
};

const MAIN_TYPES = ["studio", "1pn", "2pn", "duplex", "gac_lung", "phong_tro", "sleepbox", "nguyen_can"];

export function LeadForm({
  action, values = {}, mode, assignees, extraAreas = [],
}: {
  action: FormAction;
  values?: LeadFormValues;
  mode: "create" | "edit";
  /** Chỉ lead.view_all: giao khách khi tạo */
  assignees?: { id: string; name: string }[];
  extraAreas?: string[];
}) {
  const { state, pending, onSubmit } = useActionForm(action);
  const areaOptions = [...new Set([...HCM_DISTRICTS, ...extraAreas])];
  const picked = values.desiredAreas ?? [];
  const otherAreas = picked.filter((a) => !areaOptions.includes(a));
  const must = needsToChips(values.needs?.mustHave);
  const nice = needsToChips(values.needs?.niceToHave);
  const chipOpts = FEATURE_CHIPS.map((c) => ({ value: c.id, label: c.label }));

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Tên khách" htmlFor="lead-name" required error={fieldError(state, "fullName")}>
          <Input id="lead-name" name="fullName" defaultValue={values.fullName ?? ""} autoComplete="off" required autoFocus={mode === "create"} placeholder="Anh Khoa" />
        </Field>
        <Field label="Số điện thoại" htmlFor="lead-phone" required error={fieldError(state, "phone")}>
          <Input id="lead-phone" name="phone" type="tel" inputMode="tel" defaultValue={values.phone ?? ""} required placeholder="0901 234 567" />
        </Field>
      </div>

      <Field label="Nguồn khách" error={fieldError(state, "source")}>
        <ChipGroup name="source" type="radio" size="sm" selected={values.source ? [values.source] : []}
          options={Object.entries(LEAD_SOURCES).map(([v, l]) => ({ value: v, label: l }))} />
      </Field>

      <div className="grid grid-cols-2 gap-3">
        <Field label="Ngân sách từ" htmlFor="lead-bmin" error={fieldError(state, "budgetMin")}>
          <Input id="lead-bmin" name="budgetMin" defaultValue={values.budgetMin ?? ""} placeholder="4tr" />
        </Field>
        <Field label="đến" htmlFor="lead-bmax" error={fieldError(state, "budgetMax")}>
          <Input id="lead-bmax" name="budgetMax" defaultValue={values.budgetMax ?? ""} placeholder="5tr5" />
        </Field>
      </div>

      <Field label="Quận mong muốn" error={fieldError(state, "desiredAreas")}>
        <ChipGroup name="desiredAreas" size="sm" selected={picked} options={areaOptions.map((a) => ({ value: a, label: a }))} />
        <Input name="desiredAreas" defaultValue={otherAreas.join(", ")} placeholder="Khu vực khác (cách nhau dấu phẩy)" className="mt-2" />
      </Field>

      <Field label="Loại phòng" error={fieldError(state, "roomTypes")}>
        <ChipGroup name="roomTypes" size="sm" selected={values.roomTypes ?? []} options={MAIN_TYPES.map((t) => ({ value: t, label: ROOM_TYPES[t] ?? t }))} />
      </Field>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <Field label="Ngày dọn vào" htmlFor="lead-move" error={fieldError(state, "moveInDate")} className="col-span-2 sm:col-span-1">
          <Input id="lead-move" name="moveInDate" type="date" defaultValue={values.moveInDate ?? ""} />
        </Field>
        <Field label="Số người" htmlFor="lead-occ" error={fieldError(state, "occupants")}>
          <Input id="lead-occ" name="occupants" type="number" min={1} max={20} inputMode="numeric" defaultValue={values.occupants ?? 1} />
        </Field>
        <Field label="Số xe" htmlFor="lead-veh" error={fieldError(state, "vehicles")}>
          <Input id="lead-veh" name="vehicles" type="number" min={0} max={20} inputMode="numeric" defaultValue={values.vehicles ?? 0} />
        </Field>
      </div>

      <Field label="Tiêu chí BẮT BUỘC" hint="Phòng thiếu tiêu chí này sẽ không được gợi ý.">
        <ChipGroup name="mustHave" size="sm" selected={must} options={chipOpts} />
      </Field>
      <Field label="Tiêu chí ưu tiên" hint="Có thì cộng điểm, không có vẫn gợi ý.">
        <ChipGroup name="niceToHave" size="sm" selected={nice} options={chipOpts} />
      </Field>

      <Field label="Ghi chú" htmlFor="lead-note" error={fieldError(state, "note")}>
        <Textarea id="lead-note" name="note" rows={2} defaultValue={mode === "edit" ? values.note ?? "" : ""} placeholder="Đi làm Pico Plaza, cần chỗ để xe hơi..." />
      </Field>

      <details className="group rounded-lg border border-slate-200 px-3 py-2" open={mode === "edit"}>
        <summary className="flex cursor-pointer list-none items-center justify-between text-sm font-medium text-slate-700">
          Thông tin thêm (Zalo, phân khúc, nơi làm việc{assignees ? ", giao sale" : ""}) <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
        </summary>
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
          <Field label="Zalo (nếu khác SĐT)" htmlFor="lead-zalo"><Input id="lead-zalo" name="zalo" defaultValue={values.zalo ?? ""} /></Field>
          <Field label="Phân khúc" htmlFor="lead-seg">
            <Select id="lead-seg" name="segment" defaultValue={values.segment ?? ""}>
              <option value="">—</option>
              {Object.entries(TENANT_SEGMENTS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
            </Select>
          </Field>
          <Field label="Nơi làm việc / học" htmlFor="lead-work" className="sm:col-span-2"><Input id="lead-work" name="workplace" defaultValue={values.workplace ?? ""} /></Field>
          {assignees && (
            <Field label="Giao cho" htmlFor="lead-assign" className="sm:col-span-2">
              <Select id="lead-assign" name="assignTo" defaultValue="">
                <option value="">Tôi</option>
                <option value="pool">Chưa giao (danh sách chung)</option>
                {assignees.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
              </Select>
            </Field>
          )}
        </div>
      </details>

      <FormMessage state={state} />
      <PendingButton pending={pending} size="lg" className="w-full sm:w-auto" pendingText="Đang lưu...">
        {mode === "create" ? <><UserPlus className="size-4" /> Lưu khách</> : <><Save className="size-4" /> Lưu thay đổi</>}
      </PendingButton>
    </form>
  );
}
