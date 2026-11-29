"use client";
import { useMemo, useState } from "react";
import { CheckCircle2, Info } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, FormGrid, Input, Select } from "@/components/ui/Form";
import { ButtonLink } from "@/components/ui/Button";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { cn } from "@/components/ui/cn";
import { ROOM_TYPES } from "@/core/labels";
import type { ActionResult } from "@/core/action";
import { bulkCreateRoomsAction, type BulkResult } from "../actions";
import { BULK_MAX_ROOMS, floorName, generateRoomCodes, groupRoomsByFloor, normalizeCode } from "../logic";
import { MoneyField } from "./MoneyField";
import { useActionForm, type FormValues } from "./use-action-form";

const toInt = (s: string | undefined) => (s && /^-?\d+$/.test(s.trim()) ? Number(s) : NaN);

export function BulkRoomsForm({
  buildingId, existingCodes, defaults, buildingHref,
}: {
  buildingId: string;
  existingCodes: string[];
  defaults: FormValues;
  buildingHref: string;
}) {
  const { state, values, version, formAction } = useActionForm<BulkResult>(bulkCreateRoomsAction, defaults);
  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="buildingId" value={buildingId} />
      {state?.ok && state.data && <BulkResultPanel result={state.data} buildingHref={buildingHref} />}
      <BulkFields key={version} values={values} state={state} existingCodes={existingCodes} buildingHref={buildingHref} />
    </form>
  );
}

function BulkResultPanel({ result, buildingHref }: { result: BulkResult; buildingHref: string }) {
  return (
    <Card className="border-emerald-200">
      <CardBody className="space-y-3">
        <div className="flex items-start gap-2 text-emerald-800">
          <CheckCircle2 className="mt-0.5 size-5 shrink-0" />
          <div>
            <p className="font-semibold">
              {result.created.length ? `Đã tạo ${result.created.length} phòng` : "Không có phòng mới nào được tạo"}
            </p>
            {result.created.length > 0 && (
              <p className="mt-1 text-sm text-emerald-700 break-words">{result.created.join(", ")}</p>
            )}
          </div>
        </div>
        {result.skipped.length > 0 && (
          <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
            <p className="font-medium">Bỏ qua {result.skipped.length} mã đã tồn tại:</p>
            <p className="mt-0.5 break-words">{result.skipped.join(", ")}</p>
          </div>
        )}
        <ButtonLink href={buildingHref} variant="success" size="sm">Xem sơ đồ phòng</ButtonLink>
      </CardBody>
    </Card>
  );
}

