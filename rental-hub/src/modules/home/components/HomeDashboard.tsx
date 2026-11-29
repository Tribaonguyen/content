/**
 * Trang chủ theo vai: 4 ô số lớn + "Việc cần làm hôm nay" (≤ 5 dòng mỗi loại). Server Component.
 */
import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowLeftRight, CircleCheck, DoorOpen, Handshake, Lock, Receipt, TrendingUp, Wallet, Wrench } from "lucide-react";
import { can, type SessionUser } from "@/core/auth/session";
import { formatDate, formatVNDShort } from "@/core/format";
import { BigStat, RoomStatusChip } from "@/components/ui/Stat";
import { cn } from "@/components/ui/cn";
import { fmtMoneyShort } from "@/modules/investment/logic";
import type { HomeOverview } from "../queries";

const shortPeriod = (p: string) => `${Number(p.slice(5))}/${p.slice(0, 4)}`;
const SEV_DOT: Record<string, string> = { critical: "bg-red-600", high: "bg-orange-500", normal: "bg-blue-400", low: "bg-slate-300" };

function TodoGroup({ title, href, more, children }: { title: string; href: string; more?: string; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2.5">
        <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
        <Link href={href} className="text-xs font-medium text-brand-700 hover:underline">{more ?? "Xem tất cả"}</Link>
      </div>
      <ul className="divide-y divide-slate-100">{children}</ul>
    </section>
  );
}

function TodoItem({ href, left, title, sub, right }: { href: string; left?: ReactNode; title: ReactNode; sub?: ReactNode; right?: ReactNode }) {
  return (
    <li>
      <Link href={href} className="flex min-h-12 items-center gap-3 px-4 py-2.5 hover:bg-slate-50 active:bg-slate-100">
        {left}
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium text-slate-900">{title}</span>
          {sub && <span className="block truncate text-xs text-slate-500">{sub}</span>}
        </span>
        {right && <span className="shrink-0 text-sm font-semibold tabular-nums text-slate-700">{right}</span>}
      </Link>
    </li>
  );
}

export function HomeStats({ user, o }: { user: SessionUser; o: HomeOverview }) {
  const vacantHref = o.buildingIds.length === 1 ? `/buildings/${o.buildingIds[0]}?status=vacant` : "/buildings";
  const billsTodo = o.bills.notCreated + o.bills.draft;
  const stats: ReactNode[] = [];
  if (can(user, "room.view")) {
    stats.push(
      <BigStat key="vacant" href={vacantHref} icon={DoorOpen} value={o.rooms.counts.vacant} label="Phòng trống" tone="good"
        sub={`${o.rooms.counts.notice ? `+${o.rooms.counts.notice} sắp trống · ` : ""}${o.rooms.total} phòng`} />,
    );
  }
  if (can(user, "logbook.view")) {
    stats.push(
      <BigStat key="issues" href="/logbook?status=unresolved" icon={Wrench} value={o.issues.count} label="Sự cố đang mở"
        tone={o.issues.urgent > 0 ? "bad" : o.issues.count > 0 ? "warn" : "good"}
        sub={o.issues.urgent > 0 ? `${o.issues.urgent} việc gấp` : o.issues.count ? "Không có việc gấp" : "Đã xử lý hết"} />,
    );
  }
  if (can(user, "contract.view")) {
    stats.push(
      <BigStat key="moves" href="/contracts" icon={ArrowLeftRight} value={<>{o.moves.in}<span className="text-slate-300"> / </span>{o.moves.out}</>}
        label="Khách vào / ra" tone="info" sub={`Tháng ${Number(o.today.slice(5, 7))}`} />,
    );
  }
  if (can(user, "invoice.view")) {
    stats.push(
      <BigStat key="bills" href={`/billing?period=${o.billPeriod}`} icon={Receipt} value={fmtMoneyShort(o.bills.debt).replace(" triệu", "tr")} label="Bill · còn nợ"
        tone={o.bills.overdue > 0 ? "bad" : billsTodo > 0 ? "warn" : "default"}
        sub={<>Kỳ {shortPeriod(o.billPeriod)}: <b className="text-slate-700">{billsTodo}</b> chưa lập · <b className="text-slate-700">{o.bills.unpaid}</b> chưa thu</>} />,
    );
  }
  if (stats.length === 0) return null;
  return <div className={cn("grid grid-cols-2 gap-3", stats.length >= 4 && "lg:grid-cols-4")}>{stats}</div>;
}

