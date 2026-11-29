"use client";
import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, Plus, Trash2, Info } from "lucide-react";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { Field, Input, Textarea, Checkbox } from "@/components/ui/Form";
import { Button, buttonClass } from "@/components/ui/Button";
import { LabelBadge } from "@/components/ui/Badge";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";
import { DEPOSIT_STATUS } from "@/core/labels";
import { formatVND, parseMoney, periodLabel } from "@/core/format";
import { computeSettlement, isValidISODate } from "../logic";
import { checkoutAction } from "../actions";
import { PendingButton, useActionForm } from "./form-kit";

type Row = { amount: string; note: string };

const PRESETS = ["Vệ sinh phòng", "Hư hỏng nội thất", "Tiền phòng lẻ ngày", "Điện nước tới ngày trả"];

export function CheckoutForm({
  contractId, buildingId, deposit, unpaidTotal, defaultMoveOut, startDate,
}: {
  contractId: string;
  buildingId: string;
  deposit: number;
  unpaidTotal: number;
  defaultMoveOut: string;
  startDate: string;
}) {
  const { state, pending, onSubmit } = useActionForm(checkoutAction);
  const err = (k: string) => fieldError(state, k);
  const [moveOutDate, setMoveOutDate] = useState(defaultMoveOut);
  const [rows, setRows] = useState<Row[]>([]);
  const [roomAfter, setRoomAfter] = useState<"vacant" | "maintenance">("vacant");
  const [note, setNote] = useState("");
  const [confirmed, setConfirmed] = useState(false);

  const parsed = rows.map((r) => parseMoney(r.amount));
  const s = computeSettlement(deposit, rows.map((r, i) => ({ amount: parsed[i] ?? 0, note: r.note })));
  const period = isValidISODate(moveOutDate) ? moveOutDate.slice(0, 7) : null;
  const hasDebtRow = rows.some((r) => r.note.startsWith("Công nợ hóa đơn"));
  const payload = {
    contractId, moveOutDate, roomAfter, note: note || undefined,
    deductions: rows.map((r) => ({ amount: r.amount, note: r.note })),
  };
  const add = (r: Row) => setRows([...rows, r]);

  return (
    <form onSubmit={onSubmit} className="space-y-4" noValidate>
      <input type="hidden" name="payload" value={JSON.stringify(payload)} />

      <Card>
        <CardHeader title="1. Ngày trả phòng & tình trạng phòng" />
        <CardBody className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Ngày trả phòng thực tế" htmlFor="moveOutDate" required error={err("moveOutDate")}>
              <Input id="moveOutDate" type="date" min={startDate} value={moveOutDate} onChange={(e) => setMoveOutDate(e.target.value)} />
            </Field>
            <fieldset className="space-y-1.5">
              <legend className="text-sm font-medium text-slate-700">Sau khi trả, phòng chuyển sang</legend>
              <div className="grid grid-cols-2 gap-2">
                {([["vacant", "Trống — cho thuê ngay"], ["maintenance", "Bảo trì — cần dọn/sửa"]] as const).map(([k, label]) => (
                  <button key={k} type="button" aria-pressed={roomAfter === k} onClick={() => setRoomAfter(k)}
                    className={cn(buttonClass(roomAfter === k ? "primary" : "secondary"), "h-auto w-full whitespace-normal py-2 text-left")}>
                    {label}
                  </button>
                ))}
              </div>
            </fieldset>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="2. Khấu trừ vào cọc" description={`Tiền cọc đang giữ: ${formatVND(deposit)}`} />
        <CardBody className="space-y-3">
          {rows.length === 0 && <p className="text-sm text-slate-500">Không có khoản khấu trừ → hoàn đủ cọc.</p>}
          {rows.map((r, i) => (
            <div key={i} className="grid grid-cols-[1fr_auto] gap-2 rounded-lg border border-slate-200 p-3 sm:grid-cols-[10rem_1fr_auto]">
              <Field label="Số tiền" error={err(`deductions.${i}.amount`) ?? (r.amount.trim() && parsed[i] === null ? "Không đọc được" : undefined)}
                hint={parsed[i] !== null && r.amount.trim() ? `= ${formatVND(parsed[i])}` : undefined}>
                <Input inputMode="decimal" value={r.amount} placeholder="vd 300k"
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
              </Field>
              <Field label="Lý do" error={err(`deductions.${i}.note`)} className="col-span-2 row-start-2 sm:col-span-1 sm:row-start-1 sm:col-start-2">
                <Input value={r.note} placeholder="Hư hỏng, vệ sinh, nợ..."
                  onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, note: e.target.value } : x)))} />
              </Field>
              <Button type="button" variant="ghost" size="sm" className="mt-6 sm:col-start-3" aria-label="Xóa khoản"
                onClick={() => setRows(rows.filter((_, j) => j !== i))}><Trash2 className="size-4" /></Button>
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            {unpaidTotal > 0 && !hasDebtRow && (
              <Button type="button" variant="secondary" size="sm" onClick={() => add({ amount: String(unpaidTotal), note: "Công nợ hóa đơn chưa thu" })}>
                <Plus className="size-4" /> Trừ công nợ chưa thu ({formatVND(unpaidTotal)})
              </Button>
            )}
            {PRESETS.map((p) => (
              <Button key={p} type="button" variant="ghost" size="sm" onClick={() => add({ amount: "", note: p })}>
                <Plus className="size-4" /> {p}
              </Button>
            ))}
            <Button type="button" variant="ghost" size="sm" onClick={() => add({ amount: "", note: "" })}><Plus className="size-4" /> Khoản khác</Button>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="3. Kết quả quyết toán" />
        <CardBody className="space-y-4">
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div className="rounded-lg bg-slate-50 p-3"><dt className="text-slate-500">Tiền cọc</dt><dd className="text-lg font-semibold tabular-nums">{formatVND(s.deposit)}</dd></div>
            <div className="rounded-lg bg-slate-50 p-3"><dt className="text-slate-500">Khấu trừ</dt><dd className="text-lg font-semibold tabular-nums">{formatVND(s.totalDeduction)}</dd></div>
            {s.owed > 0 ? (
              <div className="col-span-2 rounded-lg border border-red-200 bg-red-50 p-3">
                <dt className="flex items-center gap-1 text-red-700"><AlertTriangle className="size-4" /> Khách còn nợ (sau khi trừ hết cọc)</dt>
                <dd className="text-xl font-bold tabular-nums text-red-700">{formatVND(s.owed)}</dd>
              </div>
            ) : (
              <div className="col-span-2 rounded-lg border border-emerald-200 bg-emerald-50 p-3">
                <dt className="text-emerald-800">Hoàn cọc cho khách</dt>
                <dd className="text-xl font-bold tabular-nums text-emerald-700">{formatVND(s.refund)}</dd>
              </div>
            )}
          </dl>
          <p className="flex items-center gap-2 text-sm text-slate-600">Trạng thái cọc sau quyết toán: <LabelBadge map={DEPOSIT_STATUS} value={s.depositStatus} /></p>
          {unpaidTotal > 0 && !hasDebtRow && (
            <p className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" /> Khách còn {formatVND(unpaidTotal)} hóa đơn chưa thu mà chưa được trừ vào cọc.
            </p>
          )}
          <p className="flex items-start gap-2 rounded-lg border border-blue-200 bg-blue-50 px-3 py-2 text-sm text-blue-900">
            <Info className="mt-0.5 size-4 shrink-0" />
            <span>
              Lập hóa đơn cuối (tiền phòng lẻ ngày + điện nước tới ngày trả) tại{" "}
              {period ? (
                <Link href={`/billing/readings?buildingId=${buildingId}&period=${period}`} className="font-medium underline" target="_blank">
                  Chỉ số & hóa đơn {periodLabel(period)}
                </Link>
              ) : "trang Chỉ số & hóa đơn"}
              . Nếu đã biết số tiền, có thể thêm vào khấu trừ ở trên.
            </span>
          </p>
          <Field label="Ghi chú quyết toán" htmlFor="settle-note" error={err("note")}>
            <Textarea id="settle-note" rows={2} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Bàn giao chìa khóa, hình thức hoàn cọc..." />
          </Field>
          <div className="space-y-1">
            <Checkbox name="confirm" label="Tôi đã kiểm tra phòng và xác nhận số liệu quyết toán ở trên" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
            {err("confirm") && <p className="text-xs text-red-600">{err("confirm")}</p>}
          </div>
          <FormMessage state={state} />
          <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Link href={`/contracts/${contractId}`} className={buttonClass("secondary")}>Quay lại</Link>
            <PendingButton pending={pending} variant="danger" disabled={!confirmed} pendingText="Đang quyết toán...">
              Xác nhận trả phòng
            </PendingButton>
          </div>
        </CardBody>
      </Card>
    </form>
  );
}
