/**
 * Bộ lọc kho phòng — form GET (giữ trạng thái trên URL, chạy được không cần JS).
 */
import Link from "next/link";
import { Search, SlidersHorizontal } from "lucide-react";
import { Input, Select } from "@/components/ui/Form";
import { buttonClass } from "@/components/ui/Button";
import { ROOM_TYPES } from "@/core/labels";
import { FEATURE_CHIPS, INVENTORY_CHIP_IDS, type InventoryParams } from "../logic";
import { ChipGroup } from "./bits";

const SORT_LABELS: Record<InventoryParams["sort"], string> = {
  price_asc: "Giá thấp → cao", price_desc: "Giá cao → thấp", newest: "Mới cập nhật", available: "Trống sớm nhất",
};

export function InventoryFilters({ p, districts, zones }: { p: InventoryParams; districts: string[]; zones: string[] }) {
  const advanced = p.d.length + p.z.length + p.t.length + (p.pmin ? 1 : 0) + (p.pmax ? 1 : 0) + (p.amin ? 1 : 0) + (p.by ? 1 : 0) + (p.hh ? 1 : 0);
  const chips = FEATURE_CHIPS.filter((c) => (INVENTORY_CHIP_IDS as readonly string[]).includes(c.id));
  return (
    <form method="get" action="/sales/inventory" className="mb-4 space-y-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm sm:p-4">
      {p.leadId && <input type="hidden" name="leadId" value={p.leadId} />}
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" />
          <Input name="q" defaultValue={p.q ?? ""} placeholder="Tìm mã phòng, tòa, đường, phường..." className="pl-9" />
        </div>
        <button className={buttonClass("primary")}>Lọc</button>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <ChipGroup name="source" type="radio" size="sm" selected={[p.source]}
          options={[{ value: "all", label: "Tất cả nguồn" }, { value: "internal", label: "Nội bộ" }, { value: "external", label: "Nguồn ngoài" }]} />
      </div>
      <div>
        <p className="mb-1.5 text-xs font-medium text-slate-500">Tiêu chí bắt buộc</p>
        <ChipGroup name="f" size="sm" selected={p.f} options={chips.map((c) => ({ value: c.id, label: c.label }))} />
      </div>

      <details open={advanced > 0} className="group">
        <summary className="inline-flex cursor-pointer list-none items-center gap-1.5 text-sm font-medium text-brand-700">
          <SlidersHorizontal className="size-4" /> Thêm bộ lọc{advanced > 0 ? ` (${advanced})` : ""}
        </summary>
        <div className="mt-3 space-y-3">
          {districts.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500">Quận</p>
              <ChipGroup name="d" size="sm" selected={p.d} options={districts.map((d) => ({ value: d, label: d }))} />
            </div>
          )}
          {zones.length > 0 && (
            <div>
              <p className="mb-1.5 text-xs font-medium text-slate-500">Khu vực</p>
              <ChipGroup name="z" size="sm" selected={p.z} options={zones.map((z) => ({ value: z, label: z }))} />
            </div>
          )}
          <div>
            <p className="mb-1.5 text-xs font-medium text-slate-500">Loại phòng</p>
            <ChipGroup name="t" size="sm" selected={p.t} options={Object.entries(ROOM_TYPES).map(([v, l]) => ({ value: v, label: l }))} />
          </div>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <label className="space-y-1 text-xs font-medium text-slate-500">Giá từ<Input name="pmin" defaultValue={p.pmin ?? ""} placeholder="3tr5" inputMode="text" /></label>
            <label className="space-y-1 text-xs font-medium text-slate-500">Giá đến<Input name="pmax" defaultValue={p.pmax ?? ""} placeholder="4tr5" inputMode="text" /></label>
            <label className="space-y-1 text-xs font-medium text-slate-500">Diện tích tối thiểu (m²)<Input name="amin" type="number" min={0} defaultValue={p.amin ?? ""} /></label>
            <label className="space-y-1 text-xs font-medium text-slate-500">Trống trước ngày<Input name="by" type="date" defaultValue={p.by ?? ""} /></label>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" name="hh" value="1" defaultChecked={p.hh} className="size-4 rounded border-slate-300" /> Ẩn phòng đang giữ
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-slate-700">
              Sắp xếp
              <Select name="sort" defaultValue={p.sort} className="h-9 w-auto">
                {Object.entries(SORT_LABELS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </Select>
            </label>
            <div className="ml-auto flex gap-2">
              <Link href={p.leadId ? `/sales/inventory?leadId=${p.leadId}` : "/sales/inventory"} className={buttonClass("ghost", "sm")}>Xóa lọc</Link>
              <button className={buttonClass("primary", "sm")}>Áp dụng</button>
            </div>
          </div>
        </div>
      </details>
    </form>
  );
}
