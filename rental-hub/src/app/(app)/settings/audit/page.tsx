import { requirePermission } from "@/core/auth/session";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Select } from "@/components/ui/Form";
import { EmptyState } from "@/components/ui/Page";
import { SettingsHeader } from "@/modules/settings/components/SettingsHeader";
import { AuditTable } from "@/modules/settings/components/AuditTable";
import { auditFilterOptions, listAuditLogs } from "@/modules/settings/queries";
import { AUDIT_ACTION_LABELS, ENTITY_TYPE_LABELS, firstParam, isUuid } from "@/modules/settings/logic";

export const metadata = { title: "Nhật ký kiểm toán" };

const LIMIT = 200;

export default async function AuditPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("user.manage");
  const sp = await props.searchParams;
  const opts = await auditFilterOptions(user);
  // Chỉ nhận giá trị có trong danh sách lọc (tránh tham số rác)
  const action = opts.actions.find((a) => a === firstParam(sp.action));
  const entityType = opts.entityTypes.find((e) => e === firstParam(sp.entityType));
  const actorParam = firstParam(sp.userId);
  const userId = isUuid(actorParam) ? actorParam : undefined;
  const rows = await listAuditLogs(user, { action, entityType, userId }, LIMIT);
  const filtered = !!(action || entityType || userId);

  return (
    <>
      <SettingsHeader user={user} active="audit" />
      <Card>
        <CardHeader
          title="Nhật ký kiểm toán"
          description={`${rows.length >= LIMIT ? `${LIMIT} bản ghi mới nhất` : `${rows.length} bản ghi`} — mọi thay đổi về tiền, hợp đồng, tài khoản & phân quyền. Không thể sửa/xóa.`}
        />
        <form method="get" className="grid grid-cols-1 gap-2 border-b border-slate-100 px-4 py-3 sm:grid-cols-[1fr_1fr_1fr_auto] sm:px-5">
          <Select name="action" defaultValue={action ?? ""} aria-label="Lọc hành động">
            <option value="">Mọi hành động</option>
            {opts.actions.map((a) => <option key={a} value={a}>{AUDIT_ACTION_LABELS[a] ? `${AUDIT_ACTION_LABELS[a]} (${a})` : a}</option>)}
          </Select>
          <Select name="entityType" defaultValue={entityType ?? ""} aria-label="Lọc loại đối tượng">
            <option value="">Mọi loại đối tượng</option>
            {opts.entityTypes.map((e) => <option key={e} value={e}>{ENTITY_TYPE_LABELS[e] ?? e}</option>)}
          </Select>
          <Select name="userId" defaultValue={userId ?? ""} aria-label="Lọc người thực hiện">
            <option value="">Mọi người thực hiện</option>
            {opts.actors.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
          </Select>
          <div className="flex gap-2">
            <Button type="submit" variant="secondary">Lọc</Button>
            {filtered && <ButtonLink href="/settings/audit" variant="ghost">Xóa lọc</ButtonLink>}
          </div>
        </form>
        {rows.length === 0 ? (
          <EmptyState
            title={filtered ? "Không có bản ghi phù hợp" : "Chưa có bản ghi kiểm toán"}
            description={filtered ? "Thử bỏ bớt điều kiện lọc." : "Các thao tác tạo/sửa tài khoản, hóa đơn, phiếu thu, hợp đồng... sẽ được ghi lại tại đây."}
          />
        ) : (
          <AuditTable rows={rows} />
        )}
      </Card>
    </>
  );
}
