import type { Metadata } from "next";
import { connection } from "next/server";
import { CalendarClock, Home, ImageIcon, MapPin, MessageCircle, Phone, Ruler, Wallet, Clock3 } from "lucide-react";
import { buttonClass } from "@/components/ui/Button";
import { cn } from "@/components/ui/cn";
import { APP_NAME } from "@/core/config";
import { formatDate, formatNumber, formatVND, todayISO } from "@/core/format";
import { PROPERTY_TYPES, ROOM_TYPES } from "@/core/labels";
import { getPublicCollection } from "@/modules/sales/service";
import { describeFeatures, zaloLink } from "@/modules/sales/logic";
import { PublicBookingForm } from "@/modules/sales/components/PublicBookingForm";

export const metadata: Metadata = {
  title: "Phòng gửi bạn",
  robots: { index: false, follow: false },
};

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-dvh bg-gradient-to-b from-brand-50 via-slate-50 to-slate-50">
      <div className="mx-auto max-w-xl px-4 pb-12 pt-5">{children}</div>
      <p className="pb-6 text-center text-xs text-slate-400">{APP_NAME} · Thông tin chỉ dành cho người nhận link</p>
    </div>
  );
}

function ContactButtons({ phone, compact }: { phone: string | null; compact?: boolean }) {
  if (!phone) return null;
  const zalo = zaloLink(phone);
  return (
    <div className={cn("grid grid-cols-2 gap-2", compact && "max-w-xs")}>
      <a href={`tel:${phone}`} className={buttonClass("secondary", compact ? "md" : "lg", "w-full")}><Phone className="size-4" /> Gọi</a>
      {zalo && <a href={zalo} target="_blank" rel="noreferrer" className={buttonClass("secondary", compact ? "md" : "lg", "w-full border-blue-300 text-blue-700")}><MessageCircle className="size-4" /> Zalo</a>}
    </div>
  );
}

