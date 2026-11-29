"use client";
import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ChevronLeft, ChevronRight, ExternalLink, FolderDown, ImageOff, ImagePlus, Loader2, MoreHorizontal, Plus, RefreshCw, Star, Trash2, X,
} from "lucide-react";
import { cn } from "@/components/ui/cn";
import { FormMessage } from "@/components/ui/FormMessage";
import type { ActionResult } from "@/core/action";
import { importDriveAction, photoCommandAction, syncDriveAction, uploadPhotosAction } from "../actions";
import { compressForUpload } from "./compress";
import type { PhotoEntity } from "../logic";

export type ClientPhoto = { id: string; url: string; thumbUrl: string; caption: string | null; fileName: string; storage: string };

type Props = {
  entity: PhotoEntity;
  entityId: string;
  photos: ClientPhoto[];
  canManage: boolean;
  folderUrl: string | null;
  /** "phòng" | "tòa" — dùng trong câu chữ */
  noun: string;
};

/** Ảnh có thể lỗi (Drive chưa chia sẻ công khai...) → hiện ô báo thay vì ảnh vỡ. */
function SafeImg({ src, alt, className, eager }: { src: string; alt: string; className?: string; eager?: boolean }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <span className={cn("flex flex-col items-center justify-center gap-1 bg-slate-100 p-2 text-center text-[11px] text-slate-500", className)}>
        <ImageOff className="size-5" aria-hidden /> Không tải được ảnh
      </span>
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element -- ảnh qua /api/files (kiểm tra quyền) hoặc Google Drive
    <img src={src} alt={alt} loading={eager ? "eager" : "lazy"} referrerPolicy="no-referrer" className={className} onError={() => setFailed(true)} />
  );
}

