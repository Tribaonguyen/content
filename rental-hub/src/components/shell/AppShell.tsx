"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type ReactNode } from "react";
import { LogOut, Home, UserRound, ChevronRight } from "lucide-react";
import { ICONS, type IconName } from "@/components/icons";
import { cn } from "@/components/ui/cn";
import { BottomSheet } from "@/components/ui/BottomSheet";

export type ShellNavItem = { href: string; label: string; icon: IconName };

function matches(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(href + "/");
}

/** Chỉ mục khớp DÀI NHẤT được sáng (vd /billing/readings không làm sáng cả /billing). */
function activeHref(pathname: string, items: ShellNavItem[]) {
  return items.filter((i) => matches(pathname, i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.href;
}

/** Chữ cái đầu của tên (tên tiếng Việt: lấy chữ cuối — "Nguyễn Văn An" → "A"). */
export function initialsOf(name: string) {
  const parts = name.replace(/\([^)]*\)/g, "").trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "?";
  return parts[parts.length - 1].charAt(0).toUpperCase();
}

function Avatar({ name, className }: { name: string; className?: string }) {
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full bg-brand-600 font-bold text-white", className)} aria-hidden>
      {initialsOf(name)}
    </span>
  );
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
      <Link href="/account" className="mb-2 flex items-center gap-3 rounded-lg px-1 py-1 hover:bg-slate-50">
        <Avatar name={user.name} className="size-9 text-sm" />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold text-slate-900">{user.name}</span>
          <span className="block truncate text-xs text-slate-500">{user.roleLabel}</span>
        </span>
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
  const sidebar = (
    <>
      <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-400">{persona}</p>
      <NavList items={tabs} pathname={pathname} all={items} />
      {more.length > 0 && (
        <>
          <p className="px-3 pb-2 pt-5 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Thêm</p>
          <NavList items={more} pathname={pathname} all={items} />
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
        <div className="flex-1 overflow-y-auto p-3">{sidebar}</div>
        <UserBox user={user} logoutAction={logoutAction} />
      </aside>

      {/* Top bar mobile: logo + avatar (mở tài khoản / Thêm / đăng xuất) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b border-slate-200 bg-white/95 px-4 backdrop-blur lg:hidden">
        <Link href="/" className="flex items-center gap-2">
          <span className="grid size-8 place-items-center rounded-lg bg-brand-600 text-white"><Home className="size-4" /></span>
          <span className="font-bold text-slate-900">{appName}</span>
        </Link>
        <button aria-label="Tài khoản và menu" onClick={() => setOpen(true)} className="rounded-full p-0.5 ring-2 ring-transparent hover:ring-brand-200">
          <Avatar name={user.name} className="size-9 text-sm" />
        </button>
      </header>

      <BottomSheet
        open={open}
        onClose={() => setOpen(false)}
        title={
          <span className="flex items-center gap-3">
            <Avatar name={user.name} className="size-10" />
            <span className="min-w-0">
              <span className="block truncate">{user.name}</span>
              <span className="block truncate text-xs font-normal text-slate-500">{user.roleLabel}</span>
            </span>
          </span>
        }
      >
        <div className="space-y-4">
          {more.length > 0 && (
            <div>
              <p className="px-1 pb-1 text-xs font-semibold uppercase tracking-wide text-slate-400">Thêm</p>
              <div className="grid grid-cols-3 gap-2">
                {more.map((it) => {
                  const Icon = ICONS[it.icon];
                  const active = it.href === activeHref(pathname, items);
                  return (
                    <Link key={it.href} href={it.href} onClick={() => setOpen(false)}
                      className={cn("flex flex-col items-center gap-1.5 rounded-xl border px-1 py-3 text-center text-xs font-medium",
                        active ? "border-brand-300 bg-brand-50 text-brand-700" : "border-slate-200 text-slate-700 active:bg-slate-50")}>
                      <Icon className="size-6" />
                      <span className="line-clamp-2">{it.label}</span>
                    </Link>
                  );
                })}
              </div>
            </div>
          )}
          <div className="divide-y divide-slate-100 rounded-xl border border-slate-200">
            <Link href="/account" onClick={() => setOpen(false)} className="flex items-center gap-3 px-4 py-3.5 text-sm font-medium text-slate-700">
              <UserRound className="size-5 text-slate-400" /> Tài khoản & mật khẩu <ChevronRight className="ml-auto size-4 text-slate-300" />
            </Link>
            <form action={logoutAction}>
              <button className="flex w-full items-center gap-3 px-4 py-3.5 text-sm font-medium text-red-700">
                <LogOut className="size-5" /> Đăng xuất
              </button>
            </form>
          </div>
        </div>
      </BottomSheet>

      <main className="px-4 pb-28 pt-4 sm:px-6 lg:ml-64 lg:px-8 lg:pb-10 lg:pt-8">
        <div className="mx-auto max-w-7xl">{children}</div>
      </main>

      {/* Bottom nav mobile: tab to, rõ */}
      <nav className="fixed inset-x-0 bottom-0 z-30 grid border-t border-slate-200 bg-white px-1 pb-[env(safe-area-inset-bottom)] shadow-[0_-2px_8px_rgba(0,0,0,0.04)] lg:hidden"
        style={{ gridTemplateColumns: `repeat(${mobileItems.length}, minmax(0, 1fr))` }}>
        {mobileItems.map((it) => {
          const Icon = ICONS[it.icon];
          const active = it.href === activeHref(pathname, mobileItems);
          return (
            <Link key={it.href} href={it.href} aria-current={active ? "page" : undefined}
              className={cn("flex min-h-16 flex-col items-center justify-center gap-1 py-2 text-xs font-semibold", active ? "text-brand-700" : "text-slate-500")}>
              <span className={cn("grid h-8 w-14 place-items-center rounded-full transition-colors", active && "bg-brand-100")}>
                <Icon className={cn("size-6", active && "stroke-[2.4]")} />
              </span>
              <span className="max-w-full truncate px-1">{it.label}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
