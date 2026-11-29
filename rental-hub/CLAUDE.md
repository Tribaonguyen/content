# RentalHub — Luật dự án (đọc trước khi viết bất kỳ dòng code nào)

Nền tảng quản lý phòng trọ · CHDV · BĐS cho thuê cho NHIỀU chủ đầu tư (CĐT). Kiến trúc: **nền tảng lõi + module ghép**.
Giao diện tiếng Việt, mobile-first (dùng trên điện thoại & máy tính), người dùng: quản lý tòa, kế toán, kỹ thuật, sales, CĐT.

## Công nghệ
- Next.js **16.2.3** App Router + React 19 + TypeScript strict + Tailwind v4. **Next 16 khác bản cũ** — đọc `node_modules/next/dist/docs/` khi nghi ngờ:
  - `params`, `searchParams`, `cookies()`, `headers()` đều **async** (phải `await`). Dùng type toàn cục `PageProps<"/route/[id]">`, `LayoutProps`, `RouteContext<"/api/x/[id]">` (sinh bởi `npx next typegen`).
  - `middleware` đã đổi tên thành `proxy` (src/proxy.ts). `revalidateTag` cần 2 tham số. Có `refresh()`, `updateTag()` trong next/cache.
- CSDL: **Drizzle ORM** trên PostgreSQL. Có `DATABASE_URL` → Postgres thật (postgres-js, Vercel/Neon); không có → **PGlite** nhúng (data/pglite). Migration + seed demo chạy lúc build (`vercel-build`).
- Validate: **zod v4**. Icon: **lucide-react**. Test: **vitest**.

## Cấu trúc
```
src/
  db/schema/        core.ts · customers.ts · billing.ts · logbook.ts · sources.ts · sales.ts · investment.ts   ← CHỈ LEAD SỬA
  db/index.ts       getDb() (server-only)      db/client.ts (dùng cho script/test)
  core/             auth/session.ts (requireUser, can, assertCan, requirePermission)
                    scope.ts (accessibleBuildingIds, scopeFilter, assertBuildingAccess, assertRoomAccess)
                    permissions.ts (ma trận quyền) · labels.ts (nhãn tiếng Việt + màu) · format.ts (tiền, ngày, kỳ)
                    activity.ts (logActivity) · audit.ts (writeAudit) · room-status.ts (setRoomStatus)
                    storage.ts (saveAttachment, attachmentUrl) · action.ts (ActionResult, toActionError, formToObject)
                    modules.ts (hợp đồng module) · errors.ts · config.ts
                    inventory.ts (searchInventory, getInventoryItem, getInventoryItemsByRefs) + inventory-logic.ts (InventoryItem, bộ lọc, foldVietnamese, normalizeDistrict)
                    market.ts (marketStats, suggestRent, loadMarketPoints) + market-logic.ts (percentile, aggregateMarket)
  components/ui/    Button, ButtonLink, Card, CardHeader, CardBody, Badge, LabelBadge, Input, Select, Textarea, Field,
                    FormGrid, Checkbox, Table/THead/TBody/TR/TH/TD, PageHeader (primaryAction, moreActions), EmptyState, StatCard, TabLinks, InfoList,
                    BigStat, ProgressBar, RoomStatusChip, StatusDot, ROOM_STATUS_UI (màu trạng thái thống nhất), (client) ActionMenu (nút ⋯), BottomSheet
                    (client) SubmitButton, FormMessage + fieldError         ← CHỈ LEAD SỬA
  modules/<id>/     manifest.ts · queries.ts · actions.ts · logic.ts · components/ · *.test.ts   ← MODULE SỞ HỮU
  modules/registry.ts                                                        ← CHỈ LEAD SỬA
  app/(app)/...     route của từng module (xem bảng dưới)
```

## Bảng route (cố định — link chéo giữa module dùng đúng các URL này)
| Module | Route |
|---|---|
| properties | `/buildings` · `/buildings/new` · `/buildings/[id]` · `/buildings/[id]/edit` · `/buildings/[id]/rooms/new` · `/rooms/[id]` · `/rooms/[id]/edit` |
| customers | `/tenants` · `/tenants/new` · `/tenants/[id]` · `/tenants/[id]/edit` · `/contracts` · `/contracts/new?roomId=` · `/contracts/[id]` · `/contracts/[id]/checkout` |
| billing | `/billing?buildingId=&period=` · `/billing/services?buildingId=` · `/billing/readings?buildingId=&period=` · `/invoices?buildingId=&period=&status=` · `/invoices/[id]` · `/print/invoices/[id]` (trang in, ngoài khung app: `src/app/print/invoices/[id]/page.tsx`) · `/api/invoices/export?buildingId=&period=` |
| logbook | `/logbook?buildingId=&roomId=&category=&status=` · `/logbook/new?buildingId=&roomId=` · `/logbook/[id]` |
| settings | `/settings` · `/settings/investors` · `/settings/investors/new` · `/settings/investors/[id]` · `/settings/users` · `/settings/users/new` · `/settings/users/[id]` · `/settings/audit` |
| sources | `/sources` · `/sources/partners/new` · `/sources/partners/[id]` · `/sources/import?partnerId=` · `/sources/import/[batchId]` · `/sources/listings/[id]` · `/market` |
| sales | `/sales/board` (Bảng hàng — trang chủ của sale) · `/sales/board/[buildingId]` · `/sales/board/[buildingId]/policy` · `/sales/board/nguon/[partnerId]?a=` · `/sales` · `/sales/inventory` · `/sales/inventory/[kind]/[id]` (kind = room \| listing) · `/sales/leads` · `/sales/leads/new` · `/sales/leads/[id]` · `/sales/viewings` · `/sales/deals` · **`/s/[token]`** (trang CÔNG KHAI gửi khách, ngoài khung app: `src/app/s/[token]/page.tsx`, proxy cho qua) |
| media | khối ảnh qua roomSections/buildingSections · `/api/files/[id]` · `/s/[token]/photo/[id]` (ảnh công khai theo token) · API dùng chung `modules/media/public-api.ts` |
| investment | `/investment` · `/investment/cashflow` · `/investment/new` · `/investment/[id]` · `/investment/[id]/edit` · `/print/investment/[id]` (hồ sơ in/PDF, ngoài khung app) |

