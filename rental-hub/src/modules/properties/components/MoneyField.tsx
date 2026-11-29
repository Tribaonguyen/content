"use client";
import { useState } from "react";
import { Field, Input } from "@/components/ui/Form";
import { formatVND, parseMoney } from "@/core/format";

/** Ô nhập tiền: gõ "4tr2", "4.200.000", "500k" — hiện ngay số tiền đã hiểu bên dưới. */
export function MoneyField({
  label, name, defaultValue, error, required, hint, placeholder,
}: {
  label: string;
  name: string;
  defaultValue?: string;
  error?: string;
  required?: boolean;
  hint?: string;
  placeholder?: string;
}) {
  const [text, setText] = useState(defaultValue ?? "");
  const parsed = text.trim() ? parseMoney(text) : null;
  const preview = !text.trim()
    ? hint
    : parsed === null
      ? "Chưa đọc được số tiền — vd: 4tr2, 4.200.000, 500k"
      : `= ${formatVND(parsed)}`;
  return (
    <Field label={label} htmlFor={name} required={required} error={error} hint={preview}>
      <Input
        id={name}
        name={name}
        value={text}
        onChange={(e) => setText(e.target.value)}
        required={required}
        autoComplete="off"
        placeholder={placeholder ?? "vd: 4tr2"}
        className="tabular-nums"
      />
    </Field>
  );
}
