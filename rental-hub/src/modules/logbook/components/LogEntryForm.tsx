"use client";
import Link from "next/link";
import { useState, type ReactNode } from "react";
import { Loader2, Save } from "lucide-react";
import { Field, Input, Select, Textarea } from "@/components/ui/Form";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { LOG_SEVERITY, LOG_STATUS } from "@/core/labels";
import { createLogEntryAction } from "../actions";
import { MANUAL_CATEGORIES, QUICK_TITLES, SEVERITIES, STATUSES, isTrackedCategory, type ManualCategory } from "../logic";
import type { Assignee } from "../queries";
import { CATEGORY_ICON, SEVERITY_DOT } from "./shared";
import { PhotoPicker, usePhotoAction } from "./PhotoPicker";

const SHORT_LABEL: Record<ManualCategory, string> = {
  incident: "Sự cố",
  maintenance: "Bảo trì / sửa",
  inspection: "Kiểm tra",
  safety: "PCCC / An toàn",
  cleaning: "Vệ sinh",
  note: "Ghi chú",
};

const ROLE_SHORT: Record<Assignee["role"], string> = { technician: "Kỹ thuật", manager: "Quản lý" };

function Section({ title, children, className }: { title?: string; children: ReactNode; className?: string }) {
  return (
    <section className={cn("space-y-4 rounded-xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5", className)}>
      {title && <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">{title}</h2>}
      {children}
    </section>
  );
}

export function LogEntryForm({
  buildings, roomsByBuilding, assigneesByBuilding, defaults, cancelHref,
}: {
  buildings: { id: string; code: string; name: string }[];
  roomsByBuilding: Record<string, { id: string; code: string }[]>;
  assigneesByBuilding: Record<string, Assignee[]>;
  defaults: { buildingId?: string; roomId?: string; occurredAt: string };
  cancelHref: string;
}) {
  const { state, pending, onSubmit, picker } = usePhotoAction(createLogEntryAction);
  const [category, setCategory] = useState<ManualCategory>("incident");
  const [buildingId, setBuildingId] = useState(defaults.buildingId ?? (buildings.length === 1 ? buildings[0].id : ""));
  const [roomId, setRoomId] = useState(defaults.roomId ?? "");
  const [title, setTitle] = useState("");

  const rooms = buildingId ? roomsByBuilding[buildingId] ?? [] : [];
  const assignees = buildingId ? assigneesByBuilding[buildingId] ?? [] : [];
  const tracked = isTrackedCategory(category);
  const quick = QUICK_TITLES[category] ?? [];
  const err = (k: string) => fieldError(state, k);
  const hasDetailError = ["occurredAt", "cost", "assignedTo", "status"].some((k) => err(k));

  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-2xl space-y-4" noValidate>
      <Section title="Loại nhật ký">
        <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Loại nhật ký">
          {MANUAL_CATEGORIES.map((c) => {
            const Icon = CATEGORY_ICON[c];
            const active = category === c;
            return (
              <label
                key={c}
                className={cn(
                  "flex min-h-16 cursor-pointer flex-col items-center justify-center gap-1 rounded-xl border px-1 py-2 text-center text-xs font-medium transition-colors focus-within:ring-2 focus-within:ring-brand-500 sm:text-sm",
                  active ? "border-brand-600 bg-brand-50 text-brand-800 ring-1 ring-brand-600" : "border-slate-200 bg-white text-slate-600 hover:border-slate-300",
                )}
              >
                <input type="radio" name="category" value={c} checked={active} onChange={() => setCategory(c)} className="sr-only" />
                <Icon className="size-5" aria-hidden />
                {SHORT_LABEL[c]}
              </label>
            );
          })}
        </div>
        {err("category") && <p className="text-xs text-red-600">{err("category")}</p>}

        <div>
          <p className="mb-1.5 text-sm font-medium text-slate-700">Mức độ</p>
          <div className="grid grid-cols-4 gap-1.5" role="radiogroup" aria-label="Mức độ">
            {SEVERITIES.map((s) => (
              <label key={s} className="cursor-pointer">
                <input type="radio" name="severity" value={s} defaultChecked={s === "normal"} className="peer sr-only" />
                <span className="flex h-11 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-1 text-xs font-medium text-slate-600 transition-colors peer-checked:border-slate-800 peer-checked:bg-slate-800 peer-checked:text-white peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500 sm:text-sm">
                  <span className={cn("size-2 shrink-0 rounded-full", SEVERITY_DOT[s])} aria-hidden />
                  {LOG_SEVERITY[s].label}
                </span>
              </label>
            ))}
          </div>
        </div>
      </Section>

      <Section title="Vị trí">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Tòa nhà" htmlFor="buildingId" required error={err("buildingId")}>
            <Select
              id="buildingId"
              name="buildingId"
              value={buildingId}
              onChange={(e) => { setBuildingId(e.target.value); setRoomId(""); }}
              className="h-11"
            >
              {buildings.length !== 1 && <option value="">— Chọn tòa nhà —</option>}
              {buildings.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
            </Select>
          </Field>
          <Field label="Phòng" htmlFor="roomId" hint="Bỏ trống nếu là việc chung của tòa (hành lang, bể nước, PCCC...)" error={err("roomId")}>
            <Select id="roomId" name="roomId" value={roomId} onChange={(e) => setRoomId(e.target.value)} disabled={!buildingId} className="h-11">
              <option value="">— Cấp tòa nhà (không theo phòng) —</option>
              {rooms.map((r) => <option key={r.id} value={r.id}>Phòng {r.code}</option>)}
            </Select>
          </Field>
        </div>
      </Section>

      <Section title="Nội dung">
        <Field label="Tiêu đề" htmlFor="title" required error={err("title")}>
          <Input
            id="title"
            name="title"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={200}
            placeholder="VD: Rò nước ống cấp WC"
            className="h-11 text-base sm:text-sm"
            autoComplete="off"
          />
        </Field>
        {quick.length > 0 && (
          <div className="-mt-2 flex flex-wrap gap-1.5" aria-label="Gợi ý tiêu đề">
            {quick.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setTitle(t)}
                className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-600 hover:border-slate-300 hover:bg-white"
              >
                {t}
              </button>
            ))}
          </div>
        )}

        <PhotoPicker picker={picker} emphasize />

        <Field label="Mô tả chi tiết" htmlFor="content" error={err("content")}>
          <Textarea id="content" name="content" rows={4} maxLength={5000} placeholder="Hiện trạng, nguyên nhân, đã xử lý tạm thế nào..." className="text-base sm:text-sm" />
        </Field>
      </Section>

      <details open={hasDetailError || undefined} className="group rounded-xl border border-slate-200 bg-white shadow-sm">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3.5 text-sm font-semibold text-slate-700 sm:px-5 [&::-webkit-details-marker]:hidden">
          <span>Thêm chi tiết <span className="font-normal text-slate-500">· thời điểm, chi phí, người phụ trách{tracked ? ", trạng thái" : ""}</span></span>
          <span className="text-slate-400 transition-transform group-open:rotate-180" aria-hidden>▾</span>
        </summary>
        <div className="grid grid-cols-1 gap-4 border-t border-slate-100 px-4 py-4 sm:grid-cols-2 sm:px-5">
          <Field label="Thời điểm xảy ra" htmlFor="occurredAt" hint="Mặc định là bây giờ" error={err("occurredAt")}>
            <Input id="occurredAt" name="occurredAt" type="datetime-local" defaultValue={defaults.occurredAt} className="h-11" />
          </Field>
          <Field label="Chi phí" htmlFor="cost" hint="Gõ nhanh: 350k, 1tr2, 1.200.000" error={err("cost")}>
            <Input id="cost" name="cost" inputMode="text" placeholder="0" autoComplete="off" className="h-11" />
          </Field>
          <Field
            label="Người phụ trách"
            htmlFor="assignedTo"
            hint={buildingId && assignees.length === 0 ? "Tòa này chưa có kỹ thuật/quản lý nào được phân quyền." : undefined}
            error={err("assignedTo")}
          >
            <Select key={buildingId} id="assignedTo" name="assignedTo" defaultValue="" disabled={!buildingId} className="h-11">
              <option value="">— Chưa phân công —</option>
              {assignees.map((a) => <option key={a.id} value={a.id}>{a.name} ({ROLE_SHORT[a.role]})</option>)}
            </Select>
          </Field>
          {tracked && (
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-slate-700">Trạng thái xử lý</p>
              <div className="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Trạng thái xử lý">
                {STATUSES.map((s) => (
                  <label key={s} className="cursor-pointer">
                    <input type="radio" name="status" value={s} defaultChecked={s === "open"} className="peer sr-only" />
                    <span className="flex h-11 items-center justify-center rounded-lg border border-slate-200 bg-white px-1 text-center text-xs font-medium text-slate-600 peer-checked:border-brand-600 peer-checked:bg-brand-50 peer-checked:text-brand-800 peer-focus-visible:ring-2 peer-focus-visible:ring-brand-500">
                      {LOG_STATUS[s].label}
                    </span>
                  </label>
                ))}
              </div>
              {err("status") && <p className="text-xs text-red-600">{err("status")}</p>}
            </div>
          )}
        </div>
      </details>

      <div className="sticky bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 -mx-4 space-y-2 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur sm:mx-0 sm:rounded-xl sm:border lg:bottom-4">
        <FormMessage state={state} />
        <div className="flex gap-2">
          <Link href={cancelHref} className={buttonClass("secondary", "lg", "shrink-0")}>Hủy</Link>
          <button type="submit" disabled={pending || picker.busy} className={buttonClass("primary", "lg", "flex-1")}>
            {pending ? <Loader2 className="size-5 animate-spin" aria-hidden /> : <Save className="size-5" aria-hidden />}
            {pending ? (picker.photos.length ? "Đang gửi ảnh..." : "Đang lưu...") : picker.photos.length ? `Lưu nhật ký · ${picker.photos.length} ảnh` : "Lưu nhật ký"}
          </button>
        </div>
      </div>
    </form>
  );
}