/** Trang CÔNG KHAI gửi khách (không đăng nhập). Dữ liệu phòng chỉ đi qua toPublicItem() trong getPublicCollection(). */
export default async function PublicSharePage(props: { params: Promise<{ token: string }> }) {
  await connection(); // luôn render theo request (đếm lượt xem, kiểm tra hết hạn)
  const { token } = await props.params;
  const data = await getPublicCollection(token, { countView: true });
  const today = todayISO();

  if (data.status === "not_found") {
    return (
      <Shell>
        <div className="mt-16 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
          <Home className="mx-auto size-10 text-slate-300" />
          <h1 className="mt-3 text-lg font-semibold text-slate-900">Link không tồn tại</h1>
          <p className="mt-1 text-sm text-slate-500">Bạn kiểm tra lại đường link, hoặc nhắn nhân viên tư vấn để nhận link mới nhé.</p>
        </div>
      </Shell>
    );
  }

  if (data.status === "expired") {
    return (
      <Shell>
        <div className="mt-16 rounded-2xl bg-white p-6 text-center shadow-sm ring-1 ring-slate-200">
          <Clock3 className="mx-auto size-10 text-amber-400" />
          <h1 className="mt-3 text-lg font-semibold text-slate-900">Danh sách phòng này đã hết hạn</h1>
          <p className="mt-1 text-sm text-slate-500">
            Phòng cho thuê thay đổi rất nhanh nên link chỉ có hiệu lực 14 ngày. Liên hệ <b>{data.salesName}</b> để nhận danh sách phòng trống mới nhất nhé!
          </p>
          <div className="mt-4 flex justify-center"><ContactButtons phone={data.salesPhone} compact /></div>
        </div>
      </Shell>
    );
  }

  const available = data.items.filter((x) => !x.unavailable).length;
  return (
    <Shell>
      <header className="mb-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wider text-brand-700">{APP_NAME}</p>
        <h1 className="text-2xl font-bold leading-tight text-slate-900">{data.title}</h1>
        <p className="text-sm text-slate-500">{available} phòng đang trống · cập nhật đến {formatDate(data.expiresAt)}</p>
        <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-brand-600 text-base font-bold text-white">
              {data.sales.name.trim().split(/\s+/).slice(-1)[0]?.[0] ?? "S"}
            </span>
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{data.sales.name}</p>
              <p className="text-xs text-slate-500">Nhân viên tư vấn{data.sales.phone ? ` · ${data.sales.phone}` : ""}</p>
            </div>
          </div>
          {data.message && <p className="mt-3 whitespace-pre-line rounded-xl bg-brand-50 p-3 text-sm text-slate-800">{data.message}</p>}
          <div className="mt-3"><ContactButtons phone={data.sales.phone} /></div>
        </div>
      </header>

      {data.items.length === 0 ? (
        <div className="rounded-2xl bg-white p-6 text-center text-sm text-slate-500 shadow-sm ring-1 ring-slate-200">Các phòng trong danh sách đã được cho thuê. Liên hệ tư vấn để nhận phòng mới nhé!</div>
      ) : (
        <ul className="space-y-4">
          {data.items.map(({ item, unavailable }, idx) => {
            const features = describeFeatures(item.features);
            const soon = item.availableFrom && item.availableFrom > today;
            return (
              <li key={item.ref} className={cn("overflow-hidden rounded-2xl bg-white shadow-sm ring-1 ring-slate-200", unavailable && "opacity-70")}>
                <div className="flex items-center justify-between gap-2 bg-slate-900 px-4 py-2 text-xs text-slate-200">
                  <span className="font-medium">Phòng {idx + 1} · {ROOM_TYPES[item.roomType] ?? item.roomType}</span>
                  <span>{PROPERTY_TYPES[item.propertyType] ?? item.propertyType}</span>
                </div>
                <div className="space-y-3 p-4">
                  <div className="flex flex-wrap items-end justify-between gap-2">
                    <p className="text-2xl font-bold tabular-nums text-brand-700">{formatVND(item.price)}<span className="text-sm font-normal text-slate-500">/tháng</span></p>
                    {unavailable
                      ? <span className="rounded-full bg-slate-200 px-2.5 py-1 text-xs font-semibold text-slate-600">Đã có người đặt</span>
                      : <span className={cn("rounded-full px-2.5 py-1 text-xs font-semibold", soon ? "bg-orange-50 text-orange-700" : "bg-emerald-50 text-emerald-700")}>
                          {soon ? `Trống từ ${formatDate(item.availableFrom)}` : "Trống ngay"}
                        </span>}
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-sm text-slate-700">
                    {item.areaM2 != null && <p className="inline-flex items-center gap-1.5"><Ruler className="size-4 text-slate-400" />{formatNumber(item.areaM2)} m²</p>}
                    {item.depositAmount != null && <p className="inline-flex items-center gap-1.5"><Wallet className="size-4 text-slate-400" />Cọc {formatVND(item.depositAmount)}</p>}
                    {item.addressApprox && <p className="col-span-2 inline-flex items-center gap-1.5"><MapPin className="size-4 text-slate-400" />{item.addressApprox}</p>}
                    {soon && <p className="col-span-2 inline-flex items-center gap-1.5"><CalendarClock className="size-4 text-slate-400" />Dọn vào được từ {formatDate(item.availableFrom)}</p>}
                  </div>
                  {features.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {features.map((f) => <span key={f} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs text-slate-700">{f}</span>)}
                    </div>
                  )}
                  {item.serviceFeeNote && <p className="rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600"><b>Phí dịch vụ:</b> {item.serviceFeeNote}</p>}
                  {item.photosUrl && (
                    <a href={item.photosUrl} target="_blank" rel="noreferrer nofollow" className={buttonClass("secondary", "md", "w-full")}>
                      <ImageIcon className="size-4" /> Xem ảnh phòng
                    </a>
                  )}
                  <PublicBookingForm token={token} itemRef={item.ref} disabled={unavailable} />
                </div>
              </li>
            );
          })}
        </ul>
      )}
      <p className="mt-6 text-center text-xs text-slate-500">Địa chỉ chính xác sẽ được gửi khi bạn hẹn xem phòng.</p>
    </Shell>
  );
}
