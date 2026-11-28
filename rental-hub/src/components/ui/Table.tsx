import type { ComponentProps } from "react";
import { cn } from "./cn";

/** Bảng responsive: cuộn ngang trên mobile. */
export function Table({ className, ...props }: ComponentProps<"table">) {
  return (
    <div className="-mx-px overflow-x-auto">
      <table className={cn("w-full min-w-full text-left text-sm", className)} {...props} />
    </div>
  );
}
export function THead({ className, ...props }: ComponentProps<"thead">) {
  return <thead className={cn("border-b border-slate-200 bg-slate-50 text-xs uppercase tracking-wide text-slate-500", className)} {...props} />;
}
export function TBody({ className, ...props }: ComponentProps<"tbody">) {
  return <tbody className={cn("divide-y divide-slate-100", className)} {...props} />;
}
export function TR({ className, ...props }: ComponentProps<"tr">) {
  return <tr className={cn("hover:bg-slate-50/60", className)} {...props} />;
}
export function TH({ className, ...props }: ComponentProps<"th">) {
  return <th className={cn("px-3 py-2.5 font-medium whitespace-nowrap", className)} {...props} />;
}
export function TD({ className, ...props }: ComponentProps<"td">) {
  return <td className={cn("px-3 py-2.5 align-middle text-slate-700", className)} {...props} />;
}
