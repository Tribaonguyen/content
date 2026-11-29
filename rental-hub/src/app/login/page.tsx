import { redirect } from "next/navigation";
import { Home } from "lucide-react";
import { FORCED_PASSWORD_PATH, getCurrentUser } from "@/core/auth/session";
import { APP_NAME, APP_TAGLINE, DEMO_MODE } from "@/core/config";
import { LoginForm } from "./LoginForm";

export const metadata = { title: "Đăng nhập" };

const DEMO_ACCOUNTS = [
  ["admin@demo.vn", "Quản trị hệ thống — thấy tất cả"],
  ["quanly.anphat@demo.vn", "Quản lý tòa — CĐT An Phát"],
  ["ketoan@demo.vn", "Kế toán — tất cả CĐT"],
  ["kythuat@demo.vn", "Kỹ thuật — CĐT An Phát"],
  ["chunha.binhminh@demo.vn", "Chủ nhà — nhà trọ Bình Minh"],
  ["sales@demo.vn", "Sale — phòng trống, giá, hoa hồng"],
  ["cdt.anphat@demo.vn", "Nhà đầu tư — dự án, hoàn vốn, dòng tiền"],
];

export default async function LoginPage(props: PageProps<"/login">) {
  const current = await getCurrentUser();
  if (current) redirect(current.mustChangePassword ? FORCED_PASSWORD_PATH : "/");
  const sp = await props.searchParams;
  const next = typeof sp.next === "string" ? sp.next : undefined;
  return (
    <div className="flex min-h-dvh items-center justify-center bg-gradient-to-br from-brand-50 via-white to-slate-100 px-4 py-10">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-brand-600 text-white shadow-lg"><Home className="size-6" /></div>
          <h1 className="text-2xl font-bold text-slate-900">{APP_NAME}</h1>
          <p className="mt-1 text-sm text-slate-500">{APP_TAGLINE}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <LoginForm next={next} />
          <p className="mt-4 text-center text-xs leading-relaxed text-slate-500">
            Tài khoản do quản trị viên cấp. Quên mật khẩu? Liên hệ quản trị.
          </p>
        </div>
        {DEMO_MODE && (
          <div className="rounded-2xl border border-dashed border-slate-300 bg-white/70 p-4 text-sm">
            <p className="mb-2 font-semibold text-slate-700">Tài khoản demo (mật khẩu: <code className="rounded bg-slate-100 px-1">demo1234</code>)</p>
            <ul className="space-y-1 text-slate-600">
              {DEMO_ACCOUNTS.map(([email, desc]) => (
                <li key={email}><code className="text-brand-700">{email}</code> — {desc}</li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </div>
  );
}
