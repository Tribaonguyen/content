/**
 * Nhãn tiếng Việt + màu cho các giá trị enum. Dùng chung toàn hệ thống — KHÔNG tự định nghĩa lại trong module.
 */
import type { RoomStatus, Role } from "@/db/schema/core";
import type { ContractStatus } from "@/db/schema/customers";
import type { InvoiceStatus, ServiceKind } from "@/db/schema/billing";
import type { LogCategory, LogSeverity, LogStatus } from "@/db/schema/logbook";

export type Tone = "gray" | "green" | "blue" | "amber" | "orange" | "red" | "purple" | "teal";

export const ROOM_STATUS: Record<RoomStatus, { label: string; tone: Tone }> = {
  vacant: { label: "Trống", tone: "green" },
  reserved: { label: "Đã cọc / giữ chỗ", tone: "amber" },
  occupied: { label: "Đang ở", tone: "blue" },
  notice: { label: "Sắp trống", tone: "orange" },
  maintenance: { label: "Bảo trì", tone: "gray" },
};

export const ROOM_TYPES: Record<string, string> = {
  studio: "Studio",
  "1pn": "1 phòng ngủ",
  "2pn": "2 phòng ngủ",
  duplex: "Duplex",
  gac_lung: "Gác lửng",
  phong_tro: "Phòng trọ",
  sleepbox: "Sleepbox / KTX",
  mat_bang: "Mặt bằng",
  nguyen_can: "Nhà nguyên căn",
};

export const PROPERTY_TYPES: Record<string, string> = {
  chdv: "Căn hộ dịch vụ",
  nha_tro: "Nhà trọ",
  nha_nguyen_can: "Nhà nguyên căn",
  mat_bang: "Mặt bằng",
  van_phong: "Văn phòng",
};

/** Đặc điểm phòng (rooms.features) — key → nhãn + giá trị cho phép */
export const ROOM_FEATURES = {
  window: { label: "Cửa sổ", options: { troi: "Cửa sổ trời", gieng_troi: "Giếng trời", khong: "Không cửa sổ" } },
  balcony: { label: "Ban công", options: { co: "Có", khong: "Không" } },
  furniture: { label: "Nội thất", options: { full: "Full nội thất", co_ban: "Cơ bản", trong: "Trống" } },
  kitchen: { label: "Bếp", options: { rieng: "Bếp riêng", chung: "Bếp chung", khong: "Không" } },
  washer: { label: "Máy giặt", options: { rieng: "Riêng", chung: "Chung", khong: "Không" } },
  pet: { label: "Thú cưng", options: { co: "Cho phép", khong: "Không" } },
  ev: { label: "Xe điện", options: { co: "Cho phép", khong: "Không" } },
  foreigner: { label: "Người nước ngoài", options: { co: "Nhận", khong: "Không" } },
  freeHours: { label: "Giờ giấc", options: { tu_do: "Tự do", gio_giac: "Có giờ giấc" } },
} as const;

export const ROLE_TONE: Record<Role, Tone> = {
  admin: "purple", investor: "teal", manager: "blue", accountant: "amber", technician: "orange", sales: "green",
};

export const CONTRACT_STATUS: Record<ContractStatus, { label: string; tone: Tone }> = {
  active: { label: "Đang hiệu lực", tone: "green" },
  ended: { label: "Đã thanh lý", tone: "gray" },
  cancelled: { label: "Đã hủy", tone: "red" },
};

export const DEPOSIT_STATUS: Record<string, { label: string; tone: Tone }> = {
  held: { label: "Đang giữ cọc", tone: "blue" },
  refunded: { label: "Đã hoàn cọc", tone: "green" },
  partially_refunded: { label: "Hoàn một phần", tone: "amber" },
  forfeited: { label: "Mất cọc", tone: "red" },
};

export const TENANT_SEGMENTS: Record<string, string> = {
  sinh_vien: "Sinh viên",
  di_lam: "Người đi làm",
  cap_doi: "Cặp đôi / vợ chồng trẻ",
  gia_dinh: "Gia đình",
  nuoc_ngoai: "Người nước ngoài",
  ngan_han: "Ngắn hạn / công tác",
  kinh_doanh: "Kinh doanh",
};

