"use client";
import { useActionState, useMemo, useState, type KeyboardEvent } from "react";
import { AlertTriangle, CheckCircle2, Lock, Search } from "lucide-react";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage } from "@/components/ui/FormMessage";
import { Checkbox, Input } from "@/components/ui/Form";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/components/ui/cn";
import { formatDate, formatNumber } from "@/core/format";
import { isAbnormalUsage, parseReading, round2 } from "../logic";
import type { ReadingLine, ReadingRoom } from "../queries";
import { saveReadingsAction } from "../actions";

const key = (kind: "cur" | "prev", roomId: string, serviceId: string) => `${kind}:${roomId}:${serviceId}`;

type Eval = {
  curKey: string;
  prevKey: string;
  cur: number | null | undefined;
  prev: number | null | undefined;
  usage: number | null;
  error: string | null;
  prevError: string | null;
  warn: string | null;
  changed: boolean;
  filled: boolean;
};

function evaluate(room: ReadingRoom, line: ReadingLine, values: Record<string, string>): Eval {
  const curKey = key("cur", room.roomId, line.serviceId);
  const prevKey = key("prev", room.roomId, line.serviceId);
  const cur = parseReading(values[curKey] ?? "");
  const prevRaw = values[prevKey] ?? "";
  const prev = line.previousLocked ? line.previous : parseReading(prevRaw);
  let error: string | null = null;
  let warn: string | null = null;
  let usage: number | null = null;
  const prevError = !line.previousLocked && prev === null ? "Số không hợp lệ" : null;
  if (cur === null) error = "Số không hợp lệ (tối đa 2 số lẻ)";
  else if (cur !== undefined) {
    if (prev === undefined) error = null; // báo ở ô chỉ số cũ
    else if (prev !== null && cur < prev) error = "Chỉ số mới nhỏ hơn chỉ số cũ";
    else if (prev !== null) {
      usage = round2(cur - prev);
      if (isAbnormalUsage(usage, line.avgUsage)) {
        warn = `Cao bất thường: gấp ${formatNumber(usage / line.avgUsage!, 1)} lần TB 3 kỳ trước (${formatNumber(line.avgUsage, 1)} ${line.unit})`;
      }
    }
  }
  const needPrev = !line.previousLocked && cur !== undefined && cur !== null && prev === undefined;
  const changed = cur !== undefined && cur !== null && (cur !== line.current || (!line.previousLocked && prev !== line.previous));
  return {
    curKey, prevKey, cur, prev, usage, error, warn, changed,
    prevError: prevError ?? (needPrev ? "Nhập chỉ số cũ (lúc nhận phòng)" : null),
    filled: cur !== undefined && cur !== null,
  };
}

