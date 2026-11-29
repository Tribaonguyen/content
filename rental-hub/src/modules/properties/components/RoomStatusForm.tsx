"use client";
import { useActionState } from "react";
import { Lock, LockOpen, Info } from "lucide-react";
import { Input } from "@/components/ui/Form";
import { SubmitButton } from "@/components/ui/SubmitButton";
import { FormMessage } from "@/components/ui/FormMessage";
import type { RoomStatus } from "@/db/schema/core";
import { changeRoomStatusAction } from "../actions";

/** Khóa/mở khóa bảo trì — trạng thái khác do hợp đồng điều khiển. */
export function RoomStatusForm({
  roomId, status, hasActiveContract,
}: {
  roomId: string;
  status: RoomStatus;
  hasActiveContract: boolean;
}) {
  const [state, action] = useActionState(changeRoomStatusAction, null);

  if (hasActiveContract) {
    return (
      <p className="flex items-start gap-2 text-sm text-slate-500">
        <Info className="mt-0.5 size-4 shrink-0" />
        Phòng đang có hợp đồng hiệu lực — trạng thái tự cập nhật theo hợp đồng (nhận phòng, báo trả, trả phòng).
      </p>
    );
  }

  const unlocking = status === "maintenance";
  return (
    <form action={action} className="space-y-3">
      <input type="hidden" name="roomId" value={roomId} />
      <input type="hidden" name="status" value={unlocking ? "vacant" : "maintenance"} />
      <p className="text-sm text-slate-600">
        {unlocking
          ? "Phòng đang khóa bảo trì. Sửa xong thì mở khóa để phòng trở lại danh sách trống."
          : "Khóa phòng khi cần sửa chữa — phòng sẽ không hiện là phòng trống cho đến khi mở khóa."}
      </p>
      <div className="flex flex-col gap-2 sm:flex-row">
        <Input name="reason" maxLength={500} placeholder={unlocking ? "Ghi chú (vd: đã thay xong ống nước)" : "Lý do (vd: thay ống nước WC)"} aria-label="Lý do" />
        <SubmitButton variant={unlocking ? "success" : "secondary"} pendingText="Đang cập nhật..." className="shrink-0">
          {unlocking ? <><LockOpen className="size-4" /> Mở khóa → Trống</> : <><Lock className="size-4" /> Khóa bảo trì</>}
        </SubmitButton>
      </div>
      <FormMessage state={state} />
    </form>
  );
}