export function PhotoManager({ entity, entityId, photos, canManage, folderUrl, noun }: Props) {
  const router = useRouter();
  const [index, setIndex] = useState<number | null>(null);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [driveOpen, setDriveOpen] = useState(false);
  const [links, setLinks] = useState(folderUrl ?? "");
  const [upload, setUpload] = useState<{ done: number; total: number } | null>(null);
  const [uploadMsg, setUploadMsg] = useState<ActionResult>(null);
  const [cmdMsg, setCmdMsg] = useState<ActionResult>(null);
  const [cmdPending, startCmd] = useTransition();
  const [driveState, driveAction, drivePending] = useActionState(async (prev: ActionResult, fd: FormData) => {
    const res = await importDriveAction(prev, fd);
    if (res?.ok) setDriveOpen(false);
    return res;
  }, null);
  const [syncState, syncAction, syncPending] = useActionState(syncDriveAction, null);

  // Đóng menu "⋯" khi bấm ra ngoài
  useEffect(() => {
    if (!menuFor) return;
    const close = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest("[data-photo-menu]")) setMenuFor(null);
    };
    document.addEventListener("click", close);
    return () => document.removeEventListener("click", close);
  }, [menuFor]);

  async function onPick(files: File[]) {
    if (files.length === 0 || upload) return;
    setUploadMsg(null);
    setUpload({ done: 0, total: files.length });
    const errors: string[] = [];
    let saved = 0;
    // Gửi TỪNG ẢNH một (Vercel giới hạn ~4.5MB/yêu cầu) → thanh tiến trình theo ảnh
    for (const [i, f] of files.entries()) {
      const c = await compressForUpload(f);
      if (!c.ok) errors.push(c.error);
      else {
        const fd = new FormData();
        fd.set("entity", entity);
        fd.set("entityId", entityId);
        fd.append("photos", c.file, c.file.name);
        try {
          const res = await uploadPhotosAction(null, fd);
          if (res?.ok) saved++;
          else if (res) errors.push(res.error);
        } catch {
          errors.push(`Mạng lỗi khi gửi “${f.name}”.`);
        }
      }
      setUpload({ done: i + 1, total: files.length });
    }
    setUpload(null);
    if (errors.length) setUploadMsg({ ok: false, error: `${saved > 0 ? `Đã thêm ${saved} ảnh. ` : ""}${errors.slice(0, 3).join(" ")}${errors.length > 3 ? ` (+${errors.length - 3} lỗi khác)` : ""}` });
    else setUploadMsg({ ok: true, message: `Đã thêm ${saved} ảnh.` });
    router.refresh();
  }

  function command(photoId: string, cmd: "cover" | "delete") {
    if (cmd === "delete" && !window.confirm("Xóa ảnh này? Không thể hoàn tác.")) return;
    setMenuFor(null);
    const fd = new FormData();
    fd.set("entity", entity);
    fd.set("entityId", entityId);
    fd.set("photoId", photoId);
    fd.set("cmd", cmd);
    startCmd(async () => {
      const res = await photoCommandAction(null, fd);
      setCmdMsg(res?.ok ? null : res);
      if (cmd === "delete") setIndex(null);
      router.refresh();
    });
  }

  const busy = !!upload || cmdPending;

  return (
    <div className="space-y-3">
      {photos.length === 0 ? (
        <div className="rounded-xl border-2 border-dashed border-slate-200 px-4 py-8 text-center">
          <ImagePlus className="mx-auto size-8 text-slate-300" aria-hidden />
          <p className="mt-2 text-sm font-medium text-slate-700">Chưa có ảnh {noun}</p>
          <p className="mt-1 text-xs text-slate-500">
            {canManage ? "Chụp/chọn ảnh từ điện thoại, hoặc dán link thư mục Google Drive." : "Quản lý chưa thêm ảnh."}
          </p>
        </div>
      ) : (
        <ul className="grid grid-cols-3 gap-1.5 sm:grid-cols-4 sm:gap-2">
          {photos.map((p, i) => (
            <li key={p.id} className={cn("relative", i === 0 && "col-span-3 sm:col-span-2 sm:row-span-2")}>
              <button
                type="button"
                onClick={() => setIndex(i)}
                className={cn(
                  "group block w-full overflow-hidden rounded-lg border border-slate-200 bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500",
                  i === 0 ? "aspect-[4/3]" : "aspect-square",
                )}
                aria-label={`Xem ảnh ${i + 1}${i === 0 ? " (ảnh bìa)" : ""}`}
              >
                <SafeImg src={i === 0 ? p.url : p.thumbUrl} alt={p.caption ?? ""} eager={i === 0} className="size-full object-cover transition-transform group-hover:scale-[1.03]" />
              </button>
              {i === 0 && (
                <span className="pointer-events-none absolute left-2 top-2 inline-flex items-center gap-1 rounded-full bg-amber-500/95 px-2 py-0.5 text-[11px] font-semibold text-white shadow">
                  <Star className="size-3" aria-hidden /> Ảnh bìa
                </span>
              )}
              {canManage && (
                <div className="absolute right-1 top-1" data-photo-menu>
                  <button
                    type="button"
                    onClick={() => setMenuFor((m) => (m === p.id ? null : p.id))}
                    className="grid size-8 place-items-center rounded-full bg-slate-900/60 text-white hover:bg-slate-900/80"
                    aria-label={`Tùy chọn ảnh ${i + 1}`}
                    aria-expanded={menuFor === p.id}
                    disabled={busy}
                  >
                    <MoreHorizontal className="size-4" />
                  </button>
                  {menuFor === p.id && (
                    <div role="menu" className="fixed inset-x-3 bottom-24 z-40 overflow-hidden rounded-xl border border-slate-200 bg-white py-1 text-base shadow-2xl sm:absolute sm:inset-x-auto sm:bottom-auto sm:right-0 sm:mt-1 sm:w-52 sm:rounded-lg sm:text-sm sm:shadow-lg">
                      {i !== 0 && (
                        <button type="button" role="menuitem" onClick={() => command(p.id, "cover")} className="flex w-full items-center gap-2 px-3 py-2.5 text-left hover:bg-slate-50">
                          <Star className="size-4 text-amber-500" aria-hidden /> Đặt làm ảnh bìa
                        </button>
                      )}
                      <a href={p.url} target="_blank" rel="noreferrer" role="menuitem" className="flex items-center gap-2 px-3 py-2.5 hover:bg-slate-50">
                        <ExternalLink className="size-4 text-slate-500" aria-hidden /> Mở ảnh gốc
                      </a>
                      <button type="button" role="menuitem" onClick={() => command(p.id, "delete")} className="flex w-full items-center gap-2 px-3 py-2.5 text-left text-red-700 hover:bg-red-50">
                        <Trash2 className="size-4" aria-hidden /> Xóa ảnh
                      </button>
                    </div>
                  )}
                </div>
              )}
            </li>
          ))}
        </ul>
      )}

      {upload && (
        <div className="space-y-1" aria-live="polite">
          <div className="flex items-center gap-2 text-sm text-slate-600">
            <Loader2 className="size-4 animate-spin" aria-hidden /> Đang nén & tải ảnh {Math.min(upload.done + 1, upload.total)}/{upload.total}…
          </div>
          <div className="h-2 overflow-hidden rounded-full bg-slate-200">
            <div className="h-full rounded-full bg-brand-600 transition-all" style={{ width: `${Math.round((upload.done / upload.total) * 100)}%` }} />
          </div>
        </div>
      )}
      <FormMessage state={uploadMsg} />
      <FormMessage state={cmdMsg} />

      {canManage && (
        <div className="grid grid-cols-2 gap-2">
          <label
            className={cn(
              "flex h-12 cursor-pointer items-center justify-center gap-2 rounded-xl bg-brand-600 px-3 text-sm font-semibold text-white shadow-sm hover:bg-brand-700 focus-within:ring-2 focus-within:ring-brand-500 focus-within:ring-offset-1",
              busy && "pointer-events-none opacity-50",
            )}
          >
            <Plus className="size-5" aria-hidden /> Thêm ảnh
            <input
              type="file"
              accept="image/*"
              multiple
              className="sr-only"
              disabled={busy}
              onChange={(e) => { const picked = Array.from(e.currentTarget.files ?? []); e.currentTarget.value = ""; void onPick(picked); }}
            />
          </label>
          <button
            type="button"
            onClick={() => setDriveOpen((o) => !o)}
            aria-expanded={driveOpen}
            className="flex h-12 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
          >
            <FolderDown className="size-5 text-emerald-600" aria-hidden /> Lấy ảnh từ Drive
          </button>
        </div>
      )}

      {canManage && driveOpen && (
        <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50/50 p-3">
          <form action={driveAction} className="space-y-2">
            <input type="hidden" name="entity" value={entity} />
            <input type="hidden" name="entityId" value={entityId} />
            <label htmlFor={`drive-links-${entityId}`} className="block text-sm font-medium text-slate-700">
              Dán link thư mục Google Drive (hoặc nhiều link ảnh, mỗi dòng 1 link)
            </label>
            <textarea
              id={`drive-links-${entityId}`}
              name="links"
              rows={3}
              required
              value={links}
              onChange={(e) => setLinks(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
              className="block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm shadow-sm focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/30"
            />
            <p className="text-xs text-slate-500">
              Thư mục phải được chia sẻ “Bất kỳ ai có đường liên kết”. Ảnh hiển thị trực tiếp từ Drive (không tốn dung lượng app), tối đa 60 ảnh/lần.
            </p>
            <FormMessage state={driveState} />
            <button
              type="submit"
              disabled={drivePending}
              className="inline-flex h-11 w-full items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 text-sm font-semibold text-white shadow-sm hover:bg-emerald-700 disabled:opacity-50 sm:w-auto"
            >
              {drivePending ? <Loader2 className="size-4 animate-spin" aria-hidden /> : <FolderDown className="size-4" aria-hidden />}
              {drivePending ? "Đang lấy ảnh…" : "Nhập ảnh"}
            </button>
          </form>
          {folderUrl && (
            <form action={syncAction} className="flex flex-wrap items-center gap-2 border-t border-emerald-200 pt-3">
              <input type="hidden" name="entity" value={entity} />
              <input type="hidden" name="entityId" value={entityId} />
              <button
                type="submit"
                disabled={syncPending}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50"
              >
                <RefreshCw className={cn("size-4", syncPending && "animate-spin")} aria-hidden /> Đồng bộ lại từ Drive
              </button>
              <a href={folderUrl} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-sm text-brand-700 hover:underline">
                Mở thư mục <ExternalLink className="size-3.5" aria-hidden />
              </a>
              <p className="w-full text-xs text-slate-500">Chỉ thêm ảnh mới trong thư mục, không xóa ảnh cũ.</p>
            </form>
          )}
        </div>
      )}
      <FormMessage state={driveOpen ? null : driveState} />
      <FormMessage state={syncState} />

      {index !== null && photos[index] && (
        <Lightbox photos={photos} index={index} onIndex={setIndex} onClose={() => setIndex(null)} />
      )}
    </div>
  );
}

/** Xem toàn màn hình: vuốt trái/phải (điện thoại), phím ←/→, Esc để đóng. */
function Lightbox({ photos, index, onIndex, onClose }: { photos: ClientPhoto[]; index: number; onIndex: (i: number) => void; onClose: () => void }) {
  const touchX = useRef<number | null>(null);
  const n = photos.length;
  const go = (d: number) => onIndex((index + d + n) % n);
  const current = photos[index];

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowRight") onIndex((index + 1) % n);
      else if (e.key === "ArrowLeft") onIndex((index - 1 + n) % n);
    };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [index, n, onClose, onIndex]);

  return (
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
        <span className="min-w-0 flex-1 truncate">{current.caption ?? (index === 0 ? "Ảnh bìa" : "")}</span>
        <button type="button" onClick={onClose} className="grid size-11 place-items-center rounded-full hover:bg-white/10" aria-label="Đóng">
          <X className="size-6" />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2 pb-6" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
        <SafeImg key={current.id} src={current.url} alt={current.caption ?? `Ảnh ${index + 1}`} eager className="max-h-full max-w-full select-none rounded object-contain" />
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
  );
}
