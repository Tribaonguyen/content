import { AlertCircle } from "lucide-react";
import { Badge, LabelBadge } from "@/components/ui/Badge";
import { INVOICE_STATUS } from "@/core/labels";
import type { InvoiceStatus as Status } from "@/db/schema/billing";
import { isOverdue } from "../logic";

/** Badge trạng thái hóa đơn + nhãn "Quá hạn" nếu còn nợ sau hạn. */
export function InvoiceStatusBadge({ inv, today }: { inv: { status: Status; dueDate: string | null; total: number; paidAmount: number }; today: string }) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1">
      <LabelBadge map={INVOICE_STATUS} value={inv.status} />
      {isOverdue(inv, today) && <Badge tone="red"><AlertCircle className="size-3" /> Quá hạn</Badge>}
    </span>
  );
}
