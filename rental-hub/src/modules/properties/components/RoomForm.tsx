"use client";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Form";
import { ButtonLink } from "@/components/ui/Button";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { ROOM_FEATURES, ROOM_TYPES } from "@/core/labels";
import { createRoomAction, updateRoomAction } from "../actions";
import { FEATURE_KEYS, featureField } from "../logic";
import { MoneyField } from "./MoneyField";
import { useActionForm, type FormValues } from "./use-action-form";

export function RoomForm({
  mode, buildingId, roomId, defaults, cancelHref,
}: {
  mode: "create" | "edit";
  buildingId?: string;
  roomId?: string;
  defaults: FormValues;
  cancelHref: string;
}) {
  const { state, values, version, formAction } = useActionForm(
    mode === "create" ? createRoomAction : updateRoomAction,
    defaults,
  );
  const err = (name: string) => fieldError(state, name);
  const v = (name: string) => values[name] ?? "";

  return (
    <form action={formAction} className="space-y-4">
      {mode === "create" && buildingId && <input type="hidden" name="buildingId" value={buildingId} />}
      {mode === "edit" && roomId && <input type="hidden" name="id" value={roomId} />}
      <div key={version} className="space-y-4">
        <Card>
          <CardHeader title="Thông tin phòng" />
          <CardBody>
            <div className="grid grid-cols-2 gap-4">
              <Field label="Mã phòng" htmlFor="code" required error={err("code")} hint="vd 101, 302, G03">
                <Input id="code" name="code" defaultValue={v("code")} required maxLength={20} autoComplete="off" autoCapitalize="characters" className="uppercase" />
              </Field>
              <Field label="Tầng" htmlFor="floor" required error={err("floor")} hint="0 = tầng trệt">
                <Input id="floor" name="floor" type="number" inputMode="numeric" min={-5} max={200} defaultValue={v("floor") || "1"} required />
              </Field>
              <Field label="Loại phòng" htmlFor="roomType" required error={err("roomType")}>
                <Select id="roomType" name="roomType" defaultValue={v("roomType") || "studio"}>
                  {Object.entries(ROOM_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </Select>
              </Field>
              <Field label="Diện tích (m²)" htmlFor="areaM2" error={err("areaM2")}>
                <Input id="areaM2" name="areaM2" inputMode="decimal" defaultValue={v("areaM2")} placeholder="25" />
              </Field>
              <Field label="Số người tối đa" htmlFor="maxOccupants" required error={err("maxOccupants")}>
                <Input id="maxOccupants" name="maxOccupants" type="number" inputMode="numeric" min={1} max={50} defaultValue={v("maxOccupants") || "2"} required />
              </Field>
            </div>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Giá & cọc" description="Nhập nhanh kiểu 4tr2 hoặc 4.200.000." />
          <CardBody>
            <FormGrid>
              <MoneyField label="Giá niêm yết / tháng" name="listPrice" required defaultValue={v("listPrice")} error={err("listPrice")} />
              <MoneyField
                label="Giá sàn (nội bộ)" name="floorPrice" defaultValue={v("floorPrice")} error={err("floorPrice")}
                hint="Giá thấp nhất được chốt — chỉ quản lý thấy."
              />
              <MoneyField
                label="Tiền cọc mặc định" name="depositAmount" defaultValue={v("depositAmount")} error={err("depositAmount")}
                hint="Bỏ trống = bằng giá niêm yết (cọc 1 tháng)." placeholder="Bỏ trống = 1 tháng"
              />
            </FormGrid>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Đặc điểm" description="Dùng để lọc & giới thiệu phòng cho khách." />
          <CardBody>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
              {FEATURE_KEYS.map((k) => {
                const f = ROOM_FEATURES[k];
                const name = featureField(k);
                return (
                  <Field key={k} label={f.label} htmlFor={name}>
                    <Select id={name} name={name} defaultValue={v(name)}>
                      <option value="">— Không rõ —</option>
                      {Object.entries(f.options as Record<string, string>).map(([ov, ol]) => (
                        <option key={ov} value={ov}>{ol}</option>
                      ))}
                    </Select>
                  </Field>
                );
              })}
            </div>
            {err("features") && <p className="mt-2 text-xs text-red-600">{err("features")}</p>}
          </CardBody>
        </Card>

        <Card>
          <CardBody>
            <Field label="Ghi chú" htmlFor="note" error={err("note")}>
              <Textarea id="note" name="note" defaultValue={v("note")} rows={3} placeholder="Hướng phòng, tình trạng nội thất, lưu ý khi dẫn khách..." />
            </Field>
            <Field label="Link thư mục ảnh Google Drive" htmlFor="photoFolderUrl" error={err("photoFolderUrl")} hint="Thư mục chia sẻ “Bất kỳ ai có đường liên kết”. Dùng cho nút “Đồng bộ lại từ Drive” ở mục ảnh phòng.">
              <input type="hidden" name="hasPhotoFolderUrl" value="1" />
              <Input id="photoFolderUrl" name="photoFolderUrl" type="url" inputMode="url" defaultValue={v("photoFolderUrl")} placeholder="https://drive.google.com/drive/folders/..." />
            </Field>
          </CardBody>
        </Card>
      </div>

      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <ButtonLink href={cancelHref} variant="secondary">Hủy</ButtonLink>
        <SubmitButton>{mode === "create" ? "Thêm phòng" : "Lưu thay đổi"}</SubmitButton>
      </div>
    </form>
  );
}