export const TEMP_RESIDENCE: Record<string, { label: string; tone: Tone }> = {
  chua_dang_ky: { label: "Chưa đăng ký tạm trú", tone: "red" },
  da_dang_ky: { label: "Đã đăng ký tạm trú", tone: "green" },
  khong_can: { label: "Không cần", tone: "gray" },
};

export const LEAD_SOURCES: Record<string, string> = {
  facebook: "Facebook", zalo: "Zalo", tiktok: "TikTok", website: "Website",
  ctv: "CTV / Môi giới", gioi_thieu: "Giới thiệu", vang_lai: "Vãng lai",
};

export const SERVICE_KIND: Record<ServiceKind, string> = {
  metered: "Theo chỉ số đồng hồ",
  per_person: "Theo số người",
  per_room: "Cố định theo phòng",
  per_unit: "Theo số lượng (xe...)",
};

export const INVOICE_STATUS: Record<InvoiceStatus, { label: string; tone: Tone }> = {
  draft: { label: "Nháp", tone: "gray" },
  issued: { label: "Chưa thu", tone: "orange" },
  partially_paid: { label: "Thu một phần", tone: "amber" },
  paid: { label: "Đã thu đủ", tone: "green" },
  void: { label: "Đã hủy", tone: "red" },
};

export const PAYMENT_METHODS: Record<string, string> = {
  bank: "Chuyển khoản", qr: "Quét QR", cash: "Tiền mặt",
};

export const LOG_CATEGORY: Record<LogCategory, { label: string; tone: Tone }> = {
  note: { label: "Ghi chú", tone: "gray" },
  incident: { label: "Sự cố", tone: "red" },
  maintenance: { label: "Bảo trì / sửa chữa", tone: "orange" },
  inspection: { label: "Kiểm tra định kỳ", tone: "blue" },
  safety: { label: "PCCC / An toàn", tone: "purple" },
  cleaning: { label: "Vệ sinh", tone: "teal" },
  move_in: { label: "Nhận phòng", tone: "green" },
  move_out: { label: "Trả phòng", tone: "amber" },
  payment: { label: "Thu tiền", tone: "green" },
  system: { label: "Hệ thống", tone: "gray" },
};

export const LOG_SEVERITY: Record<LogSeverity, { label: string; tone: Tone }> = {
  low: { label: "Thấp", tone: "gray" },
  normal: { label: "Bình thường", tone: "blue" },
  high: { label: "Cao", tone: "orange" },
  critical: { label: "Khẩn cấp", tone: "red" },
};

export const LOG_STATUS: Record<LogStatus, { label: string; tone: Tone }> = {
  open: { label: "Chưa xử lý", tone: "red" },
  in_progress: { label: "Đang xử lý", tone: "amber" },
  resolved: { label: "Đã xử lý", tone: "green" },
};

/** Danh sách ngân hàng phổ biến (mã BIN cho VietQR). */
export const BANKS: { bin: string; code: string; name: string }[] = [
  { bin: "970436", code: "VCB", name: "Vietcombank" },
  { bin: "970418", code: "BIDV", name: "BIDV" },
  { bin: "970415", code: "ICB", name: "VietinBank" },
  { bin: "970405", code: "VBA", name: "Agribank" },
  { bin: "970407", code: "TCB", name: "Techcombank" },
  { bin: "970422", code: "MB", name: "MB Bank" },
  { bin: "970416", code: "ACB", name: "ACB" },
  { bin: "970432", code: "VPB", name: "VPBank" },
  { bin: "970423", code: "TPB", name: "TPBank" },
  { bin: "970403", code: "STB", name: "Sacombank" },
  { bin: "970437", code: "HDB", name: "HDBank" },
  { bin: "970448", code: "OCB", name: "OCB" },
  { bin: "970441", code: "VIB", name: "VIB" },
  { bin: "970443", code: "SHB", name: "SHB" },
];