## Hợp đồng module (plugin)
Mỗi module khai báo `src/modules/<id>/manifest.ts` (type `ModuleManifest` trong `core/modules.ts`):
- `nav` — mục menu (lọc theo permission).
- `roomSections` — khối hiển thị trên `/rooms/[id]`, nhận `{ roomId, buildingId, user }`.
- `buildingSections` — khối trên `/buildings/[id]`, nhận `{ buildingId, user }`.
- `dashboardWidgets` — khối trên `/`, nhận `{ user }`.
Component là **async Server Component**, tự query dữ liệu, tự kiểm tra phạm vi. Trang chủ/trang phòng/trang tòa tự ghép theo `order`.

## LUẬT BẮT BUỘC (vi phạm = bug bảo mật)
1. **Phân quyền 2 lớp cho MỌI truy vấn & thao tác:**
   - Quyền thao tác: `assertCan(user, "invoice.manage")` / `requirePermission(...)` trong page.
   - Phạm vi dữ liệu: mọi SELECT dữ liệu nghiệp vụ phải lọc `await scopeFilter(user, table.buildingId)`;
     mọi thao tác theo id phải `assertBuildingAccess`/`assertRoomAccess` TRƯỚC khi đọc/ghi. Id lạ ngoài phạm vi → `notFound()`.
   - Dữ liệu nhạy cảm (SĐT, CCCD, địa chỉ thường trú khách) chỉ hiện khi `can(user, "tenant.view_sensitive")`; ngược lại che (vd `0900•••123`).
2. **Tiền** = số nguyên VND (`bigint mode number`). Không float cho tiền; làm tròn `Math.round`. Hiển thị bằng `formatVND`. Ô nhập tiền chấp nhận "4tr1", "4.100.000" qua `parseMoney`.
3. **Không DELETE dữ liệu nghiệp vụ.** Dùng `archivedAt`/`status`. Hóa đơn đã phát hành không sửa — chỉ hủy (void + lý do) rồi lập lại. Phiếu thu sai → phiếu điều chỉnh.
4. **Thao tác tiền / hợp đồng / cọc** phải ghi `writeAudit(...)` và chạy trong `db.transaction(async (tx) => ...)` khi đụng nhiều bảng.
5. **Sự kiện đáng nhớ** (nhận phòng, trả phòng, phát hành hóa đơn, thu tiền) ghi `logActivity(...)` để hiện trong Nhật ký.
6. Đổi trạng thái phòng **chỉ qua** `setRoomStatus(...)`.
7. Không sửa file "CHỈ LEAD SỬA". Cần thêm cột/bảng/quyền/component dùng chung → ghi vào báo cáo cuối, lead sẽ thêm.
   Component riêng của module đặt trong `src/modules/<id>/components/`.
8. Không commit secret. Không thêm dependency mới khi chưa cần thiết (nếu cần, nêu trong báo cáo).

## Mẫu code chuẩn
**Query (server-only):**
```ts
import "server-only";
export async function listInvoices(user: SessionUser, f: { buildingId?: string; period?: string }) {
  const db = await getDb();
  return db.select().from(invoices).where(and(await scopeFilter(user, invoices.buildingId),
    f.buildingId ? eq(invoices.buildingId, f.buildingId) : undefined));
}
```
**Server Action** (dùng với `useActionState`) — `redirect()` phải nằm NGOÀI try/catch:
```ts
"use server";
export async function createX(_prev: ActionResult, fd: FormData): Promise<ActionResult> {
  const user = await requireUser();
  let id: string;
  try {
    assertCan(user, "x.manage");
    const input = schema.parse(formToObject(fd));
    await assertBuildingAccess(user, input.buildingId);
    id = await createXService(user, input);         // logic nghiệp vụ tách riêng để test được
  } catch (e) { return toActionError(e); }
  revalidatePath("/", "layout");
  redirect(`/x/${id}`);
}
```
**Page:** `export default async function Page(props: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> }) { const user = await requirePermission("room.view"); const { id } = await props.params; ... }`
(Khai báo kiểu props thủ công như trên — KHÔNG dùng `PageProps<...>` cho route mới vì cần chạy `next typegen`, dễ xung đột khi nhiều người làm song song. Route handler: `ctx: { params: Promise<{ id: string }> }`.)
**Form client:** `"use client"` + `useActionState(action, null)` + `<FormMessage state={state}/>` + `<SubmitButton>` + `fieldError(state, "name")`.

