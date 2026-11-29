import Link from "next/link";
import Form from "next/form";
import { notFound } from "next/navigation";
import { FileSignature, DoorOpen } from "lucide-react";
import { requirePermission } from "@/core/auth/session";
import { ROOM_STATUS, ROOM_TYPES } from "@/core/labels";
import { formatVND, todayISO } from "@/core/format";
import { PageHeader, EmptyState } from "@/components/ui/Page";
import { Card, CardHeader, CardBody } from "@/components/ui/Card";
import { ButtonLink, Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Form";
import { LabelBadge } from "@/components/ui/Badge";
import { getNewContractContext, listAccessibleBuildings, listRoomsWithoutContract } from "@/modules/customers/queries";
import { ContractForm } from "@/modules/customers/components/ContractForm";

export const metadata = { title: "Lập hợp đồng" };

export default async function NewContractPage(props: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const user = await requirePermission("contract.manage");
  const sp = await props.searchParams;
  const roomId = typeof sp.roomId === "string" ? sp.roomId : undefined;

  if (!roomId) {
    const buildingId = typeof sp.buildingId === "string" ? sp.buildingId : undefined;
    const [blds, list] = await Promise.all([listAccessibleBuildings(user), listRoomsWithoutContract(user, buildingId)]);
    const groups = blds.map((b) => ({ ...b, rooms: list.filter((r) => r.buildingId === b.id) })).filter((g) => g.rooms.length);
    return (
      <>
        <PageHeader title="Lập hợp đồng" description="Chọn phòng chưa có hợp đồng hiệu lực." back={{ href: "/contracts", label: "Hợp đồng" }} />
        <Card className="mb-4">
          <Form action="/contracts/new" className="flex gap-2 p-4">
            <Select name="buildingId" defaultValue={buildingId ?? ""} aria-label="Tòa nhà" className="flex-1">
              <option value="">Tất cả tòa</option>
              {blds.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name}</option>)}
            </Select>
            <Button type="submit" variant="secondary">Lọc</Button>
          </Form>
        </Card>
        {groups.length === 0 ? (
          <Card><EmptyState title="Không còn phòng trống" description="Mọi phòng trong phạm vi đều đang có hợp đồng hiệu lực." /></Card>
        ) : (
          <div className="space-y-4">
            {groups.map((g) => (
              <Card key={g.id}>
                <CardHeader title={`${g.code} · ${g.name}`} description={`${g.rooms.length} phòng chưa có hợp đồng`} />
                <CardBody>
                  <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
                    {g.rooms.map((r) => (
                      <li key={r.id}>
                        <Link href={`/contracts/new?roomId=${r.id}`}
                          className="block rounded-lg border border-slate-200 p-3 transition-colors hover:border-brand-300 hover:bg-brand-50">
                          <p className="flex items-center gap-1.5 font-semibold text-slate-900"><DoorOpen className="size-4 text-slate-400" /> {r.code}</p>
                          <p className="text-xs text-slate-500">{ROOM_TYPES[r.roomType] ?? r.roomType}</p>
                          <p className="mt-1 text-sm font-medium tabular-nums">{formatVND(r.listPrice)}</p>
                          <LabelBadge map={ROOM_STATUS} value={r.status} className="mt-1" />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </CardBody>
              </Card>
            ))}
          </div>
        )}
      </>
    );
  }

  const ctx = await getNewContractContext(user, roomId);
  if (!ctx) notFound();
  const { room, building } = ctx;

  return (
    <>
      <PageHeader
        back={{ href: `/rooms/${room.id}`, label: `Phòng ${room.code} · ${building.code}` }}
        title={`Lập hợp đồng · Phòng ${room.code}`}
        description={<span className="inline-flex flex-wrap items-center gap-2">{building.name} <LabelBadge map={ROOM_STATUS} value={room.status} /></span>}
      />
      {ctx.activeContract ? (
        <Card>
          <EmptyState
            title="Phòng đang có hợp đồng hiệu lực"
            description={`Hợp đồng ${ctx.activeContract.code} đang hiệu lực. Mỗi phòng chỉ có 1 hợp đồng — hãy trả phòng hợp đồng cũ trước khi lập mới.`}
            action={<ButtonLink href={`/contracts/${ctx.activeContract.id}`} variant="secondary"><FileSignature className="size-4" /> Xem hợp đồng hiện tại</ButtonLink>}
          />
        </Card>
      ) : (
        <>
          {room.status === "maintenance" && (
            <div className="mb-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Phòng đang ở trạng thái bảo trì{room.note ? `: ${room.note}` : ""}. Kiểm tra trước khi giao phòng.
            </div>
          )}
          <ContractForm
            today={todayISO()}
            defaultRent={formatVND(room.listPrice, false)}
            defaultDeposit={formatVND(room.depositAmount, false)}
            room={{
              id: room.id, code: room.code, listPrice: room.listPrice, depositAmount: room.depositAmount,
              maxOccupants: room.maxOccupants, buildingCode: building.code, buildingName: building.name,
            }}
            services={ctx.services.map((s) => ({ id: s.id, name: s.name, kind: s.kind, unit: s.unit, unitPrice: s.unitPrice }))}
            tenantOptions={ctx.tenantOptions}
          />
        </>
      )}
    </>
  );
}
