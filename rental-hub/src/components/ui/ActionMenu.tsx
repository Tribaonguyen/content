"use client";
import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { MoreHorizontal } from "lucide-react";
import { ICONS, type IconName } from "@/components/icons";
import { cn } from "./cn";

export type ActionMenuItem = {
  label: string;
  href: string;
  icon?: IconName;
  /** Mở tab mới (vd trang in) */
  newTab?: boolean;
  danger?: boolean;
};

/**
 * Nút "⋯" mở menu thả xuống chứa hành động phụ.
 * - `items`: danh sách link (truyền được từ Server Component).
 * - `children`: phần tử tùy ý (vd form/nút client của module) hiển thị dưới các link.
 * Đóng khi bấm ra ngoài / Esc / chọn 1 link.
 */
export function ActionMenu({
  items = [], children, label = "Thêm thao tác", align = "right", className,
}: { items?: ActionMenuItem[]; children?: ReactNode; label?: string; align?: "left" | "right"; className?: string }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent | TouchEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  if (items.length === 0 && !children) return null;
  return (
    <div ref={ref} className={cn("relative inline-block", className)}>
      <button
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="grid size-10 place-items-center rounded-lg border border-slate-300 bg-white text-slate-700 shadow-sm hover:bg-slate-50"
      >
        <MoreHorizontal className="size-5" />
      </button>
      {open && (
        <div
          role="menu"
          className={cn(
            "absolute z-40 mt-2 min-w-56 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 shadow-lg",
            align === "right" ? "right-0" : "left-0",
          )}
        >
          {items.map((it) => {
            const Icon = it.icon ? ICONS[it.icon] : null;
            return (
              <Link
                key={it.href + it.label}
                href={it.href}
                role="menuitem"
                target={it.newTab ? "_blank" : undefined}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-center gap-3 px-4 py-3 text-sm font-medium hover:bg-slate-50",
                  it.danger ? "text-red-700" : "text-slate-700",
                )}
              >
                {Icon && <Icon className="size-5 shrink-0 text-slate-400" />}
                {it.label}
              </Link>
            );
          })}
          {children && <div className={cn("space-y-2 px-3 py-2", items.length > 0 && "border-t border-slate-100")}>{children}</div>}
        </div>
      )}
    </div>
  );
}
