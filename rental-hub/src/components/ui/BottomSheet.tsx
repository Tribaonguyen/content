"use client";
import { useEffect, type ReactNode } from "react";
import { X } from "lucide-react";
import { cn } from "./cn";

/**
 * Tấm trượt từ đáy màn hình (điện thoại) / hộp thoại giữa màn hình (máy tính). Điều khiển bằng `open` + `onClose`.
 *   const [open, setOpen] = useState(false);
 *   <BottomSheet open={open} onClose={() => setOpen(false)} title="Lọc">...</BottomSheet>
 */
export function BottomSheet({
  open, onClose, title, children, className,
}: { open: boolean; onClose: () => void; title?: ReactNode; children: ReactNode; className?: string }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center" role="dialog" aria-modal="true">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <div
        className={cn(
          "relative max-h-[85dvh] w-full overflow-y-auto rounded-t-2xl bg-white pb-[env(safe-area-inset-bottom)] shadow-xl sm:max-w-md sm:rounded-2xl",
          className,
        )}
      >
        <span className="mx-auto mt-2 block h-1 w-10 rounded-full bg-slate-200 sm:hidden" aria-hidden />
        <div className="sticky top-0 z-10 flex items-center justify-between gap-2 bg-white px-4 py-2">
          <div className="min-w-0 font-semibold text-slate-900">{title}</div>
          <button type="button" aria-label="Đóng" onClick={onClose} className="rounded-lg p-2 text-slate-500 hover:bg-slate-100">
            <X className="size-5" />
          </button>
        </div>
        <div className="px-4 pb-4">{children}</div>
      </div>
    </div>
  );
}