export function HomeTodo({ user, o }: { user: SessionUser; o: HomeOverview }) {
  const billsTodo = o.bills.notCreated + o.bills.draft;
  const groups: ReactNode[] = [];
  if (o.issues.list.length) {
    groups.push(
      <TodoGroup key="issues" title="Sự cố cần xử lý" href="/logbook?status=unresolved" more={o.issues.count > o.issues.list.length ? `Tất cả ${o.issues.count}` : undefined}>
        {o.issues.list.map((i) => (
          <TodoItem key={i.id} href={`/logbook/${i.id}`}
            left={<span className={cn("size-2.5 shrink-0 rounded-full", SEV_DOT[i.severity] ?? "bg-slate-300")} />}
            title={i.title} sub={`${i.buildingCode}${i.roomCode ? ` · P.${i.roomCode}` : ""} · ${i.status === "in_progress" ? "Đang xử lý" : "Chưa xử lý"}`} />
        ))}
      </TodoGroup>,
    );
  }
  if (can(user, "invoice.view") && (billsTodo > 0 || o.overdueList.length)) {
    groups.push(
      <TodoGroup key="bills" title="Bill & thu tiền" href={`/invoices?status=${o.overdueList.length ? "overdue" : "unpaid"}`}>
        {billsTodo > 0 && (
          <TodoItem href={`/billing?period=${o.billPeriod}`}
            left={<span className="grid size-8 shrink-0 place-items-center rounded-lg bg-amber-100 text-amber-700"><Receipt className="size-4" /></span>}
            title={`Lập bill kỳ ${shortPeriod(o.billPeriod)}`} sub={`${billsTodo} phòng chưa lập / chưa phát hành`} />
        )}
        {o.overdueList.map((i) => (
          <TodoItem key={i.id} href={`/invoices/${i.id}`}
            left={<span className="size-2.5 shrink-0 rounded-full bg-red-500" />}
            title={`${i.buildingCode} · P.${i.roomCode} quá hạn`} sub={`Hạn ${formatDate(i.dueDate)}`} right={formatVNDShort(i.remaining)} />
        ))}
      </TodoGroup>,
    );
  }
  if (o.moves.list.length) {
    groups.push(
      <TodoGroup key="moves" title="Khách vào / ra tháng này" href="/contracts">
        {o.moves.list.map((m) => (
          <TodoItem key={`${m.kind}-${m.id}`} href={`/contracts/${m.id}`}
            left={<span className={cn("rounded-md px-1.5 py-0.5 text-[11px] font-bold", m.kind === "in" ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-600")}>{m.kind === "in" ? "VÀO" : "RA"}</span>}
            title={`${m.buildingCode} · P.${m.roomCode} — ${m.tenantName}`} sub={m.date ? formatDate(m.date) : undefined} />
        ))}
      </TodoGroup>,
    );
  }
  if (o.rooms.list.length) {
    groups.push(
      <TodoGroup key="rooms" title="Phòng trống cần lấp" href={o.buildingIds.length === 1 ? `/buildings/${o.buildingIds[0]}?status=vacant` : "/buildings"}>
        {o.rooms.list.map((r) => (
          <TodoItem key={r.id} href={`/rooms/${r.id}`}
            left={<RoomStatusChip status={r.status} />}
            title={`${r.buildingCode} · P.${r.code}`} sub={r.status === "notice" && r.availableFrom ? `Trống từ ${formatDate(r.availableFrom)}` : undefined}
            right={formatVNDShort(r.listPrice)} />
        ))}
      </TodoGroup>,
    );
  }
  return (
    <div className="space-y-3">
      <h2 className="text-base font-semibold text-slate-900">Việc cần làm hôm nay</h2>
      {groups.length === 0 ? (
        <p className="flex items-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-800">
          <CircleCheck className="size-5" /> Không có việc gấp. Mọi thứ đang ổn!
        </p>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">{groups}</div>
      )}
    </div>
  );
}

/** Hàng ô nhỏ cho admin/quản lý: Sale + Đầu tư. */
export function HomeBizRow({ sales, invest }: {
  sales: { held: number; dealsThisMonth: number; commission: number } | null;
  invest: { count: number; capital: number } | null;
}) {
  if (!sales && !invest) return null;
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {sales && <BigStat size="sm" href="/sales/board" icon={Lock} value={sales.held} label="Sale · phòng giữ chỗ" tone="warn" />}
      {sales && <BigStat size="sm" href="/sales/deals" icon={Handshake} value={sales.dealsThisMonth} label="Sale · chốt tháng này" tone="good"
        sub={sales.commission ? `HH ${formatVNDShort(sales.commission)}` : undefined} />}
      {invest && <BigStat size="sm" href="/investment" icon={TrendingUp} value={invest.count} label="Đầu tư · dự án" tone="info" />}
      {invest && <BigStat size="sm" href="/investment/cashflow" icon={Wallet} value={fmtMoneyShort(invest.capital)} label="Đầu tư · tổng vốn" tone="info" />}
    </div>
  );
}
