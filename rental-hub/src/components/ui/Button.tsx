import Link from "next/link";
import type { ComponentProps, ReactNode } from "react";
import { cn } from "./cn";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "success";
type Size = "sm" | "md" | "lg";

const base =
  "items-center justify-center gap-2 rounded-lg font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-1 disabled:opacity-50 disabled:pointer-events-none whitespace-nowrap";
const variants: Record<Variant, string> = {
  primary: "bg-brand-600 text-white hover:bg-brand-700 shadow-sm",
  secondary: "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 shadow-sm",
  ghost: "text-slate-600 hover:bg-slate-100",
  danger: "bg-red-600 text-white hover:bg-red-700 shadow-sm",
  success: "bg-emerald-600 text-white hover:bg-emerald-700 shadow-sm",
};
const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-sm",
  md: "h-10 px-4 text-sm",
  lg: "h-12 px-5 text-base",
};

/** Lớp display không có tiền tố (vd "hidden", "flex") — người gọi tự đặt display thì bỏ "inline-flex" mặc định. */
const DISPLAY_RE = /(^|\s)(hidden|block|inline|inline-block|flex|inline-flex|grid|inline-grid|contents|table)(?=\s|$)/;

/**
 * Lớp CSS của nút. Mặc định `inline-flex`; nếu `className` có lớp display KHÔNG tiền tố (vd "hidden sm:inline-flex",
 * "flex w-full") thì dùng lớp đó thay vì inline-flex (Tailwind không bảo đảm lớp sau ghi đè lớp trước).
 */
export function buttonClass(variant: Variant = "primary", size: Size = "md", className?: string) {
  const display = className && DISPLAY_RE.test(className) ? undefined : "inline-flex";
  return cn(display, base, variants[variant], sizes[size], className);
}

export function Button({
  variant = "primary", size = "md", className, ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: Size }) {
  return <button className={buttonClass(variant, size, className)} {...props} />;
}

export function ButtonLink({
  href, variant = "primary", size = "md", className, children, ...props
}: Omit<ComponentProps<typeof Link>, "className"> & { variant?: Variant; size?: Size; className?: string; children: ReactNode }) {
  return (
    <Link href={href} className={buttonClass(variant, size, className)} {...props}>
      {children}
    </Link>
  );
}
