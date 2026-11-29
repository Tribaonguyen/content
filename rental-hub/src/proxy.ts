import { NextResponse, type NextRequest } from "next/server";

/**
 * Kiểm tra lạc quan (optimistic): chưa có cookie phiên → về trang đăng nhập.
 * Kiểm tra thật (phiên hợp lệ, quyền) nằm ở requireUser()/assertCan() phía server.
 * Ngoại lệ công khai: /login và /s/[token] (link bộ sưu tập phòng gửi khách — tự kiểm tra token).
 */
export function proxy(request: NextRequest) {
  const hasSession = request.cookies.has("rh_session");
  if (!hasSession) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.searchParams.set("next", request.nextUrl.pathname + request.nextUrl.search);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!login|s/|_next/static|_next/image|favicon.ico|icon.svg|manifest.webmanifest|api/health).*)"],
};
