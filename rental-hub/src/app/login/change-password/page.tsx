import { redirect } from "next/navigation";
import { getCurrentUser } from "@/core/auth/session";
import { APP_NAME } from "@/core/config";
import { logoutAction } from "../actions";
import { ForcedPasswordChange } from "./ForcedPasswordChange";

export const metadata = { title: "Đặt mật khẩu mới" };

/** Màn hình bắt buộc đổi mật khẩu tạm — chỉ cho tài khoản đang có cờ mustChangePassword. */
export default async function ForcedPasswordPage() {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (!user.mustChangePassword) redirect("/");
  return <ForcedPasswordChange appName={APP_NAME} userName={user.name} email={user.email} logoutAction={logoutAction} />;
}
