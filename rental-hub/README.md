# RentalHub — Nền tảng quản lý phòng trọ · CHDV · BĐS cho thuê

Web app dùng trên **điện thoại và máy tính** (cài được lên màn hình chính như app), cho **nhiều chủ đầu tư** và nhiều vai trò nhân sự cùng làm việc trên một nguồn dữ liệu.

## Chạy thử trên máy

```bash
cd rental-hub
npm install
npm run db:reset && npm run db:seed   # tạo CSDL demo (data/pglite)
npm run dev                            # http://localhost:3100
```

Tài khoản demo (mật khẩu `demo1234`):

| Email | Vai trò | Thấy dữ liệu |
|---|---|---|
| admin@demo.vn | Quản trị hệ thống | Tất cả |
| quanly.anphat@demo.vn | Quản lý tòa nhà | CĐT An Phát (GV01, BT01) |
| quanly.binhminh@demo.vn | Quản lý tòa nhà | Tòa TD01 |
| ketoan@demo.vn | Kế toán | Cả 2 CĐT |
| kythuat@demo.vn | Kỹ thuật | CĐT An Phát |
| sales@demo.vn | Sales | Cả 2 CĐT (chỉ xem phòng) |
| cdt.anphat@demo.vn | Chủ đầu tư | Chỉ tài sản An Phát, chỉ xem |
| cdt.binhminh@demo.vn | Chủ đầu tư | Chỉ tài sản Bình Minh, chỉ xem |

## Kiến trúc: nền tảng + module ghép

| Module | Chức năng |
|---|---|
| `properties` — Tòa nhà & Phòng | Danh mục tòa, sơ đồ phòng theo trạng thái, hồ sơ phòng, tạo phòng hàng loạt |
| `customers` — Khách hàng & Hợp đồng | Hồ sơ khách (che SĐT/CCCD theo quyền), hợp đồng, nhận phòng, báo trả, trả phòng & quyết toán cọc |
| `billing` — Chỉ số & Hóa đơn | Bảng giá dịch vụ, ghi chỉ số điện nước, lập/phát hành hóa đơn, in hóa đơn có VietQR, thu tiền, xuất Excel |
| `logbook` — Nhật ký | Sự cố, bảo trì, kiểm tra, PCCC có ảnh hiện trường; nhật ký tự động từ các module |
| `settings` — Quản trị | Chủ đầu tư, người dùng, vai trò, phạm vi dữ liệu, nhật ký kiểm toán |

Mỗi module khai báo `manifest.ts` (menu + các khối gắn vào trang phòng / trang tòa / trang tổng quan). Thêm module mới không phải sửa module cũ. Luật kỹ thuật chi tiết: [CLAUDE.md](./CLAUDE.md).

## Phân quyền 2 lớp
1. **Vai trò → quyền thao tác** (`src/core/permissions.ts`).
2. **Phạm vi dữ liệu → thấy chủ đầu tư/tòa nào** (`src/core/scope.ts`). Mọi truy vấn đều lọc theo phạm vi.

## Lên mạng
Xem **[DEPLOY.md](./DEPLOY.md)** — Vercel + Neon Postgres, ~10 phút, miễn phí.
- CSDL: có `DATABASE_URL` → tự dùng PostgreSQL thật; không có → PGlite nhúng (`src/db/client.ts`).
- Ảnh: đổi ổ đĩa → object storage trong `src/core/storage.ts`.
- Tắt danh sách tài khoản demo: `NEXT_PUBLIC_DEMO_MODE=false`.

## Kiểm thử
`npm test` (vitest, CSDL Postgres trong bộ nhớ + dữ liệu demo) · `npm run typecheck` · `npm run lint`
