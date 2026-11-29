import Link from "next/link";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { formatDateTime } from "@/core/format";
import { AUDIT_ACTION_LABELS, ENTITY_TYPE_LABELS, auditEntityHref, compactJson } from "../logic";

export type AuditRow = {
  id: string;
  createdAt: Date;
  action: string;
  entityType: string;
  entityId: string | null;
  buildingId: string | null;
  data: Record<string, unknown> | null;
  userName: string | null;
  userEmail: string | null;
  buildingCode: string | null;
  buildingName: string | null;
};

/** Dữ liệu JSON gọn, bấm để mở rộng. */
export function AuditData({ data }: { data: Record<string, unknown> | null }) {
  if (!data || Object.keys(data).length === 0) return <span className="text-slate-300">—</span>;
  return (
    <details className="group max-w-md">
      <summary className="cursor-pointer list-none truncate font-mono text-xs text-slate-600 group-open:text-brand-700">
        {compactJson(data, 70)}
      </summary>
      <pre className="mt-1 max-h-72 overflow-auto whitespace-pre-wrap break-all rounded-md bg-slate-50 p-2 font-mono text-[11px] text-slate-700">
        {JSON.stringify(data, null, 2)}
      </pre>
    </details>
  );
}

export function AuditActionLabel({ action }: { action: string }) {
  const label = AUDIT_ACTION_LABELS[action];
  return (
    <span className="block">
      {label && <span className="block font-medium text-slate-800">{label}</span>}
      <code className="text-[11px] text-slate-400">{action}</code>
    </span>
  );
}

export function AuditTable({ rows }: { rows: AuditRow[] }) {
  return (
    <Table>
      <THead>
        <tr>
          <TH>Thời gian</TH>
          <TH>Người làm</TH>
          <TH>Hành động</TH>
          <TH>Đối tượng</TH>
          <TH>Tòa</TH>
          <TH>Dữ liệu</TH>
        </tr>
      </THead>
      <TBody>
        {rows.map((r) => {
          const href = auditEntityHref(r.entityType, r.entityId);
          const entity = ENTITY_TYPE_LABELS[r.entityType] ?? r.entityType;
          return (
            <TR key={r.id} className="align-top">
              <TD className="whitespace-nowrap align-top text-xs tabular-nums">{formatDateTime(r.createdAt)}</TD>
              <TD className="align-top">
                {r.userName ? (
                  <>
                    <span className="block whitespace-nowrap font-medium text-slate-800">{r.userName}</span>
                    <span className="block text-xs text-slate-400">{r.userEmail}</span>
                  </>
                ) : (
                  <span className="text-xs text-slate-400">Hệ thống</span>
                )}
              </TD>
              <TD className="align-top"><AuditActionLabel action={r.action} /></TD>
              <TD className="align-top">
                <span className="block whitespace-nowrap">{entity}</span>
                {r.entityId && (
                  href ? (
                    <Link href={href} className="font-mono text-[11px] text-brand-700 hover:underline">{r.entityId.slice(0, 8)}…</Link>
                  ) : (
                    <span className="font-mono text-[11px] text-slate-400">{r.entityId.slice(0, 12)}</span>
                  )
                )}
              </TD>
              <TD className="align-top whitespace-nowrap">
                {r.buildingId ? (
                  <Link href={`/buildings/${r.buildingId}`} className="text-brand-700 hover:underline" title={r.buildingName ?? undefined}>
                    {r.buildingCode ?? "Tòa"}
                  </Link>
                ) : (
                  <span className="text-slate-300">—</span>
                )}
              </TD>
              <TD className="align-top"><AuditData data={r.data} /></TD>
            </TR>
          );
        })}
      </TBody>
    </Table>
  );
}
