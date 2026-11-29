"use client";
/** Form sửa chính sách sale của tòa: mỗi dòng 1 mục, phí "Tên | Giá", hoa hồng "Kỳ hạn | %". */
import { Field, Input, Textarea } from "@/components/ui/Form";
import { FormMessage, fieldError } from "@/components/ui/FormMessage";
import type { PolicyForm as PolicyValues } from "../board-logic";
import { updateSalesPolicyAction } from "../actions";
import { PendingButton, useActionForm } from "./form-kit";

const ROWS: { name: keyof PolicyValues; label: string; hint: string; placeholder: string; rows?: number; single?: boolean }[] = [
  { name: "fees", label: "Phí dịch vụ", hint: "Mỗi dòng: Tên | Giá", placeholder: "Điện | 4.000đ/kWh\nNước | 100.000đ/người\nXe máy | 100.000đ/chiếc\nWifi, rác, vệ sinh chung | 200.000đ/phòng", rows: 5 },
  { name: "amenities", label: "Tiện ích tòa nhà", hint: "Mỗi dòng 1 tiện ích", placeholder: "Máy giặt chung\nCamera an ninh\nKhóa vân tay", rows: 3 },
  { name: "furniture", label: "Nội thất có sẵn", hint: "Mỗi dòng 1 món", placeholder: "Máy lạnh\nKệ bếp\nTủ quần áo\nThêm tủ lạnh +200k/tháng", rows: 3 },
  { name: "deposit", label: "Đặt cọc", hint: "1–2 câu ngắn", placeholder: "Cọc giữ phòng tối thiểu 2.000.000đ, bổ sung sau 3 ngày; cọc ký quỹ 1 tháng tiền phòng", rows: 2 },
  { name: "occupancy", label: "Số người & xe", hint: "", placeholder: "Tối đa 3 người/phòng · 2 xe/phòng", single: true },
  { name: "rules", label: "Quy định", hint: "Mỗi dòng 1 quy định", placeholder: "Không nuôi thú cưng\nKhông nấu bếp gas", rows: 3 },
  { name: "commission", label: "Hoa hồng theo kỳ hạn HĐ (nội bộ)", hint: "Mỗi dòng: Kỳ hạn | % (của 1 tháng tiền phòng)", placeholder: "6 tháng | 50\n12 tháng | 80", rows: 2 },
  { name: "note", label: "Ghi chú cho sale (nội bộ)", hint: "Không hiện cho khách", placeholder: "Khách hủy cọc: trừ ngày giữ phòng, còn lại chia 50/50 chủ nhà & sale", rows: 2 },
];

export function PolicyForm({ buildingId, defaults }: { buildingId: string; defaults: PolicyValues }) {
  const { state, pending, onSubmit } = useActionForm(updateSalesPolicyAction.bind(null, buildingId));
  return (
    <form onSubmit={onSubmit} className="space-y-4">
      {ROWS.map((r) => (
        <Field key={r.name} label={r.label} htmlFor={`pol-${r.name}`} hint={r.hint || undefined} error={fieldError(state, r.name)}>
          {r.single
            ? <Input id={`pol-${r.name}`} name={r.name} defaultValue={defaults[r.name]} placeholder={r.placeholder} maxLength={200} />
            : <Textarea id={`pol-${r.name}`} name={r.name} defaultValue={defaults[r.name]} placeholder={r.placeholder} rows={r.rows ?? 3} />}
        </Field>
      ))}
      <FormMessage state={state} />
      <PendingButton pending={pending} size="lg" className="w-full">Lưu chính sách</PendingButton>
    </form>
  );
}
