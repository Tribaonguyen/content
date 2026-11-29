import Link from "next/link";
import { Plus } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { formatNumber } from "@/core/format";
import { Card, CardHeader } from "@/components/ui/Card";
import { ButtonLink } from "@/components/ui/Button";
import { Badge } from "@/components/ui/Badge";
import { EmptyState } from "@/components/ui/Page";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ui/Table";
import { SettingsHeader } from "@/modules/settings/components/SettingsHeader";
import { listInvestors } from "@/modules/settings/queries";
import { firstParam } from "@/modules/settings/logic";

export const metadata = { title: "Chủ đầu tư" };

export default async function InvestorsPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("investor.manage");
  const sp = await props.searchParams;
  const showArchived = firstParam(sp.archived) === "1";
  const rows = await listInvestors(user, { includeArchived: showArchived });

  return (
    <>
      <SettingsHeader
        user={user}
        active="investors"
        actions={<ButtonLink href="/settings/investors/new"><Plus className="size-4" /> Thêm CĐT</ButtonLink>}
      />
      <Card>
        <CardHeader
          title={`Chủ đầu tư (${rows.length})`}
          description="Phân quyền dữ liệu theo CĐT: tài khoản được cấp CĐT sẽ thấy toàn bộ tòa của CĐT đó."
          actions={
            <Link href={showArchived ? "/settings/investors" : "/settings/investors?archived=1"} className="text-sm text-brand-700 hover:underline">
              {showArchived ? "Ẩn CĐT đã lưu trữ" : "Hiện cả CĐT đã lưu trữ"}
            </Link>
          }
        />
        {rows.length === 0 ? (
          <EmptyState
            title="Chưa có chủ đầu tư nào"
            description="Thêm chủ đầu tư trước, sau đó tạo tòa nhà và cấp phạm vi cho nhân viên."
            action={<ButtonLink href="/settings/investors/new" size="sm"><Plus className="size-4" /> Thêm CĐT</ButtonLink>}
          />
        ) : (
          <Table>
            <THead>
              <tr>
                <TH>Mã</TH>
                <TH>Tên chủ đầu tư</TH>
                <TH>SĐT</TH>
                <TH className="text-right">Số tòa</TH>
                <TH className="text-right">Số phòng</TH>
                <TH className="text-right">Người dùng</TH>
              </tr>
            </THead>
            <TBody>
              {rows.map((r) => (
                <TR key={r.id}>
                  <TD className="font-mono font-semibold">
                    <Link href={`/settings/investors/${r.id}`} className="text-brand-700 hover:underline">{r.code}</Link>
                  </TD>
                  <TD>
                    <Link href={`/settings/investors/${r.id}`} className="font-medium text-slate-900 hover:underline">{r.name}</Link>
                    {r.archivedAt && <Badge tone="gray" className="ml-2">Đã lưu trữ</Badge>}
                  </TD>
                  <TD className="whitespace-nowrap">{r.phone ?? "—"}</TD>
                  <TD className="text-right tabular-nums">{formatNumber(r.buildingCount)}</TD>
                  <TD className="text-right tabular-nums">{formatNumber(r.roomCount)}</TD>
                  <TD className="text-right tabular-nums">{formatNumber(r.userCount)}</TD>
                </TR>
              ))}
            </TBody>
          </Table>
        )}
      </Card>
    </>
  );
}
