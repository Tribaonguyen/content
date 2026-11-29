"use client";
import { Card, CardBody, CardHeader } from "@/components/ui/Card";
import { Checkbox, Field, FormGrid, Input, Select, Textarea } from "@/components/ui/Form";
import { ButtonLink } from "@/components/ui/Button";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import { BANKS, PROPERTY_TYPES } from "@/core/labels";
import { createBuildingAction, updateBuildingAction } from "../actions";
import { useActionForm, type FormValues } from "./use-action-form";

export function BuildingForm({
  mode, buildingId, defaults, investors, canChooseInvestor, investorName, cancelHref,
}: {
  mode: "create" | "edit";
  buildingId?: string;
  defaults: FormValues;
  investors: { id: string; code: string; name: string }[];
  canChooseInvestor: boolean;
  investorName?: string;
  cancelHref: string;
}) {
  const { state, values, version, formAction } = useActionForm(
    mode === "create" ? createBuildingAction : updateBuildingAction,
    defaults,
  );
  const err = (name: string) => fieldError(state, name);
  const v = (name: string) => values[name] ?? "";

  return (
    <form action={formAction} className="space-y-4">
      {buildingId && <input type="hidden" name="id" value={buildingId} />}
      <div key={version} className="space-y-4">
        <Card>
          <CardHeader title="Thông tin chung" />
          <CardBody>
            <FormGrid>
              {canChooseInvestor ? (
                <Field label="Chủ đầu tư" htmlFor="investorId" required error={err("investorId")} className="sm:col-span-2">
                  <Select id="investorId" name="investorId" defaultValue={v("investorId")} required>
                    <option value="">— Chọn chủ đầu tư —</option>
                    {investors.map((i) => (
                      <option key={i.id} value={i.id}>{i.name} ({i.code})</option>
                    ))}
                  </Select>
                </Field>
              ) : (
                <Field label="Chủ đầu tư" hint="Chỉ quản trị hệ thống được đổi chủ đầu tư." className="sm:col-span-2">
                  {mode === "create" && v("investorId") && <input type="hidden" name="investorId" value={v("investorId")} />}
                  <Input value={investorName ?? "—"} disabled readOnly aria-label="Chủ đầu tư" />
                </Field>
              )}
              <Field label="Mã tòa" htmlFor="code" required error={err("code")} hint="Viết hoa, không dấu — vd GV02. Dùng trong mã hợp đồng & hóa đơn.">
                <Input
                  id="code" name="code" defaultValue={v("code")} required maxLength={20} autoCapitalize="characters"
                  autoComplete="off" placeholder="GV02" className="uppercase"
                />
              </Field>
              <Field label="Tên tòa" htmlFor="name" required error={err("name")}>
                <Input id="name" name="name" defaultValue={v("name")} required maxLength={200} placeholder="An Phát Gò Vấp 2" />
              </Field>
              <Field label="Loại hình" htmlFor="propertyType" required error={err("propertyType")}>
                <Select id="propertyType" name="propertyType" defaultValue={v("propertyType") || "chdv"}>
                  {Object.entries(PROPERTY_TYPES).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                </Select>
              </Field>
              <Field label="Số tầng" htmlFor="floors" required error={err("floors")}>
                <Input id="floors" name="floors" type="number" inputMode="numeric" min={1} max={200} defaultValue={v("floors") || "1"} required />
              </Field>
            </FormGrid>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Địa chỉ" description="Ghi cả tên phường mới và phường/quận cũ — khách vẫn hay tìm theo tên cũ." />
          <CardBody>
            <FormGrid>
              <Field label="Địa chỉ" htmlFor="address" required error={err("address")} className="sm:col-span-2">
                <Input id="address" name="address" defaultValue={v("address")} required maxLength={300} placeholder="12 Đường số 7, Phường Gò Vấp, TP. Hồ Chí Minh" />
              </Field>
              <Field label="Phường/xã (mới)" htmlFor="wardNew" error={err("wardNew")}>
                <Input id="wardNew" name="wardNew" defaultValue={v("wardNew")} placeholder="Phường Gò Vấp" />
              </Field>
              <Field label="Thành phố/tỉnh" htmlFor="city" error={err("city")}>
                <Input id="city" name="city" defaultValue={v("city") || "TP. Hồ Chí Minh"} />
              </Field>
              <Field label="Phường cũ" htmlFor="wardOld" error={err("wardOld")}>
                <Input id="wardOld" name="wardOld" defaultValue={v("wardOld")} placeholder="Phường 7" />
              </Field>
              <Field label="Quận/huyện cũ" htmlFor="districtOld" error={err("districtOld")}>
                <Input id="districtOld" name="districtOld" defaultValue={v("districtOld")} placeholder="Gò Vấp" />
              </Field>
              <Field label="Khu vực thị trường" htmlFor="marketZone" error={err("marketZone")} hint="Do team tự đặt, vd: Gò Vấp – quanh ĐH Công nghiệp" className="sm:col-span-2">
                <Input id="marketZone" name="marketZone" defaultValue={v("marketZone")} />
              </Field>
            </FormGrid>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Hóa đơn & thanh toán" />
          <CardBody>
            <FormGrid>
              <Field label="Ngày chốt chỉ số / lập hóa đơn" htmlFor="billingDay" required error={err("billingDay")} hint="Từ 1 đến 28">
                <Input id="billingDay" name="billingDay" type="number" inputMode="numeric" min={1} max={28} defaultValue={v("billingDay") || "1"} required />
              </Field>
              <Field label="Hạn thanh toán (ngày trong tháng)" htmlFor="dueDay" required error={err("dueDay")} hint="Từ 1 đến 28">
                <Input id="dueDay" name="dueDay" type="number" inputMode="numeric" min={1} max={28} defaultValue={v("dueDay") || "5"} required />
              </Field>
              <div className="sm:col-span-2">
                <Checkbox
                  name="prorateRent"
                  defaultChecked={v("prorateRent") === "on"}
                  label="Tính tiền phòng lẻ theo ngày khi khách vào/ra giữa tháng"
                />
              </div>
              <Field label="Ngân hàng nhận tiền" htmlFor="bankBin" error={err("bankBin")}>
                <Select id="bankBin" name="bankBin" defaultValue={v("bankBin")}>
                  <option value="">— Chưa chọn —</option>
                  {BANKS.map((b) => <option key={b.bin} value={b.bin}>{b.name} ({b.code})</option>)}
                </Select>
              </Field>
              <Field label="Số tài khoản" htmlFor="bankAccountNo" error={err("bankAccountNo")}>
                <Input id="bankAccountNo" name="bankAccountNo" inputMode="numeric" defaultValue={v("bankAccountNo")} autoComplete="off" />
              </Field>
              <Field label="Tên chủ tài khoản" htmlFor="bankAccountName" error={err("bankAccountName")} hint="Tự chuyển thành chữ in hoa không dấu (chuẩn VietQR)." className="sm:col-span-2">
                <Input id="bankAccountName" name="bankAccountName" defaultValue={v("bankAccountName")} className="uppercase" placeholder="CONG TY TNHH AN PHAT" />
              </Field>
            </FormGrid>
          </CardBody>
        </Card>

        <Card>
          <CardHeader title="Quản lý tòa & ghi chú" />
          <CardBody>
            <FormGrid>
              <Field label="Người quản lý" htmlFor="managerName" error={err("managerName")}>
                <Input id="managerName" name="managerName" defaultValue={v("managerName")} />
              </Field>
              <Field label="SĐT quản lý" htmlFor="managerPhone" error={err("managerPhone")}>
                <Input id="managerPhone" name="managerPhone" type="tel" inputMode="tel" defaultValue={v("managerPhone")} />
              </Field>
              <Field label="Ghi chú" htmlFor="note" error={err("note")} className="sm:col-span-2">
                <Textarea id="note" name="note" defaultValue={v("note")} rows={3} />
              </Field>
              <Field label="Link thư mục ảnh Google Drive" htmlFor="photoFolderUrl" error={err("photoFolderUrl")} hint="Thư mục chia sẻ “Bất kỳ ai có đường liên kết”. Dùng cho nút “Đồng bộ lại từ Drive” ở mục ảnh tòa." className="sm:col-span-2">
                <input type="hidden" name="hasPhotoFolderUrl" value="1" />
                <Input id="photoFolderUrl" name="photoFolderUrl" type="url" inputMode="url" defaultValue={v("photoFolderUrl")} placeholder="https://drive.google.com/drive/folders/..." />
              </Field>
            </FormGrid>
          </CardBody>
        </Card>
      </div>

      <FormMessage state={state} />
      <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
        <ButtonLink href={cancelHref} variant="secondary">Hủy</ButtonLink>
        <SubmitButton>{mode === "create" ? "Tạo tòa nhà" : "Lưu thay đổi"}</SubmitButton>
      </div>
    </form>
  );
}
