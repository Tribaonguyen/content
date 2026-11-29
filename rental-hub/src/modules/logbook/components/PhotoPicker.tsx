"use client";
import { startTransition, useActionState, useEffect, useRef, useState, type FormEvent } from "react";
import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import { cn } from "@/components/ui/cn";
import type { ActionResult } from "@/core/action";
import { MAX_PHOTOS_PER_UPLOAD, validatePhotos } from "../logic";

export type PickedPhoto = { id: string; file: File; url: string };

const MAX_DIMENSION = 1920;
const JPEG_QUALITY = 0.82;

/**
 * Nén ảnh trên điện thoại trước khi gửi (ảnh camera 4–8MB → ~300–600KB): đỡ tốn 4G, không vượt giới hạn gửi.
 * Không giải mã được (vd HEIC trên Chrome) → giữ nguyên file gốc.
 */
async function compressImage(file: File): Promise<File> {
  if (file.type && !file.type.startsWith("image/")) return file;
  if (file.type === "image/gif" || (file.size < 350 * 1024 && file.type === "image/jpeg")) return file;
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    const scale = Math.min(1, MAX_DIMENSION / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bitmap.width * scale);
    canvas.height = Math.round(bitmap.height * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return file;
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY));
    if (!blob) return file;
    if (blob.size >= file.size && file.type === "image/jpeg") return file;
    const base = file.name.replace(/\.[^.]+$/, "") || "anh-hien-truong";
    return new File([blob], `${base}.jpg`, { type: "image/jpeg", lastModified: file.lastModified });
  } catch {
    return file;
  }
}

let seq = 0;

/** Trạng thái danh sách ảnh đã chọn/chụp (giữ trong state để không mất khi form báo lỗi). */
export function usePhotoPicker() {
  const [photos, setPhotos] = useState<PickedPhoto[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const latest = useRef<PickedPhoto[]>([]);

  useEffect(() => {
    latest.current = photos;
  }, [photos]);
  useEffect(() => () => latest.current.forEach((p) => URL.revokeObjectURL(p.url)), []);

  async function add(list: FileList | null) {
    if (!list || list.length === 0) return;
    const room = Math.max(0, MAX_PHOTOS_PER_UPLOAD - photos.length);
    setError(list.length > room ? `Tối đa ${MAX_PHOTOS_PER_UPLOAD} ảnh mỗi lần gửi.` : null);
    const picked = Array.from(list).slice(0, room);
    if (picked.length === 0) return;
    setBusy(true);
    try {
      const files = await Promise.all(picked.map(compressImage));
      const items = files.map((file) => ({ id: `p${++seq}`, file, url: URL.createObjectURL(file) }));
      setPhotos((prev) => [...prev, ...items]);
    } finally {
      setBusy(false);
    }
  }

  function remove(id: string) {
    setError(null);
    const p = photos.find((x) => x.id === id);
    if (p) URL.revokeObjectURL(p.url);
    setPhotos((prev) => prev.filter((x) => x.id !== id));
  }

  function clear() {
    latest.current.forEach((p) => URL.revokeObjectURL(p.url));
    setPhotos([]);
  }

  return { photos, busy, error, setError, add, remove, clear };
}
export type PhotoPickerState = ReturnType<typeof usePhotoPicker>;

/**
 * Gắn Server Action vào form có ảnh: tự gom ảnh từ state vào FormData (field "photos"),
 * không reset form khi lỗi, xóa ảnh đã chọn khi thành công.
 */
export function usePhotoAction(action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>) {
  const picker = usePhotoPicker();
  const [state, dispatch, pending] = useActionState(async (prev: ActionResult, fd: FormData) => {
    const res = await action(prev, fd);
    if (res?.ok) picker.clear();
    return res;
  }, null);

  function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (pending || picker.busy) return;
    const err = validatePhotos(picker.photos.map((p) => p.file));
    if (err) {
      picker.setError(err);
      return;
    }
    const fd = new FormData(e.currentTarget);
    fd.delete("photos");
    for (const p of picker.photos) fd.append("photos", p.file, p.file.name);
    startTransition(() => dispatch(fd));
  }

  return { state, pending, onSubmit, picker };
}

/** Nút chụp ảnh 1 chạm (mở thẳng camera sau trên điện thoại) + chọn ảnh có sẵn + xem trước. */
export function PhotoPicker({ picker, label = "Ảnh hiện trường", emphasize = false }: { picker: PhotoPickerState; label?: string; emphasize?: boolean }) {
  const full = picker.photos.length >= MAX_PHOTOS_PER_UPLOAD;
  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-sm font-medium text-slate-700">{label}</span>
        <span className="text-xs text-slate-500">{picker.photos.length}/{MAX_PHOTOS_PER_UPLOAD} ảnh</span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <label
          className={cn(
            "flex h-14 cursor-pointer items-center justify-center gap-2 rounded-xl text-base font-semibold shadow-sm transition-colors focus-within:ring-2 focus-within:ring-brand-500",
            emphasize ? "bg-brand-600 text-white hover:bg-brand-700" : "border border-brand-300 bg-brand-50 text-brand-800 hover:bg-brand-100",
            full && "pointer-events-none opacity-50",
          )}
        >
          <Camera className="size-5" aria-hidden /> Chụp ảnh
          <input
            type="file"
            accept="image/*"
            capture="environment"
            className="sr-only"
            disabled={full}
            onChange={(e) => { void picker.add(e.currentTarget.files); e.currentTarget.value = ""; }}
          />
        </label>
        <label
          className={cn(
            "flex h-14 cursor-pointer items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50 focus-within:ring-2 focus-within:ring-brand-500",
            full && "pointer-events-none opacity-50",
          )}
        >
          <ImagePlus className="size-5" aria-hidden /> Chọn ảnh có sẵn
          <input
            type="file"
            accept="image/*"
            multiple
            className="sr-only"
            disabled={full}
            onChange={(e) => { void picker.add(e.currentTarget.files); e.currentTarget.value = ""; }}
          />
        </label>
      </div>

      {(picker.photos.length > 0 || picker.busy) && (
        <ul className="grid grid-cols-4 gap-2 sm:grid-cols-6">
          {picker.photos.map((p, i) => (
            <li key={p.id} className="relative aspect-square overflow-hidden rounded-lg border border-slate-200 bg-slate-100">
              {/* eslint-disable-next-line @next/next/no-img-element -- ảnh xem trước từ blob: URL */}
              <img src={p.url} alt={`Ảnh ${i + 1}`} className="size-full object-cover" />
              <button
                type="button"
                onClick={() => picker.remove(p.id)}
                className="absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-slate-900/70 text-white hover:bg-slate-900"
                aria-label={`Bỏ ảnh ${i + 1}`}
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
          {picker.busy && (
            <li className="grid aspect-square place-items-center rounded-lg border border-dashed border-slate-300 text-slate-400">
              <Loader2 className="size-5 animate-spin" aria-label="Đang xử lý ảnh" />
            </li>
          )}
        </ul>
      )}
      {picker.error ? (
        <p className="text-xs text-red-600" role="alert">{picker.error}</p>
      ) : (
        <p className="text-xs text-slate-500">Ảnh được tự nén trước khi gửi. Bấm “Chụp ảnh” nhiều lần để chụp thêm.</p>
      )}
    </div>
  );
}
