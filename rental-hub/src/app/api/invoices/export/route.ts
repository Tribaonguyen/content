import type { NextRequest } from "next/server";
import { can, getCurrentUser } from "@/core/auth/session";
import { canAccessBuilding } from "@/core/scope";
import { isValidPeriod, todayISO } from "@/core/format";
import { INVOICE_STATUS, type Tone } from "@/core/labels";
import type { InvoiceStatus } from "@/db/schema/billing";
import { isUuid, listInvoicesForExport } from "@/modules/billing/queries";
import { isOverdue, remainingOf, toCsv } from "@/modules/billing/logic";

/** Xuất hóa đơn CSV (UTF-8 có BOM để Excel đọc đúng tiếng Việt). Kiểm tra quyền + phạm vi. */
export async function GET(req: NextRequest) {
  const user = await getCurrentUser();
  if (!user) return new Response("Unauthorized", { status: 401 });
  if (!can(user, "invoice.view")) return new Response("Forbidden", { status: 403 });

  const buildingId = req.nextUrl.searchParams.get("buildingId") || undefined;
  const period = req.nextUrl.searchParams.get("period") || undefined;
  if (buildingId && (!isUuid(buildingId) || !(await canAccessBuilding(user, buildingId)))) {
    return new Response("Not found", { status: 404 });
  }
  if (period && !isValidPeriod(period)) return new Response("Kỳ không hợp lệ (YYYY-MM)", { status: 400 });

  const rows = await listInvoicesForExport(user, { buildingId, period });
  const today = todayISO();
  const statusLabel = (s: InvoiceStatus) => (INVOICE_STATUS as Record<InvoiceStatus, { label: string; tone: Tone }>)[s]?.label ?? s;
  const csv = toCsv([
    [
      "Mã hóa đơn", "Tòa", "Phòng", "Khách thuê", "Kỳ", "Ngày phát hành", "Hạn thanh toán", "Trạng thái", "Quá hạn",
      "Tiền phòng", "Dịch vụ", "Phụ thu", "Giảm trừ", "Tổng cộng", "Đã thu", "Còn nợ", "Ghi chú",
    ],
    ...rows.map((r) => [
      r.code, r.buildingCode, r.roomCode, r.tenantName ?? "", r.period, r.issueDate ?? "", r.dueDate ?? "",
      statusLabel(r.status), isOverdue(r, today) ? "Có" : "",
      r.rent, r.service, r.other, r.discount, r.total, r.paidAmount,
      r.status === "void" || r.status === "draft" ? 0 : remainingOf(r), r.note ?? "",
    ]),
  ]);

  const name = ["hoa-don", rows[0] && buildingId ? rows[0].buildingCode : "tat-ca", period ?? "moi-ky"].join("-");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${name}.csv"; filename*=UTF-8''${encodeURIComponent(name)}.csv`,
      "Cache-Control": "private, no-store",
    },
  });
}
