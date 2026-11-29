"use client";
/** Các form trên trang xem trước lần nhập: mapping cột (phân tích lại), sửa nhanh 1 dòng. */
import { Checkbox, Field, Input, Select } from "@/components/ui/Form";
import { FormMessage } from "@/components/ui/FormMessage";
import { ROOM_TYPES } from "@/core/labels";
import { formatVND } from "@/core/format";
import { FIELD_KEYS, FIELD_LABELS, type ColumnInfo } from "../normalize";
import { reanalyzeAction, updateRowAction } from "../actions";
import { PendingButton, useSubmitAction } from "./client-utils";

export function MappingForm({
  batchId, columns, headerRow, headerOverride, includeRented, markMissingRented, defaultRoomType, editCount,
}: {
  batchId: string;
  columns: ColumnInfo[];
  headerRow: number;
  headerOverride: number | null;
  includeRented: boolean;
  markMissingRented: boolean;
  defaultRoomType: string | null;
  editCount: number;
}) {
  const { state, onSubmit, pending } = useSubmitAction(reanalyzeAction);
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <input type="hidden" name="batchId" value={batchId} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {columns.map((c) => (
          <div key={c.index} className="rounded-lg border border-slate-200 p-2.5">
            <div className="flex items-baseline justify-between gap-2">
              <p className="min-w-0 truncate text-sm font-medium text-slate-800" title={c.header}>
                <span className="mr-1 rounded bg-slate-100 px-1 font-mono text-[11px] text-slate-500">{c.letter}</span>
                {c.header || <i className="text-slate-400">(không tên)</i>}
              </p>
              {!c.auto && <span className="shrink-0 text-[11px] text-brand-700">đã chỉnh</span>}
            </div>
            <p className="mt-0.5 truncate text-xs text-slate-500" title={c.samples.join(" | ")}>{c.samples.join(" · ") || "—"}</p>
            <label className="sr-only" htmlFor={`map_${c.index}`}>Trường cho cột {c.letter}</label>
            <Select id={`map_${c.index}`} name={`map_${c.index}`} defaultValue={c.field ?? ""} className="mt-1.5 h-9">
              <option value="">— Bỏ qua cột —</option>
              {FIELD_KEYS.filter((f) => f !== "stt").map((f) => <option key={f} value={f}>{FIELD_LABELS[f]}</option>)}
            </Select>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Field label="Dòng tiêu đề (header)" htmlFor="headerRow" hint={`Tự dò: dòng ${headerRow + 1}. Để trống = tự dò; 0 = không có tiêu đề.`}>
          <Input id="headerRow" name="headerRow" type="number" min={0} max={200} defaultValue={headerOverride === null ? "" : headerOverride + 1} placeholder="tự dò" />
        </Field>
        <Field label="Loại phòng mặc định" htmlFor="defaultRoomType" hint="Dùng khi file không ghi loại phòng.">
          <Select id="defaultRoomType" name="defaultRoomType" defaultValue={defaultRoomType ?? ""}>
            <option value="">— Không (cần duyệt) —</option>
            {Object.entries(ROOM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <div className="space-y-2 pt-1">
          <Checkbox name="includeRented" defaultChecked={includeRented} label="Nhập cả phòng đang thuê" />
          <Checkbox name="markMissingRented" defaultChecked={markMissingRented} label="Tin vắng mặt → Đã cho thuê" />
          {editCount > 0 && <Checkbox name="resetEdits" label={`Bỏ ${editCount} sửa tay`} />}
        </div>
      </div>
      <FormMessage state={state} />
      <PendingButton pending={pending} variant="secondary" pendingText="Đang phân tích...">Áp dụng & phân tích lại</PendingButton>
    </form>
  );
}

export function RowEditForm({
  rowId, price, roomType, roomTypeKnown, districtOld, externalCode, action,
}: {
  rowId: string;
  price: number | null;
  roomType: string;
  roomTypeKnown: boolean;
  districtOld: string | null;
  externalCode: string | null;
  action: "auto" | "import" | "skip";
}) {
  const initial: Record<string, string> = {
    price: price !== null ? formatVND(price, false) : "",
    roomType: roomTypeKnown ? roomType : "",
    districtOld: districtOld ?? "",
    externalCode: externalCode ?? "",
    action,
  };
  // Chỉ gửi ô đã đổi → sửa tay không ghi đè các trường khác khi phân tích lại
  const { state, onSubmit, pending } = useSubmitAction(updateRowAction, (fd) => {
    for (const [k, v] of Object.entries(initial)) if (String(fd.get(k) ?? "").trim() === v) fd.delete(k);
  });
  return (
    <form onSubmit={onSubmit} className="space-y-2">
      <input type="hidden" name="rowId" value={rowId} />
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <Field label="Giá" htmlFor={`p-${rowId}`}>
          <Input id={`p-${rowId}`} name="price" defaultValue={initial.price} placeholder="4tr1" className="h-9 tabular-nums" autoComplete="off" />
        </Field>
        <Field label="Loại phòng" htmlFor={`t-${rowId}`}>
          <Select id={`t-${rowId}`} name="roomType" defaultValue={initial.roomType} className="h-9">
            {!roomTypeKnown && <option value="">Chưa rõ (đang tạm: {ROOM_TYPES[roomType] ?? roomType})</option>}
            {Object.entries(ROOM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
        <Field label="Quận" htmlFor={`d-${rowId}`}>
          <Input id={`d-${rowId}`} name="districtOld" defaultValue={districtOld ?? ""} placeholder="Bình Thạnh / Q.3" className="h-9" />
        </Field>
        <Field label="Mã phòng" htmlFor={`c-${rowId}`}>
          <Input id={`c-${rowId}`} name="externalCode" defaultValue={externalCode ?? ""} className="h-9" />
        </Field>
        <Field label="Hành động" htmlFor={`a-${rowId}`} className="col-span-2 sm:col-span-1">
          <Select id={`a-${rowId}`} name="action" defaultValue={action} className="h-9">
            <option value="auto">Tự động</option>
            <option value="import">Nhập (bỏ qua cảnh báo)</option>
            <option value="skip">Bỏ qua dòng</option>
          </Select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PendingButton pending={pending} size="sm" pendingText="Đang lưu...">Lưu dòng</PendingButton>
        <FormMessage state={state} />
      </div>
    </form>
  );
}