export function ReadingsGrid({ buildingId, period, rooms }: { buildingId: string; period: string; rooms: ReadingRoom[] }) {
  const [state, action] = useActionState(saveReadingsAction, null);
  const [values, setValues] = useState<Record<string, string>>(() => {
    const v: Record<string, string> = {};
    for (const r of rooms) {
      for (const l of r.lines) {
        if (l.current !== null) v[key("cur", r.roomId, l.serviceId)] = String(l.current);
        if (!l.previousLocked && l.previous !== null) v[key("prev", r.roomId, l.serviceId)] = String(l.previous);
      }
    }
    return v;
  });
  const [onlyPending, setOnlyPending] = useState(false);
  const [q, setQ] = useState("");
  const [clientError, setClientError] = useState<string | null>(null);
  const serverErrors = state && !state.ok ? state.fieldErrors ?? {} : {};

  const evals = useMemo(() => {
    const m = new Map<string, Eval>();
    for (const r of rooms) for (const l of r.lines) m.set(`${r.roomId}:${l.serviceId}`, evaluate(r, l, values));
    return m;
  }, [rooms, values]);

  const all = [...evals.values()];
  const changedCount = all.filter((e) => e.changed).length;
  const errorCount = all.filter((e) => e.error || e.prevError).length;
  const warnCount = all.filter((e) => e.warn).length;
  const doneRooms = rooms.filter((r) => r.lines.every((l) => evals.get(`${r.roomId}:${l.serviceId}`)?.filled)).length;

  const set = (k: string, v: string) => {
    setClientError(null);
    setValues((prev) => ({ ...prev, [k]: v }));
  };

  function onEnter(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key !== "Enter") return;
    e.preventDefault();
    const form = e.currentTarget.form;
    if (!form) return;
    const inputs = Array.from(form.querySelectorAll<HTMLInputElement>("input[data-nav]:not([disabled])"))
      .filter((el) => el.offsetParent !== null);
    const idx = inputs.indexOf(e.currentTarget);
    const next = inputs[idx + 1];
    if (next) {
      next.focus();
      next.select();
    } else {
      e.currentTarget.blur();
    }
  }

  const query = q.trim().toLowerCase();

  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (errorCount > 0) {
          e.preventDefault();
          setClientError(`Còn ${errorCount} ô chưa hợp lệ (tô đỏ) — sửa trước khi lưu.`);
        }
      }}
      className="space-y-4"
    >
      <input type="hidden" name="buildingId" value={buildingId} />
      <input type="hidden" name="period" value={period} />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm phòng / khách..." className="pl-9" aria-label="Tìm phòng" />
        </div>
        <Checkbox label="Chỉ phòng chưa ghi" checked={onlyPending} onChange={(e) => setOnlyPending(e.target.checked)} />
      </div>

      <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
        {rooms.map((r) => {
          const roomEvals = r.lines.map((l) => evals.get(`${r.roomId}:${l.serviceId}`)!);
          const roomDone = roomEvals.every((e) => e.filled);
          const visible =
            (!onlyPending || !r.done) &&
            (!query || r.roomCode.toLowerCase().includes(query) || (r.tenantName ?? "").toLowerCase().includes(query));
          return (
            <div
              key={r.roomId}
              className={cn(
                "rounded-xl border bg-white p-3 shadow-sm",
                roomEvals.some((e) => e.error || e.prevError) ? "border-red-300" : roomEvals.some((e) => e.warn) ? "border-amber-300" : "border-slate-200",
                !visible && "hidden",
              )}
            >
              <div className="mb-2 flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-semibold text-slate-900">Phòng {r.roomCode}</p>
                  <p className="truncate text-xs text-slate-500">{r.tenantName ?? "—"} · Tầng {r.floor}</p>
                </div>
                {r.locked ? (
                  <Badge tone="gray"><Lock className="size-3" /> Đã lập HĐ</Badge>
                ) : roomDone ? (
                  <Badge tone="green"><CheckCircle2 className="size-3" /> Đã ghi</Badge>
                ) : (
                  <Badge tone="orange">Chưa ghi</Badge>
                )}
              </div>

              <div className="space-y-3">
                {r.lines.map((l) => {
                  const ev = evals.get(`${r.roomId}:${l.serviceId}`)!;
                  const curErr = ev.error ?? serverErrors[ev.curKey] ?? null;
                  const prevErr = ev.prevError ?? serverErrors[ev.prevKey] ?? null;
                  return (
                    <div key={l.serviceId} className="rounded-lg bg-slate-50 p-2.5">
                      <p className="mb-1.5 text-xs font-medium uppercase tracking-wide text-slate-500">{l.serviceName} ({l.unit})</p>
                      <div className="grid grid-cols-[1fr_1fr_auto] items-end gap-2">
                        <label className="block min-w-0">
                          <span className="text-xs text-slate-500">Chỉ số cũ</span>
                          {l.previousLocked ? (
                            <span className="flex h-11 items-center text-base font-medium tabular-nums text-slate-700">{formatNumber(l.previous)}</span>
                          ) : (
                            <Input
                              name={ev.prevKey}
                              value={values[ev.prevKey] ?? ""}
                              onChange={(e) => set(ev.prevKey, e.target.value)}
                              onKeyDown={onEnter}
                              data-nav=""
                              inputMode="decimal"
                              enterKeyHint="next"
                              autoComplete="off"
                              disabled={r.locked}
                              placeholder="Lúc nhận"
                              aria-invalid={!!prevErr}
                              className={cn("h-11 text-base tabular-nums", prevErr && "border-red-400 ring-2 ring-red-100")}
                            />
                          )}
                        </label>
                        <label className="block min-w-0">
                          <span className="text-xs text-slate-500">Chỉ số mới</span>
                          <Input
                            name={ev.curKey}
                            value={values[ev.curKey] ?? ""}
                            onChange={(e) => set(ev.curKey, e.target.value)}
                            onKeyDown={onEnter}
                            onFocus={(e) => e.currentTarget.select()}
                            data-nav=""
                            inputMode="decimal"
                            enterKeyHint="next"
                            autoComplete="off"
                            disabled={r.locked}
                            placeholder={l.previous !== null ? `≥ ${formatNumber(l.previous)}` : ""}
                            aria-invalid={!!curErr}
                            className={cn(
                              "h-11 text-base font-semibold tabular-nums",
                              curErr ? "border-red-400 ring-2 ring-red-100" : ev.warn ? "border-amber-400 ring-2 ring-amber-100" : ev.changed && "border-brand-400",
                            )}
                          />
                        </label>
                        <div className="min-w-16 text-right">
                          <span className="text-xs text-slate-500">Tiêu thụ</span>
                          <p className={cn("flex h-11 items-center justify-end text-base font-semibold tabular-nums", ev.warn ? "text-amber-700" : "text-slate-900")}>
                            {ev.usage !== null ? formatNumber(ev.usage) : "—"}
                          </p>
                        </div>
                      </div>
                      {prevErr && <p className="mt-1 text-xs text-red-600">{prevErr}</p>}
                      {curErr && <p className="mt-1 text-xs text-red-600">{curErr}</p>}
                      {ev.warn && !curErr && (
                        <p className="mt-1 flex items-start gap-1 text-xs text-amber-700"><AlertTriangle className="mt-0.5 size-3 shrink-0" /> {ev.warn}</p>
                      )}
                      {l.recordedByName && (
                        <p className="mt-1 text-[11px] text-slate-400">Ghi bởi {l.recordedByName} · {formatDate(l.readingDate)}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="sticky bottom-[calc(4.5rem+env(safe-area-inset-bottom))] z-20 lg:bottom-4">
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-slate-600">
              Đã ghi <b className="text-slate-900">{doneRooms}/{rooms.length}</b> phòng
              {" · "}<b className="text-slate-900">{changedCount}</b> thay đổi
              {errorCount > 0 && <> · <b className="text-red-600">{errorCount} lỗi</b></>}
              {warnCount > 0 && <> · <b className="text-amber-700">{warnCount} cảnh báo</b></>}
            </p>
            <SubmitButton pendingText="Đang lưu..." {...(changedCount === 0 ? { disabled: true } : {})} className="min-w-36">
              Lưu tất cả{changedCount > 0 ? ` (${changedCount})` : ""}
            </SubmitButton>
          </div>
          {clientError && <p role="alert" className="text-sm text-red-700">{clientError}</p>}
          <FormMessage state={state} />
        </div>
      </div>
    </form>
  );
}