function BulkFields({
  values, state, existingCodes, buildingHref,
}: {
  values: FormValues;
  state: ActionResult<BulkResult>;
  existingCodes: string[];
  buildingHref: string;
}) {
  const [floorFrom, setFloorFrom] = useState(values.floorFrom ?? "1");
  const [floorTo, setFloorTo] = useState(values.floorTo ?? "5");
  const [perFloor, setPerFloor] = useState(values.perFloor ?? "5");
  const [startNumber, setStartNumber] = useState(values.startNumber ?? "1");
  const [prefix, setPrefix] = useState(values.prefix ?? "");
  const err = (name: string) => fieldError(state, name);
  const v = (name: string) => values[name] ?? "";

  const preview = useMemo(() => {
    const codes = generateRoomCodes({
      floorFrom: toInt(floorFrom), floorTo: toInt(floorTo), perFloor: toInt(perFloor),
      startNumber: toInt(startNumber || "1"), prefix,
    });
    const existing = new Set(existingCodes.map(normalizeCode));
    const items = codes.map((c) => ({ ...c, exists: existing.has(c.code) }));
    return { items, newCount: items.filter((i) => !i.exists).length, floors: groupRoomsByFloor(items).reverse() };
  }, [floorFrom, floorTo, perFloor, startNumber, prefix, existingCodes]);

  const firstExample = preview.items[0]?.code;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="1. Tầng & số phòng" description="Mã phòng = tầng + số thứ tự 2 chữ số (tầng 1 → 101, 102…; tầng trệt → G01…)." />
        <CardBody>
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-5">
            <Field label="Từ tầng" htmlFor="floorFrom" required error={err("floorFrom")}>
              <Input id="floorFrom" name="floorFrom" type="number" inputMode="numeric" min={0} max={99} value={floorFrom} onChange={(e) => setFloorFrom(e.target.value)} required />
            </Field>
            <Field label="Đến tầng" htmlFor="floorTo" required error={err("floorTo")}>
              <Input id="floorTo" name="floorTo" type="number" inputMode="numeric" min={0} max={99} value={floorTo} onChange={(e) => setFloorTo(e.target.value)} required />
            </Field>
            <Field label="Phòng mỗi tầng" htmlFor="perFloor" required error={err("perFloor")}>
              <Input id="perFloor" name="perFloor" type="number" inputMode="numeric" min={1} max={99} value={perFloor} onChange={(e) => setPerFloor(e.target.value)} required />
            </Field>
            <Field label="Bắt đầu từ số" htmlFor="startNumber" error={err("startNumber")}>
              <Input id="startNumber" name="startNumber" type="number" inputMode="numeric" min={1} max={99} value={startNumber} onChange={(e) => setStartNumber(e.target.value)} />
            </Field>
            <Field label="Tiền tố (khối)" htmlFor="prefix" error={err("prefix")} className="col-span-2 sm:col-span-1">
              <Input id="prefix" name="prefix" maxLength={5} value={prefix} onChange={(e) => setPrefix(e.target.value.toUpperCase())} placeholder="vd A" className="uppercase" autoComplete="off" />
            </Field>
          </div>
        </CardBody>
      </Card>

      <Card>
        <CardHeader title="2. Thông số mặc định cho các phòng" description="Có thể sửa riêng từng phòng sau khi tạo." />
        <CardBody>
          <FormGrid>
            <Field label="Loại phòng" htmlFor="roomType" required error={err("roomType")}>
              <Select id="roomType" name="roomType" defaultValue={v("roomType") || "studio"}>
                {Object.entries(ROOM_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </Select>
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Diện tích (m²)" htmlFor="areaM2" error={err("areaM2")}>
                <Input id="areaM2" name="areaM2" inputMode="decimal" defaultValue={v("areaM2")} placeholder="25" />
              </Field>
              <Field label="Số người tối đa" htmlFor="maxOccupants" required error={err("maxOccupants")}>
                <Input id="maxOccupants" name="maxOccupants" type="number" inputMode="numeric" min={1} max={50} defaultValue={v("maxOccupants") || "2"} required />
              </Field>
            </div>
            <MoneyField label="Giá niêm yết / tháng" name="listPrice" required defaultValue={v("listPrice")} error={err("listPrice")} />
            <MoneyField label="Giá sàn (nội bộ)" name="floorPrice" defaultValue={v("floorPrice")} error={err("floorPrice")} hint="Không bắt buộc." />
            <MoneyField
              label="Tiền cọc mặc định" name="depositAmount" defaultValue={v("depositAmount")} error={err("depositAmount")}
              hint="Bỏ trống = bằng giá niêm yết (cọc 1 tháng)." placeholder="Bỏ trống = 1 tháng"
            />
          </FormGrid>
        </CardBody>
      </Card>

      <Card>
        <CardHeader
          title="3. Xem trước danh sách mã"
          description={
            preview.items.length
              ? <>Sẽ tạo <b className="text-slate-900">{preview.newCount}</b> phòng{preview.items.length - preview.newCount > 0 && <> · bỏ qua <b className="text-amber-700">{preview.items.length - preview.newCount}</b> mã đã có</>}{firstExample && <> · vd {firstExample}</>}</>
              : undefined
          }
        />
        <CardBody>
          {preview.items.length === 0 ? (
            <p className="flex items-start gap-2 text-sm text-slate-500">
              <Info className="mt-0.5 size-4 shrink-0" />
              Chưa sinh được mã: kiểm tra “Từ tầng” ≤ “Đến tầng” (0–99), số phòng mỗi tầng ≥ 1, số cuối ≤ 99 và tổng tối đa {BULK_MAX_ROOMS} phòng.
            </p>
          ) : (
            <div className="max-h-80 space-y-3 overflow-y-auto pr-1">
              {preview.floors.map((f) => (
                <div key={f.floor}>
                  <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">{floorName(f.floor)}</p>
                  <div className="flex flex-wrap gap-1.5">
                    {f.rooms.map((r) => (
                      <span
                        key={r.code}
                        title={r.exists ? "Đã có — sẽ bỏ qua" : "Sẽ tạo mới"}
                        className={cn(
                          "rounded-md border px-2 py-0.5 text-xs font-medium tabular-nums",
                          r.exists ? "border-slate-200 bg-slate-100 text-slate-400 line-through" : "border-emerald-200 bg-emerald-50 text-emerald-800",
                        )}
                      >
                        {r.code}
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardBody>
      </Card>

      {!(state?.ok) && <FormMessage state={state} />}
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <ButtonLink href={buildingHref} variant="secondary">Quay lại tòa</ButtonLink>
        {/* Chỉ truyền `disabled` khi cần: SubmitButton spread props sau cùng nên disabled={false} sẽ ghi đè trạng thái pending */}
        <SubmitButton {...(preview.newCount === 0 ? { disabled: true } : {})} pendingText="Đang tạo phòng...">
          {preview.newCount ? `Tạo ${preview.newCount} phòng` : "Không có mã mới"}
        </SubmitButton>
      </div>
    </div>
  );
}
