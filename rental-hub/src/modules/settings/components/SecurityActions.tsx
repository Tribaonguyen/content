"use client";
import { useActionState } from "react";
import type { ActionResult } from "@/core/action";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage } from "@/components/ui/FormMessage";
import { OneTimePassword } from "./OneTimePassword";

const confirmClick = (msg: string) => (e: React.MouseEvent<HTMLButtonElement>) => {
  if (!window.confirm(msg)) e.preventDefault();
};

/** Đặt lại mật khẩu: sinh ngẫu nhiên, hiện 1 lần, đăng xuất mọi phiên của tài khoản. */
export function ResetPasswordForm({
  action, email, disabledReason,
}: {
  action: (prev: ActionResult<{ password: string }>, fd: FormData) => Promise<ActionResult<{ password: string }>>;
  email: string;
  disabledReason?: string;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm text-slate-600">
        Sinh mật khẩu ngẫu nhiên mới cho <b>{email}</b>. Mật khẩu cũ hết hiệu lực, tài khoản bị đăng xuất khỏi mọi thiết bị và phải đổi mật khẩu ở lần đăng nhập kế tiếp.
      </p>
      {state?.ok && state.data && <OneTimePassword password={state.data.password} email={email} />}
      <FormMessage state={state} />
      {disabledReason ? (
        <p className="text-xs text-slate-500">{disabledReason}</p>
      ) : (
        <SubmitButton
          variant="secondary"
          pendingText="Đang đặt lại..."
          onClick={confirmClick(`Đặt lại mật khẩu cho ${email}? Mật khẩu cũ sẽ không dùng được nữa.`)}
        >
          Đặt lại mật khẩu
        </SubmitButton>
      )}
    </form>
  );
}

/** Thu hồi mọi phiên đăng nhập (đăng xuất khỏi mọi thiết bị). */
export function RevokeSessionsForm({
  action, activeSessions, self,
}: {
  action: (prev: ActionResult, fd: FormData) => Promise<ActionResult>;
  activeSessions: number;
  self: boolean;
}) {
  const [state, formAction] = useActionState(action, null);
  return (
    <form action={formAction} className="space-y-3">
      <p className="text-sm text-slate-600">
        Đang có <b>{activeSessions}</b> phiên đăng nhập còn hạn.
        {self && " Thu hồi phiên của chính bạn sẽ đăng xuất bạn ngay."}
      </p>
      <FormMessage state={state} />
      <SubmitButton
        variant="danger"
        pendingText="Đang thu hồi..."
        disabled={activeSessions === 0}
        onClick={confirmClick(self ? "Đăng xuất bạn khỏi mọi thiết bị (kể cả thiết bị này)?" : "Đăng xuất tài khoản này khỏi mọi thiết bị?")}
      >
        Thu hồi mọi phiên
      </SubmitButton>
    </form>
  );
}
