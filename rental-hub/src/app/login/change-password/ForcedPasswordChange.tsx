import { Home, KeyRound, LogOut } from "lucide-react";
import { ChangePasswordForm } from "@/app/(app)/account/ChangePasswordForm";

/**
 * Màn hình BẮT BUỘC đổi mật khẩu (tài khoản mới được cấp / vừa được đặt lại mật khẩu).
 * Layout (app) hiển thị màn này THAY cho mọi trang cho tới khi đổi xong; vẫn đăng xuất được.
 */
export function ForcedPasswordChange({
  appName, userName, email, logoutAction,
}: { appName: string; userName: string; email: string; logoutAction: () => Promise<void> }) {
  return (
    <div className="flex min-h-dvh items-start justify-center bg-gradient-to-br from-brand-50 via-white to-slate-100 px-4 py-10 sm:items-center">
      <div className="w-full max-w-md space-y-5">
        <div className="flex items-center justify-center gap-2 text-slate-900">
          <span className="grid size-9 place-items-center rounded-xl bg-brand-600 text-white"><Home className="size-5" /></span>
          <span className="text-lg font-bold">{appName}</span>
        </div>
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
          <div className="flex items-start gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-amber-100 text-amber-700"><KeyRound className="size-5" /></span>
            <div>
              <h1 className="text-lg font-bold text-slate-900">Đặt mật khẩu của bạn</h1>
              <p className="text-sm text-slate-500">Chào {userName}. Tài khoản đang dùng mật khẩu tạm do quản trị viên cấp — hãy đổi trước khi bắt đầu.</p>
            </div>
          </div>
          <ChangePasswordForm currentLabel="Mật khẩu tạm (được cấp)" email={email} />
        </div>
        <form action={logoutAction} className="text-center">
          <button className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm text-slate-600 hover:bg-white">
            <LogOut className="size-4" /> Đăng xuất
          </button>
        </form>
      </div>
    </div>
  );
}
