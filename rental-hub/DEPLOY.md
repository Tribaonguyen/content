# Đưa RentalHub lên mạng (Vercel + Neon Postgres) — ~10 phút, miễn phí

Kết quả: link cố định dạng `https://<tên-dự-án>.vercel.app`, dùng trên điện thoại & máy tính.

## Các bước (làm trên trình duyệt, điện thoại cũng được)
1. Vào **vercel.com** → *Sign up / Log in* → chọn **Continue with GitHub** (tài khoản có repo `tribaonguyen/content`).
2. **Add New… → Project** → tìm repo **content** → **Import**.
3. Ở màn hình cấu hình:
   - **Root Directory** → *Edit* → chọn thư mục **`rental-hub`**.
   - Framework: Next.js (tự nhận). Không cần sửa Build Command.
   - Bấm **Deploy**. Lần đầu sẽ **báo lỗi** vì nhánh `main` chưa có thư mục `rental-hub` — bình thường, làm tiếp bước 4.
4. Vào dự án vừa tạo → **Storage** → **Create Database** → chọn **Neon** (Serverless Postgres) → gói **Free** → **Connect** vào dự án (tick cả Production/Preview/Development).
   Vercel tự thêm biến `DATABASE_URL` — không cần copy mật khẩu gì.
5. **Settings → Environments → Production → Branch Tracking** (hoặc **Settings → Git → Production Branch**) → nhập **`claude/serene-keller-tirorx`** → Save.
6. **Deployments** → chọn bản mới nhất → **⋯ → Redeploy**. Khi xong (2–3 phút) bấm **Visit** → đó là link test.

Lần build đầu tiên tự tạo bảng và nạp **dữ liệu demo** (2 CĐT · 3 tòa · 51 phòng). Tài khoản demo hiện ngay ở trang đăng nhập, mật khẩu `demo1234`.

## Cài lên điện thoại như app
- **iPhone (Safari):** mở link → nút **Chia sẻ** → **Thêm vào MH chính**.
- **Android (Chrome):** mở link → **⋮** → **Thêm vào màn hình chính / Cài đặt ứng dụng**.

## Lưu ý khi dùng thử
- Đây là bản **demo công khai**: ai có link + tài khoản demo đều đăng nhập được. Không nhập dữ liệu thật của khách.
- **Ảnh nhật ký** trên Vercel chỉ lưu tạm (có thể mất sau vài giờ). Bản chính thức sẽ chuyển sang kho ảnh (Vercel Blob / Supabase Storage).
- Mỗi lần đẩy code mới lên nhánh `claude/serene-keller-tirorx`, Vercel tự deploy lại; dữ liệu trong Neon được giữ nguyên.

## Trước khi dùng dữ liệu thật
1. Bỏ bước nạp demo: sửa `vercel-build` trong `package.json` thành `tsx scripts/migrate.ts && next build`.
2. Tắt danh sách tài khoản demo: thêm biến môi trường `NEXT_PUBLIC_DEMO_MODE=false`.
3. Đổi mật khẩu/khóa toàn bộ tài khoản demo trong **Quản trị → Người dùng**, tạo tài khoản thật cho nhân viên.
4. Chuyển ảnh sang object storage.

## Biến môi trường hỗ trợ
| Biến | Ý nghĩa |
|---|---|
| `DATABASE_URL` / `POSTGRES_URL` | Chuỗi kết nối Postgres (Neon/Supabase tự đặt) |
| `DATABASE_URL_UNPOOLED` / `POSTGRES_URL_NON_POOLING` | Kết nối trực tiếp dùng cho migration |
| `NEXT_PUBLIC_APP_NAME` | Đổi tên hiển thị của app |
| `NEXT_PUBLIC_DEMO_MODE` | `false` để ẩn tài khoản demo |
| `UPLOAD_DIR` | Thư mục lưu ảnh (mặc định `data/uploads`, trên Vercel `/tmp`) |
