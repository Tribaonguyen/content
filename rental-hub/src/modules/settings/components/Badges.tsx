import { Badge } from "@/components/ui/Badge";
import { ROLE_LABELS } from "@/core/permissions";
import { ROLE_TONE } from "@/core/labels";
import type { Role } from "@/db/schema/core";

/* Badge dùng chung trong module (không phụ thuộc server — dùng được ở cả client component). */

export function RoleBadge({ role }: { role: Role }) {
  return <Badge tone={ROLE_TONE[role]}>{ROLE_LABELS[role]}</Badge>;
}

export function ActiveBadge({ active }: { active: boolean }) {
  return active ? <Badge tone="green">Hoạt động</Badge> : <Badge tone="red">Đã khóa</Badge>;
}

/** Danh sách nhãn phạm vi dạng chip nhỏ. */
export function ScopeChips({ labels, max = 4 }: { labels: string[]; max?: number }) {
  if (labels.length === 0) return <span className="text-xs text-red-600">Chưa có phạm vi</span>;
  const shown = labels.slice(0, max);
  return (
    <span className="flex flex-wrap gap-1">
      {shown.map((l) => (
        <span key={l} className="rounded-md bg-slate-100 px-1.5 py-0.5 text-xs text-slate-700">{l}</span>
      ))}
      {labels.length > max && <span className="px-1 text-xs text-slate-500">+{labels.length - max}</span>}
    </span>
  );
}
