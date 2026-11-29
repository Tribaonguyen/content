"use client";
/**
 * Ô nhập dùng trong form dự án đầu tư — controlled, giữ chuỗi đang gõ khi đang focus, hiện số đã chuẩn hóa khi rời ô.
 *  - MoneyInput: "160tr", "4tr6", "500k", "4.100.000" (parseMoney)
 *  - PctInput: "5" / "6,3" → 0.05 / 0.063
 *  - NumInput: số thập phân ("0,5")
 */
import { useState, type ReactNode } from "react";
import { Plus, Trash2 } from "lucide-react";
import { formatVND, parseMoney } from "@/core/format";
import { cn } from "@/components/ui/cn";
import { parseDecimalInput, parsePctInput, pctToInput } from "../logic";

const control =
  "block h-10 w-full rounded-lg border bg-white px-3 text-sm text-slate-900 shadow-sm placeholder:text-slate-400 focus:outline-none focus:ring-2 disabled:bg-slate-50";
const ok = "border-slate-300 focus:border-brand-500 focus:ring-brand-500/20";
const bad = "border-red-400 focus:border-red-500 focus:ring-red-500/20";

type Common = { id?: string; className?: string; placeholder?: string; "aria-label"?: string; disabled?: boolean };

export function MoneyInput({
  value, onChange, nullable, ...rest
}: Common & { value: number | null | undefined; onChange: (v: number | null) => void; nullable?: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? (value === null || value === undefined ? "" : formatVND(value, false));
  const parsed = text === null ? value ?? null : text.trim() ? parseMoney(text) : null;
  const invalid = text !== null && text.trim() !== "" && parsed === null;
  return (
    <div className={cn("relative", rest.className)}>
      <input
        id={rest.id}
        aria-label={rest["aria-label"]}
        disabled={rest.disabled}
        inputMode="text"
        autoComplete="off"
        className={cn(control, "pr-7 text-right tabular-nums", invalid ? bad : ok)}
        placeholder={rest.placeholder ?? (nullable ? "—" : "vd: 4tr6")}
        value={shown}
        onFocus={() => setText(value === null || value === undefined ? "" : formatVND(value, false))}
        onBlur={() => setText(null)}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          if (!t.trim()) onChange(nullable ? null : 0);
          else {
            const p = parseMoney(t);
            if (p !== null && p >= 0) onChange(p);
          }
        }}
        title={invalid ? "Chưa đọc được số tiền — vd: 160tr, 4tr6, 500k, 4.100.000" : undefined}
      />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-slate-400">₫</span>
    </div>
  );
}

export function PctInput({
  value, onChange, nullable, ...rest
}: Common & { value: number | null | undefined; onChange: (v: number | null) => void; nullable?: boolean }) {
  const [text, setText] = useState<string | null>(null);
  const shown = text ?? pctToInput(value);
  const parsed = text === null ? 0 : parsePctInput(text);
  const invalid = text !== null && Number.isNaN(parsed);
  return (
    <div className={cn("relative", rest.className)}>
      <input
        id={rest.id}
        aria-label={rest["aria-label"]}
        disabled={rest.disabled}
        inputMode="decimal"
        autoComplete="off"
        className={cn(control, "pr-7 text-right tabular-nums", invalid ? bad : ok)}
        placeholder={rest.placeholder ?? "0"}
        value={shown}
        onFocus={() => setText(pctToInput(value))}
        onBlur={() => setText(null)}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          const p = parsePctInput(t);
          if (p === null) onChange(nullable ? null : 0);
          else if (!Number.isNaN(p)) onChange(p);
        }}
      />
      <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-slate-400">%</span>
    </div>
  );
}

