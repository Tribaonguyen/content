import Link from "next/link";
import { Plus, Search } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { ROLE_LABELS } from "@/core/permissions";
import { ROLES, type Role } from "@/db/schema/core";
import { Card, CardHeader } from "@/components/ui/Card";
import { Button, ButtonLink } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/Form";
import { EmptyState } from "@/components/ui/Page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { SettingsHeader } from "@/modules/settings/components/SettingsHeader";
import { ActiveBadge, RoleBadge, ScopeChips } from "@/modules/settings/components/Badges";
import { listUsers } from "@/modules/settings/queries";
import { firstParam } from "@/modules/settings/logic";

export const metadata = { title: "Người dùng" };

export default async function UsersPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("user.manage");
  const sp = await props.searchParams;
  const q = firstParam(sp.q)?.trim().slice(0, 100) ?? "";
  const roleParam = firstParam(sp.role);
  const role = ROLES.includes(roleParam as Role) ? (roleParam as Role) : undefined;
  const statusParam = firstParam(sp.status);
  const status = statusParam === "active" || statusParam === "locked" ? statusParam : undefined;
  const rows = await listUsers(user, { q, role, status });
  const filtered = !!(q || role || status);

  return (
    <>
      <SettingsHeader
        user={user}
        active="users"
        actions={<ButtonLink href="/settings/users/new"><Plus className="size-4" /> Thêm người dùng</ButtonLink>}
      />
      <Card>
        <CardHeader title={`Tài khoản (${rows.length})`} description="Vai trò quyết định được làm gì; phạm vi quyết định thấy CĐT/tòa nào." />
        <form method="get" className="flex flex-col gap-2 border-b border-slate-100 px-4 py-3 sm:flex-row sm:items-center sm:px-5">
          <label className="relative block flex-1">
            <Search className="pointer-events-none absolute left-3 top-3 size-4 text-slate-400" />
            <Input name="q" type="search" defaultValue={q} placeholder="Tìm tên, email, SĐT..." aria-label="Tìm kiếm" className="pl-9" />
          </label>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select name="role" defaultValue={role ?? ""} aria-label="Lọc vai trò" className="sm:w-44">
              <option value="">Mọi vai trò</option>
              {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
            </Select>
            <Select name="status" defaultValue={status ?? ""} aria-label="Lọc trạng thái" className="sm:w-40">
              <option value="">Mọi trạng thái</option>
              <option value="active">Đang hoạt động</option>
              <option value="locked">Đã khóa</option>
            </Select>
          </div>
          <div className="flex gap-2">
            <Button type="submit" variant="secondary">Lọc</Button>
            {filtered && <ButtonLink href="/settings/users" variant="ghost">Xóa lọc</ButtonLink>}
          </div>
        </form>
        {rows.length === 0 ? (
          <EmptyState
            title={filtered ? "Không có tài khoản phù hợp" : "Chưa có tài khoản nào"}
            description={filtered ? "Thử bỏ bớt điều kiện lọc." : "Tạo tài khoản cho nhân viên và cấp phạm vi dữ liệu."}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Người dùng</TH>
                <TH>Vai trò</TH>
                <TH>Phạm vi</TH>
                <TH>SĐT</TH>
                <TH>Trạng thái</TH>
              </tr>
            </THead>
            <TBody>
              {rows.map((u) => (
                <TR key={u.id} className={u.active ? undefined : "opacity-70"}>
                  <TD className="min-w-48">
                    <Link href={`/settings/users/${u.id}`} className="font-medium text-slate-900 hover:text-brand-700 hover:underline">
                      {u.name}
                    </Link>
                    {u.id === user.id && <span className="ml-1.5 text-xs text-slate-400">(bạn)</span>}
                    <span className="block text-xs text-slate-500">{u.email}</span>
                  </TD>
                  <TD><RoleBadge role={u.role} /></TD>
                  <TD className="min-w-40"><ScopeChips labels={u.scopeLabels} /></TD>
                  <TD className="whitespace-nowrap">{u.phone ?? "—"}</TD>
                  <TD><ActiveBadge active={u.active} /></TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