## Nghiệp vụ hóa đơn (quy ước)
- Kỳ hóa đơn `period = "YYYY-MM"` = tiền phòng tháng đó + dịch vụ dùng trong tháng đó (chỉ số chốt cuối tháng).
- Phát hành ngày đầu tháng kế tiếp; hạn thanh toán = ngày `buildings.dueDay` của tháng kế tiếp.
- Vào/ra giữa tháng & `buildings.prorateRent = true` → tiền phòng tính theo ngày: `round(rent × số ngày ở / số ngày trong tháng)`.
- Dịch vụ theo HĐ nằm ở `contract_services` (tạo sẵn từ `services` của tòa khi lập HĐ; `unitPrice` null = dùng giá tòa).
- `contract_services.quantity = 0` nghĩa là dịch vụ đã **tắt** cho HĐ đó (kể cả điện/nước theo đồng hồ) — không tính tiền, không đòi chỉ số.

## Quy ước liên module khác
- Mốc xử lý sự cố (bắt đầu/hoàn tất/mở lại/thêm ảnh) được ghi thành dòng con trong `logbook_entries` với `refType = "logbook_entry"`, `refId` = id nhật ký gốc, `isSystem = true`. Module khác đọc nhật ký phải loại các dòng này.
- Lỗi Postgres bị Drizzle bọc trong `cause` → dùng `pgErrorCode(err)` (core/action.ts) để lấy mã (vd `23505` = trùng).
- Kiểm tra quyền theo CĐT: `canAccessInvestor(user, investorId)` (core/scope.ts).
- Người dùng tự đổi mật khẩu: `/account`. Tài khoản do admin CẤP (không có tự đăng ký); tạo/đặt lại mật khẩu → `mustChangePassword = true` → `requireUser()` chuyển hướng mọi trang/action về `/login/change-password` cho tới khi đổi.
- **Vai trò & menu:** `core/personas.ts` quyết định menu (≤5 tab) và trang chủ theo vai: owner = Chủ nhà, investor = Nhà đầu tư, sales, admin, manager, accountant, technician. Quyền thật vẫn ở `permissions.ts`.
- **Ảnh:** luôn qua module media (`public-api.ts`); ảnh tải lên lưu trong CSDL (bytea, đã nén ở trình duyệt ≤1,5MB), ảnh Drive lưu link. Vercel giới hạn ~4,5MB/yêu cầu → upload từng ảnh.
- **Mặt hàng bán** = phòng nội bộ (`rooms`) hoặc tin nguồn ngoài (`external_listings`): luôn đi qua `InventoryItem` (core/inventory). `itemType`/`kind` = `"room" | "listing"`.
- **Không bao giờ** đưa `addressFull`, `floorPrice`, `contactNote`, `salesNote`, `commission*` ra trang công khai `/s/[token]` — chỉ `addressApprox`, giá, diện tích, đặc điểm, ảnh.
- Phòng nội bộ trong kho bán chỉ gồm tòa `allowDistribution = true`, phòng `vacant`/`notice`, trong PHẠM VI của user.
- Giá thị trường: "closed" = giá chốt HĐ thật; "asking" = giá rao. Nhóm < 3 mẫu giá chốt bị ẩn với người không phải admin.
- **Trong `db.transaction(async (tx) => …)` chỉ dùng `tx`.** Gọi `getDb()` (kể cả gián tiếp qua `canAccessBuilding`, `logActivity` không truyền `tx`…) bên trong transaction sẽ TREO với PGlite (1 kết nối). Kiểm tra quyền/phạm vi TRƯỚC khi mở transaction; hàm phụ nhận `tx` làm tham số.

## Kiểm thử & chạy
- Logic thuần → `logic.ts` + `logic.test.ts`. Truy vấn/nghiệp vụ có CSDL → test tích hợp:
  `const db = await setupTestDb(); const u = await userByEmail(DEMO.managerAP);` (`src/test/db.ts`, CSDL trong bộ nhớ + dữ liệu demo).
- Lệnh kiểm tra (an toàn khi nhiều người chạy song song): `npx tsc --noEmit --incremental false` · `npx vitest run src/modules/<id>` · `npx eslint src/modules/<id> src/app/(app)/<route>`.
- Chạy app: `npm run db:reset && npm run db:seed && npm run dev` (cổng 3100). Tài khoản demo: xem trang /login, mật khẩu `demo1234`.
