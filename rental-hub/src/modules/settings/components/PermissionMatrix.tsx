import { Check } from "lucide-react";
import { Badge } from "@/components/ui/Badge";
import { ROLES } from "@/db/schema/core";
import { ROLE_LABELS, roleCan } from "@/core/permissions";
import { ROLE_TONE } from "@/core/labels";
import { PERMISSION_GROUPS, PERMISSION_LABELS, ROLE_DESCRIPTIONS } from "../logic";

/** Bảng chỉ đọc vai trò × quyền, nguồn: ROLE_PERMISSIONS (core/permissions.ts). */
export function PermissionMatrix() {
  return (
    <div className="space-y-4">
      <div className="-mx-px overflow-x-auto">
        <table className="w-full min-w-[720px] text-left text-sm">
          <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
            <tr>
              <th className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5 font-medium">Quyền</th>
              {ROLES.map((r) => (
                <th key={r} className="px-2 py-2.5 text-center font-medium">
                  <Badge tone={ROLE_TONE[r]}>{ROLE_LABELS[r]}</Badge>
                </th>
              ))}
            </tr>
          </thead>
          {PERMISSION_GROUPS.map((g) => (
            <tbody key={g.label} className="divide-y divide-slate-100">
              <tr className="bg-slate-50/70">
                <td colSpan={ROLES.length + 1} className="px-3 py-1.5 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  {g.label}
                </td>
              </tr>
              {g.permissions.map((p) => (
                <tr key={p} className="hover:bg-slate-50/60">
                  <td className="sticky left-0 z-10 bg-white px-3 py-2">
                    <div className="text-slate-800">{PERMISSION_LABELS[p]}</div>
                    <code className="text-[11px] text-slate-400">{p}</code>
                  </td>
                  {ROLES.map((r) => (
                    <td key={r} className="px-2 py-2 text-center">
                      {roleCan(r, p) ? (
                        <Check className="mx-auto size-4 text-emerald-600" aria-label="Có quyền" />
                      ) : (
                        <span className="text-slate-300" aria-label="Không">—</span>
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          ))}
        </table>
      </div>
      <dl className="grid grid-cols-1 gap-3 px-4 pb-4 sm:grid-cols-2 sm:px-5 lg:grid-cols-3">
        {ROLES.map((r) => (
          <div key={r} className="rounded-lg border border-slate-200 p-3">
            <dt><Badge tone={ROLE_TONE[r]}>{ROLE_LABELS[r]}</Badge></dt>
            <dd className="mt-1.5 text-xs text-slate-600">{ROLE_DESCRIPTIONS[r]}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