export function NumInput({
  value, onChange, int, min = 0, max, suffix, ...rest
}: Common & { value: number; onChange: (v: number) => void; int?: boolean; min?: number; max?: number; suffix?: string }) {
  const [text, setText] = useState<string | null>(null);
  const fmt = (v: number) => String(v).replace(".", ",");
  const shown = text ?? fmt(value);
  const parsed = text === null ? value : parseDecimalInput(text);
  const invalid = text !== null && (parsed === null || Number.isNaN(parsed) || (int && !Number.isInteger(parsed)) || parsed < min || (max !== undefined && parsed > max));
  return (
    <div className={cn("relative", rest.className)}>
      <input
        id={rest.id}
        aria-label={rest["aria-label"]}
        disabled={rest.disabled}
        inputMode={int ? "numeric" : "decimal"}
        autoComplete="off"
        className={cn(control, "text-right tabular-nums", suffix && "pr-12", invalid ? bad : ok)}
        placeholder={rest.placeholder}
        value={shown}
        onFocus={() => setText(fmt(value))}
        onBlur={() => setText(null)}
        onChange={(e) => {
          const t = e.target.value;
          setText(t);
          const p = parseDecimalInput(t);
          if (p === null) onChange(min > 0 ? min : 0);
          else if (!Number.isNaN(p) && (!int || Number.isInteger(p)) && p >= min && (max === undefined || p <= max)) onChange(p);
        }}
      />
      {suffix && <span className="pointer-events-none absolute inset-y-0 right-2.5 flex items-center text-xs text-slate-400">{suffix}</span>}
    </div>
  );
}

export function TextInput({ value, onChange, ...rest }: Common & { value: string; onChange: (v: string) => void; maxLength?: number }) {
  return (
    <input
      id={rest.id}
      aria-label={rest["aria-label"]}
      disabled={rest.disabled}
      className={cn(control, ok, rest.className)}
      placeholder={rest.placeholder}
      value={value}
      maxLength={rest.maxLength ?? 120}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}

export function IconButton({ onClick, label, children, className }: { onClick: () => void; label: string; children: ReactNode; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label}
      className={cn("grid size-10 shrink-0 place-items-center rounded-lg text-slate-400 hover:bg-red-50 hover:text-red-600", className)}>
      {children}
    </button>
  );
}

export function AddButton({ onClick, children, disabled }: { onClick: () => void; children: ReactNode; disabled?: boolean }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className="inline-flex items-center gap-1.5 rounded-lg px-2 py-1.5 text-sm font-medium text-brand-700 hover:bg-brand-50 disabled:opacity-40">
      <Plus className="size-4" /> {children}
    </button>
  );
}

/** Danh sách {tên, số tiền} có thêm/xóa dòng. */
export function NamedAmountList({
  items, onChange, addLabel, amountLabel = "Số tiền", total,
}: { items: { name: string; amount: number }[]; onChange: (v: { name: string; amount: number }[]) => void; addLabel: string; amountLabel?: string; total?: ReactNode }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex items-center gap-2">
          <TextInput className="min-w-0 flex-1" aria-label="Tên khoản" value={it.name} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, name: v } : x)))} />
          <MoneyInput className="w-36 shrink-0 sm:w-44" aria-label={amountLabel} value={it.amount} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, amount: v ?? 0 } : x)))} />
          <IconButton label="Xóa dòng" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="size-4" /></IconButton>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <AddButton onClick={() => onChange([...items, { name: "", amount: 0 }])}>{addLabel}</AddButton>
        {total && <span className="text-sm text-slate-600">{total}</span>}
      </div>
    </div>
  );
}

/** Danh sách {tên, %} có thêm/xóa dòng. */
export function NamedPctList({
  items, onChange, addLabel,
}: { items: { name: string; pct: number }[]; onChange: (v: { name: string; pct: number }[]) => void; addLabel: string }) {
  return (
    <div className="space-y-2">
      {items.map((it, i) => (
        <div key={i} className="flex items-center gap-2">
          <TextInput className="min-w-0 flex-1" aria-label="Tên khoản" value={it.name} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, name: v } : x)))} />
          <PctInput className="w-28 shrink-0" aria-label="% doanh thu" value={it.pct} onChange={(v) => onChange(items.map((x, j) => (j === i ? { ...x, pct: v ?? 0 } : x)))} />
          <IconButton label="Xóa dòng" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="size-4" /></IconButton>
        </div>
      ))}
      <AddButton onClick={() => onChange([...items, { name: "", pct: 0 }])}>{addLabel}</AddButton>
    </div>
  );
}
