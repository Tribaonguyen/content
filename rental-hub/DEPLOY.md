# Đưa RentalHub lên mạng (Vercel + Neon Postgres) — ~10 phút, miễn phí

Kết quả: link cố định dạng `https://<tên-dự-án>.vercel.app`, dùng trên điện thoại & máy tính.

## Các bước (làm trên trình duyệt, điện thoại cũng được)

> Repo `content` đã có 1 dự án Vercel tên **content** chạy app AI Content Studio (nhánh `main`). **Không sửa dự án đó** — tạo dự án MỚI cho RentalHub từ cùng repo.

1. Vào **vercel.com** → đăng nhập bằng GitHub (tài khoản có repo `tribaonguyen/content`).
2. **Add New… → Project** → chọn repo **content** → **Import**, đặt **Project Name** = `rentalhub`.
3. Hộp chọn Root Directory chỉ đọc nhánh `main` nên CHƯA thấy `rental-hub` → để nguyên **content (root)** → **Deploy** (bản đầu dựng app cũ, sẽ được thay).
4. Dự án `rentalhub` → **Settings → Build and Deployment → Root Directory** → gõ `rental-hub` → **Save**.
5. **Settings → Environments → Production → Branch Tracking** (hoặc **Settings → Git → Production Branch**) → `claude/serene-keller-tirorx` → **Save**.
6. **Storage → Create Database → Neon** (gói Free) → **Connect** vào dự án (tick Production + Preview).
   Vercel tự thêm biến `DATABASE_URL` — không cần copy mật khẩu gì.
7. Đẩy 1 commit lên nhánh `claude/serene-keller-tirorx` (hoặc **Deployments → Create Deployment** chọn nhánh đó) → Vercel build RentalHub → **Visit**.

Lần build đầu tiên tự tạo bảng và nạp **dữ liệu demo** (2 CĐT · 3 tòa · 51 phòng · nguồn nhà ngoài · khách tiềm năng · dự án đầu tư mẫu). Tài khoản demo hiện ngay ở trang đăng nhập, mật khẩu `demo1234`.
Nếu CSDL đã có dữ liệu từ lần deploy trước, build chỉ bổ sung phần demo còn thiếu (không nhân đôi).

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
