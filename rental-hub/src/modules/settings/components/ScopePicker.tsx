"use client";
import { useMemo, useState } from "react";
import { Search, ShieldCheck } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { Role } from "@/db/schema/core";

export type ScopeOption = {
  id: string;
  code: string;
  name: string;
  /** false = người thao tác không được cấp trọn CĐT này (chỉ chọn tòa lẻ) */
  selectable: boolean;
  buildings: { id: string; code: string; name: string }[];
};
export type ScopeValue = { investorIds: string[]; buildingIds: string[] };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

/**
 * Chọn phạm vi dữ liệu: nhiều CĐT (thấy toàn bộ tòa, kể cả tòa thêm sau) và/hoặc tòa lẻ (nhóm theo CĐT).
 * Checkbox có name="investorIds" / "buildingIds" để gửi kèm form. Nhóm bị lọc chỉ ẩn bằng CSS để vẫn gửi giá trị.
 */
export function ScopePicker({
  options, role, value, onChange, error,
}: { options: ScopeOption[]; role: Role; value: ScopeValue; onChange: (v: ScopeValue) => void; error?: string }) {
  const [filter, setFilter] = useState("");
  const inv = useMemo(() => new Set(value.investorIds), [value.investorIds]);
  const bld = useMemo(() => new Set(value.buildingIds), [value.buildingIds]);

  if (role === "admin") {
    return (
      <div className="flex items-start gap-2 rounded-lg border border-violet-200 bg-violet-50 px-3 py-2 text-sm text-violet-800">
        <ShieldCheck className="mt-0.5 size-4 shrink-0" />
        Quản trị hệ thống thấy toàn bộ chủ đầu tư và tòa nhà — không cần chọn phạm vi.
      </div>
    );
  }

  const investorOnly = role === "investor";
  const toggle = (list: string[], id: string, on: boolean) => (on ? [...new Set([...list, id])] : list.filter((x) => x !== id));
  const effectiveBuildings = investorOnly
    ? 0
    : options.flatMap((o) => (inv.has(o.id) ? [] : o.buildings.filter((b) => bld.has(b.id)))).length;
  const q = norm(filter.trim());
  const totalBuildings = options.reduce((n, o) => n + o.buildings.length, 0);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-slate-600">
          Đã chọn: <b>{value.investorIds.length}</b> CĐT{!investorOnly && <> · <b>{effectiveBuildings}</b> tòa lẻ</>}
        </p>
        {totalBuildings > 6 && (
          <label className="relative block w-full sm:w-64">
            <Search className="pointer-events-none absolute left-2.5 top-2.5 size-4 text-slate-400" />
            <input
              type="search"
              value={filter}
              onChange={(e) => setFilter(e.target.value)}
              placeholder="Lọc CĐT / tòa..."
              aria-label="Lọc chủ đầu tư hoặc tòa nhà"
              className="h-9 w-full rounded-lg border border-slate-300 pl-8 pr-2 text-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </label>
        )}
      </div>
      {investorOnly && (
        <p className="rounded-lg bg-teal-50 px-3 py-2 text-xs text-teal-800">
          Vai trò Chủ đầu tư chỉ được gán theo CĐT (thấy toàn bộ tòa của CĐT đó), không chọn tòa lẻ.
        </p>
      )}
      {options.length === 0 && <p className="text-sm text-slate-500">Chưa có chủ đầu tư nào đang hoạt động.</p>}
      <div className={cn("divide-y divide-slate-100 rounded-lg border", error ? "border-red-300" : "border-slate-200")}>
        {options.map((o) => {
          const covered = inv.has(o.id);
          const groupMatch = !q || norm(`${o.code} ${o.name}`).includes(q);
          const visibleBuildings = o.buildings.filter((b) => groupMatch || norm(`${b.code} ${b.name}`).includes(q));
          const hidden = !groupMatch && visibleBuildings.length === 0;
          return (
            <div key={o.id} className={cn("p-3", hidden && "hidden")}>
              <label className={cn("flex items-start gap-2.5", o.selectable ? "cursor-pointer" : "opacity-60")}>
                <input
                  type="checkbox"
                  name="investorIds"
                  value={o.id}
                  checked={covered}
                  disabled={!o.selectable}
                  onChange={(e) => onChange({ ...value, investorIds: toggle(value.investorIds, o.id, e.target.checked) })}
                  className="mt-0.5 size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                />
                <span className="min-w-0">
                  <span className="font-medium text-slate-900">{o.name}</span>{" "}
                  <span className="text-xs text-slate-500">({o.code} · {o.buildings.length} tòa)</span>
                  <span className="block text-xs text-slate-500">Toàn bộ tòa của CĐT, kể cả tòa thêm sau này</span>
                </span>
              </label>
              {!investorOnly && o.buildings.length > 0 && (
                <div className="mt-2 grid grid-cols-1 gap-1.5 pl-6 sm:grid-cols-2">
                  {o.buildings.map((b) => {
                    const show = groupMatch || visibleBuildings.includes(b);
                    return (
                      <label
                        key={b.id}
                        className={cn(
                          "flex items-center gap-2 rounded-md px-2 py-1 text-sm",
                          covered ? "text-slate-400" : "cursor-pointer text-slate-700 hover:bg-slate-50",
                          !show && "hidden",
                        )}
                      >
                        <input
                          type="checkbox"
                          // Tòa đã nằm trong CĐT được chọn: hiển thị tick, không gửi (tránh trùng)
                          name={covered ? undefined : "buildingIds"}
                          value={b.id}
                          checked={covered || bld.has(b.id)}
                          disabled={covered}
                          onChange={(e) => onChange({ ...value, buildingIds: toggle(value.buildingIds, b.id, e.target.checked) })}
                          className="size-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                        />
                        <span className="truncate"><b className="font-medium">{b.code}</b> · {b.name}</span>
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {error && <p className="text-xs text-red-600">{error}</p>}
    </div>
  );
}
