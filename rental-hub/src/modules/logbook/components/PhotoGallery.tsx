"use client";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight, ExternalLink, X } from "lucide-react";

export type GalleryPhoto = { id: string; url: string; caption: string; tag?: string };

/** Lưới ảnh + xem phóng to (vuốt/phím mũi tên để chuyển ảnh, Esc để đóng). */
export function PhotoGallery({ photos }: { photos: GalleryPhoto[] }) {
  const [index, setIndex] = useState<number | null>(null);
  const touchX = useRef<number | null>(null);
  const open = index !== null;
  const n = photos.length;

  const go = (delta: number) => setIndex((i) => (i === null ? i : (i + delta + n) % n));

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setIndex(null);
      else if (e.key === "ArrowRight") setIndex((i) => (i === null ? i : (i + 1) % n));
      else if (e.key === "ArrowLeft") setIndex((i) => (i === null ? i : (i - 1 + n) % n));
    };
    window.addEventListener("keydown", onKey);
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prevOverflow;
    };
  }, [open, n]);

  const current = index !== null ? photos[index] : null;

  return (
    <>
      <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {photos.map((p, i) => (
          <li key={p.id}>
            <button
              type="button"
              onClick={() => setIndex(i)}
              className="group relative block aspect-square w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              aria-label={`Phóng to ảnh ${i + 1}: ${p.caption}`}
            >
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh phục vụ qua /api/files có kiểm tra quyền */}
              <img src={p.url} alt="" loading="lazy" className="size-full object-cover transition-transform group-hover:scale-105" />
              {p.tag && (
                <span className="absolute left-1 top-1 rounded-full bg-emerald-600/90 px-2 py-0.5 text-[10px] font-semibold text-white">{p.tag}</span>
              )}
            </button>
          </li>
        ))}
      </ul>

      {current && index !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Xem ảnh"
          className="fixed inset-0 z-50 flex flex-col bg-slate-950/95"
          onTouchStart={(e) => { touchX.current = e.touches[0]?.clientX ?? null; }}
          onTouchEnd={(e) => {
            const start = touchX.current;
            const end = e.changedTouches[0]?.clientX;
            touchX.current = null;
            if (start === null || end === undefined || Math.abs(end - start) < 50 || n < 2) return;
            go(end < start ? 1 : -1);
          }}
        >
          <div className="flex items-center gap-3 px-4 py-3 text-sm text-white">
            <span className="tabular-nums text-white/70">{index + 1}/{n}</span>
            <span className="min-w-0 flex-1 truncate">{current.caption}</span>
            <a href={current.url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-white/80 hover:bg-white/10 hover:text-white">
              <ExternalLink className="size-4" aria-hidden /> <span className="hidden sm:inline">Ảnh gốc</span>
            </a>
            <button type="button" onClick={() => setIndex(null)} className="grid size-10 place-items-center rounded-full hover:bg-white/10" aria-label="Đóng">
              <X className="size-6" />
            </button>
          </div>
          <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6" onClick={(e) => { if (e.target === e.currentTarget) setIndex(null); }}>
            {/* eslint-disable-next-line @next/next/no-img-element -- ảnh phục vụ qua /api/files có kiểm tra quyền */}
            <img key={current.id} src={current.url} alt={current.caption} className="max-h-full max-w-full select-none rounded object-contain" />
            {n > 1 && (
              <>
                <button type="button" onClick={() => go(-1)} className="absolute left-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Ảnh trước">
                  <ChevronLeft className="size-6" />
                </button>
                <button type="button" onClick={() => go(1)} className="absolute right-2 top-1/2 grid size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20" aria-label="Ảnh sau">
                  <ChevronRight className="size-6" />
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
