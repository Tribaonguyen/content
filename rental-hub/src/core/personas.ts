/**
 * PERSONA — mỗi vai trò thấy MỘT bộ menu gọn, đúng việc của mình (≤ 5 mục chính).
 * Quyền thật vẫn do permissions.ts + scope.ts quyết định; file này chỉ quyết định HIỂN THỊ menu & trang chủ.
 *  - tabs: mục chính (thanh dưới trên điện thoại + đầu sidebar). Mục nào user không có quyền sẽ tự ẩn.
 *  - showMore: có hiện nhóm "Thêm" chứa các mục menu còn lại (theo quyền) hay không.
 *  - home: trang mở ra sau đăng nhập ("/" = trang tổng quan theo vai).
 * File thuần — dùng được ở test.
 */
import type { Role } from "@/db/schema/core";
import type { IconName } from "@/components/icons";

export type PersonaTab = { href: string; label: string; icon: IconName };
export type Persona = {
  title: string; // tên vai hiển thị ở đầu trang chủ
  focus: string; // 1 dòng: vai này quan tâm gì
  home: string;
  tabs: PersonaTab[];
  showMore: boolean;
};

const T = {
  home: { href: "/", label: "Tổng quan", icon: "dashboard" },
  rooms: { href: "/buildings", label: "Phòng", icon: "room" },
  bills: { href: "/billing", label: "Hóa đơn", icon: "invoice" },
  readings: { href: "/billing/readings", label: "Ghi số", icon: "meter" },
  debts: { href: "/invoices", label: "Công nợ", icon: "wallet" },
  issues: { href: "/logbook", label: "Sự cố", icon: "wrench" },
  tenants: { href: "/tenants", label: "Khách thuê", icon: "users" },
  board: { href: "/sales/board", label: "Phòng trống", icon: "store" },
  leads: { href: "/sales", label: "Khách", icon: "handshake" },
  viewings: { href: "/sales/viewings", label: "Lịch xem", icon: "clipboard" },
  commission: { href: "/sales/deals", label: "Hoa hồng", icon: "wallet" },
  invest: { href: "/investment", label: "Dự án", icon: "trending" },
  cashflow: { href: "/investment/cashflow", label: "Dòng tiền", icon: "chart" },
  market: { href: "/market", label: "Thị trường", icon: "target" },
  sales: { href: "/sales/board", label: "Sale", icon: "handshake" },
} satisfies Record<string, PersonaTab>;

export const PERSONAS: Record<Role, Persona> = {
  admin: {
    title: "Quản trị", focus: "Toàn cảnh: vận hành, sale, đầu tư, tài khoản",
    home: "/", tabs: [T.home, T.rooms, T.bills, T.sales, T.invest], showMore: true,
  },
  manager: {
    title: "Quản lý tòa", focus: "Vận hành tòa & điều phối đội sale",
    home: "/", tabs: [T.home, T.rooms, T.bills, T.issues, T.sales], showMore: true,
  },
  owner: {
    title: "Chủ nhà", focus: "Phòng trống · hư hỏng · khách vào · bill hàng tháng",
    home: "/", tabs: [T.home, T.rooms, T.bills, T.issues, T.tenants], showMore: false,
  },
  sales: {
    title: "Sale", focus: "Phòng trống ở đâu · giá · chính sách hoa hồng",
    home: "/sales/board", tabs: [T.board, T.leads, T.viewings, T.commission], showMore: false,
  },
  investor: {
    title: "Nhà đầu tư", focus: "Chi phí đầu tư · hoàn vốn · dòng tiền",
    home: "/investment", tabs: [T.invest, T.cashflow, T.market], showMore: false,
  },
  accountant: {
    title: "Kế toán", focus: "Lập bill · thu tiền · công nợ",
    home: "/", tabs: [T.home, T.bills, T.debts, T.tenants], showMore: true,
  },
  technician: {
    title: "Kỹ thuật", focus: "Sự cố cần sửa · ghi chỉ số",
    home: "/logbook", tabs: [T.issues, T.readings, T.rooms], showMore: false,
  },
};

type NavLike = { href: string; label: string; icon: IconName };

/**
 * Ghép menu cho user: tabs của persona (chỉ giữ mục user truy cập được) + nhóm "Thêm" (các mục còn lại).
 * `allowed`: danh sách mục menu user có quyền (từ registry). `canOpen(href)`: tab không nằm trong registry
 * (vd /sales/board) vẫn hiện nếu tiền tố của nó có trong allowed.
 */
export function personaNav(role: Role, allowed: NavLike[]) {
  const p = PERSONAS[role];
  const allowedHref = new Set(allowed.map((a) => a.href));
  const canOpen = (href: string) =>
    href === "/" || allowedHref.has(href) || allowed.some((a) => a.href !== "/" && href.startsWith(a.href + "/"));
  const tabs = p.tabs.filter((t) => canOpen(t.href));
  const tabHrefs = new Set(tabs.map((t) => t.href));
  const more = p.showMore ? allowed.filter((a) => !tabHrefs.has(a.href)) : [];
  return { tabs, more };
}
