"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LogOut, Menu, X, Home } from "lucide-react";
import { ICONS, type IconName } from "@/components/icons";
import { cn } from "@/components/ui/cn";

export type ShellNavItem = { href: string; label: string; icon: IconName };

function matches(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

/** Chỉ mục khớp DÀI NHẤT được sáng (vd /billing/readings không làm sáng cả /billing). */
function activeHref(pathname: string, items: ShellNavItem[]) {
  return items.filter((i) => matches(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

function NavList({ items, pathname, onNavigate, all }: { items: ShellNavItem[]; pathname: string; onNavigate?: () => void; all: ShellNavItem[] }) {
  const current = activeHref(pathname, all);
  return (
    <nav className="space-y-1">
      {items.map((it) => {
        const Icon = ICONS[it.icon];
        const active = it.href === current;
        return (
          <Link
            key={it.href}
            href={it.href}
            onClick={onNavigate}
            className={cn(
              "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
              active ? "bg-brand-50 text-brand-700" : "text-slate-600 hover:bg-slate-100 hover:text-slate-900",
            )}
          >
            <Icon className="size-5 shrink-0" />
            {it.label}
          </Link>
        );
      })}
    </nav>
  );
}

function UserBox({ user, logoutAction }: { user: { name: string; roleLabel: string }; logoutAction: () => Promise<void> }) {
  return (
    <div className="border-t border-slate-200 p-3">
      <Link href="/account" className="mb-2 block rounded-lg px-1 py-1 hover:bg-slate-50">
        <p className="truncate text-sm font-semibold text-slate-900">{user.name}</p>
        <p className="truncate text-xs text-slate-500">{user.roleLabel} · Tài khoản</p>
      </Link>
      <form action={logoutAction}>
        <button className="flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-slate-100">
          <LogOut className="size-4" /> Đăng xuất
        </button>
      </form>
    </div>
  );
}

/** Menu theo persona: `tabs` = mục chính (thanh dưới điện thoại), `more` = nhóm "Thêm" (chỉ admin/quản lý/kế toán). */
export function AppShell({
  appName, user, persona, tabs, more, logoutAction, children,
}: {
  appName: string;
  user: { name: string; roleLabel: string };
  persona: string;
  tabs: ShellNavItem[];
  more: ShellNavItem[];
  logoutAction: () => Promise<void>;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const items: ShellNavItem[] = [...tabs, ...more];
  const mobileItems = tabs.slice(0, 5);
  const Sidebar = ({ onNavigate }: { onNavigate?: () => void }) => (
    <>
      <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{persona}</p>
      <NavList items={tabs} pathname={pathname} onNavigate={onNavigate} all={items} />
      {more.length > 0 && (
        <>
          <p className="px-3 pb-2 pt-5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Thêm</p>
          <NavList items={more} pathname={pathname} onNavigate={onNavigate} all={items} />
        </>
      )}
    </>
  );

  return (
    <div className="min-h-dvh bg-slate-50">
      {/* Sidebar desktop */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-slate-200 bg-white lg:flex">
        <Link href="/" className="flex h-16 items-center gap-2 border-b border-slate-200 px-5">
          <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white"><Home className="size-4" /></span>
          <span className="text-base font-bold text-slate-900">{appName}</span>
        </Link>
        <div className="flex-1 overflow-y-auto p-3"><Sidebar /></div>
        <UserBox user={user} logoutAction={logoutAction} />
      </aside>

      {/* Top bar mobile */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-brand-600 text-white"><Home className="size-4" /></span>
          <span className="font-bold text-slate-900">{appName}</span>
        </Link>
        <button aria-label="Mở menu" onClick={() => setOpen(true)} className="rounded-lg p-2 text-slate-600 hover:bg-slate-100">
          <Menu className="size-5" />
        </button>
      </header>

      {/* Drawer mobile */}
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/40" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 right-0 flex w-72 max-w-[85%] flex-col bg-white shadow-xl">
            <div className="flex h-14 items-center justify-between border-b border-slate-200 px-4">
              <span className="font-semibold">Menu</span>
              <button aria-label="Đóng menu" onClick={() => setOpen(false)} className="rounded-lg p-2 hover:bg-slate-100"><X className="size-5" /></button>
            </div>
            <div className="flex-1 overflow-y-auto p-3"><Sidebar onNavigate={() => setOpen(false)} /></div>
            <UserBox user={user} logoutAction={logoutAction} />
          </div>
        </div>
      )}

      <main className="px-4 pb-24 pt-4 sm:px-6 lg:ml-64 lg:px-8 lg:pb-10 lg:pt-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>

      {/* Bottom nav mobile */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
        style={{ gridTemplateColumns: `repeat(${mobileItems.length}, minmax(0, 1fr))` }}>
        {mobileItems.map((it) => {
          const Icon = ICONS[it.icon];
          const active = it.href === activeHref(pathname, mobileItems);
          return (
            <Link key={it.href} href={it.href}
              className={cn("flex flex-col items-center gap-1 py-2.5 text-[11px] font-semibold", active ? "text-brand-700" : "text-slate-500")}>
              <Icon className={cn("size-6", active && "stroke-[2.4]")} />
              <span className="max-w-full truncate px-1">{it.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
