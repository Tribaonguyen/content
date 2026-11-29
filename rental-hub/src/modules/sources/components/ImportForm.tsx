"use client";
/**
 * Chọn cách nhập: (a) Dán từ Google Sheet/Excel · (b) Tải file .xlsx/.csv · (c) Link Google Sheet.
 * Gửi qua onSubmit để KHÔNG mất dữ liệu đã dán khi có lỗi.
 */
import { useState, useTransition } from "react";
import { ClipboardPaste, FileSpreadsheet, Link2 } from "lucide-react";
import { Checkbox, Field, Input, Select, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";
import { ROOM_TYPES } from "@/core/labels";
import { createImportAction, inspectWorkbookAction } from "../actions";
import { PendingButton, useSubmitAction } from "./client-utils";

type Mode = "paste" | "file" | "gsheet";

const MODES: { id: Mode; label: string; hint: string; Icon: typeof ClipboardPaste }[] = [
  { id: "paste", label: "Dán từ Google Sheet / Excel", hint: "Nhanh nhất", Icon: ClipboardPaste },
  { id: "file", label: "Tải file .xlsx / .csv", hint: "Giữ được link ảnh", Icon: FileSpreadsheet },
  { id: "gsheet", label: "Link Google Sheet", hint: "Sheet phải công khai", Icon: Link2 },
];

export function ImportForm({
  partners, defaultPartnerId,
}: {
  partners: { id: string; name: string; sheetUrl: string | null }[];
  defaultPartnerId?: string;
}) {
  const { state, onSubmit, pending } = useSubmitAction(createImportAction);
  const [mode, setMode] = useState<Mode>("paste");
  const [partnerId, setPartnerId] = useState(defaultPartnerId ?? "");
  const [text, setText] = useState("");
  const [url, setUrl] = useState(partners.find((p) => p.id === defaultPartnerId)?.sheetUrl ?? "");
  const [sheets, setSheets] = useState<{ name: string; rows: number }[] | null>(null);
  const [sheetError, setSheetError] = useState<string | null>(null);
  const [inspecting, startInspect] = useTransition();

  const lines = text ? text.split("\n").filter((l) => l.trim()).length : 0;

  function onFile(file: File | null) {
    setSheets(null);
    setSheetError(null);
    if (!file || !/\.xlsx$/i.test(file.name)) return;
    const fd = new FormData();
    fd.set("file", file);
    startInspect(async () => {
      const r = await inspectWorkbookAction(fd);
      if (r.ok) setSheets(r.sheets);
      else setSheetError(r.error);
    });
  }

  return (
    <form onSubmit={onSubmit} className="space-y-5">
      <input type="hidden" name="mode" value={mode} />
      <Field label="Đối tác" htmlFor="partnerId" required error={fieldError(state, "partnerId")}>
        <Select
          id="partnerId" name="partnerId" required value={partnerId}
          onChange={(e) => {
            setPartnerId(e.target.value);
            const p = partners.find((x) => x.id === e.target.value);
            if (p?.sheetUrl && !url) setUrl(p.sheetUrl);
          }}
        >
          <option value="">— Chọn đối tác —</option>
          {partners.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </Select>
      </Field>

      <div>
        <p className="mb-2 text-sm font-medium text-slate-700">Cách nhập</p>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3" role="tablist">
          {MODES.map(({ id, label, hint, Icon }) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={mode === id}
              onClick={() => setMode(id)}
              className={cn(
                "flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left text-sm transition-colors",
                mode === id ? "border-brand-500 bg-brand-50 text-brand-800 ring-1 ring-brand-500" : "border-slate-200 bg-white text-slate-700 hover:border-slate-300",
              )}
            >
              <Icon className="size-5 shrink-0" />
              <span className="min-w-0">
                <span className="block font-medium">{label}</span>
                <span className="block text-xs text-slate-500">{hint}</span>
              </span>
            </button>
          ))}
        </div>
      </div>

      {mode === "paste" && (
        <Field
          label="Dữ liệu dán"
          htmlFor="text"
          hint={lines ? `${lines} dòng — bấm "Phân tích" để xem trước.` : "Mở sheet của đối tác → chọn cả bảng (Ctrl+A hoặc kéo chọn, gồm dòng tiêu đề) → Ctrl+C → dán vào đây (Ctrl+V)."}
        >
          <Textarea
            id="text" name="text" value={text} onChange={(e) => setText(e.target.value)} rows={10} spellCheck={false}
            className="font-mono text-xs" placeholder={"Quận\tĐỊA CHỈ\tMÃ PHÒNG\tGIÁ\tĐẶC ĐIỂM\tTHỜI GIAN\tLưu Ý\nBình Thạnh\t12/3 Xô Viết Nghệ Tĩnh, BT\t501, G03\t3.800.000 đ\tstudio\t1/12 trống\t..."}
          />
        </Field>
      )}

      {mode === "file" && (
        <div className="space-y-3">
          <Field label="File" htmlFor="file" hint="Excel .xlsx (nhiều tab → chọn tab) hoặc .csv (UTF-8, phân cách , hoặc ;). Tối đa 5MB.">
            <Input
              id="file" name="file" type="file" accept=".xlsx,.csv,.tsv,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
              onChange={(e) => onFile(e.target.files?.[0] ?? null)} className="h-auto py-1.5"
            />
          </Field>
          {inspecting && <p className="text-sm text-slate-500">Đang đọc danh sách tab...</p>}
          {sheetError && <p className="text-sm text-red-600">{sheetError}</p>}
          {sheets && sheets.length > 0 && (
            <Field label="Tab (sheet)" htmlFor="sheetName" hint={sheets.length > 1 ? `File có ${sheets.length} tab — chọn tab cần nhập.` : undefined}>
              <Select id="sheetName" name="sheetName" defaultValue={sheets.find((s) => s.rows > 0)?.name ?? sheets[0].name}>
                {sheets.map((s) => <option key={s.name} value={s.name}>{s.name} ({s.rows} dòng)</option>)}
              </Select>
            </Field>
          )}
        </div>
      )}

      {mode === "gsheet" && (
        <Field
          label="Link Google Sheet" htmlFor="url"
          hint={<>Server tải bản CSV của tab trong link (giữ phần <code>#gid=...</code> để đúng tab). Chỉ chạy được khi sheet chia sẻ <b>“Bất kỳ ai có đường liên kết”</b>; nếu lỗi hãy dùng cách Dán.</>}
        >
          <Input id="url" name="url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://docs.google.com/spreadsheets/d/.../edit#gid=0" />
        </Field>
      )}

      <div className="space-y-2 rounded-lg bg-slate-50 p-3">
        <p className="text-sm font-medium text-slate-700">Tùy chọn</p>
        <Checkbox name="includeRented" label="Nhập cả phòng đang thuê (làm dữ liệu giá thị trường)" />
        <Checkbox name="markMissingRented" label="Tin cũ không còn trong file → đánh dấu Đã cho thuê" />
        <p className="pl-6 text-xs text-slate-500">Chỉ bật khi file là danh sách ĐẦY ĐỦ phòng trống của đối tác (không bật khi nhập 1 tab lẻ).</p>
        <Field label="Loại phòng mặc định khi file không ghi" htmlFor="defaultRoomType" className="max-w-xs pt-1">
          <Select id="defaultRoomType" name="defaultRoomType" defaultValue="">
            <option value="">— Không (đánh dấu cần duyệt) —</option>
            {Object.entries(ROOM_TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </Select>
        </Field>
      </div>

      <FormMessage state={state} />
      <PendingButton pending={pending} pendingText="Đang phân tích..." size="lg" className="w-full sm:w-auto">
        Phân tích & xem trước
      </PendingButton>
    </form>
  );
}
