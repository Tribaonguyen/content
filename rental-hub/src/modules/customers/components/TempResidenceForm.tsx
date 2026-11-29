"use client";
import { Check } from "lucide-react";
import { FormMessage } from "@/components/ui/FormMessage";
import { buttonClass } from "@/components/ui/Button";
import { TEMP_RESIDENCE } from "@/core/labels";
import { setTempResidenceAction } from "../actions";
import { useActionForm } from "./form-kit";

/** Đổi nhanh trạng thái tạm trú: 1 chạm trên điện thoại. */
export function TempResidenceForm({ tenantId, current }: { tenantId: string; current: string }) {
  const { state, pending, onSubmit } = useActionForm(setTempResidenceAction);
  return (
    <form onSubmit={onSubmit} className="space-y-3">
      <input type="hidden" name="tenantId" value={tenantId} />
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        {Object.entries(TEMP_RESIDENCE).map(([k, t]) => {
          const active = k === current;
          return (
            <button
              key={k}
              type="submit"
              name="status"
              value={k}
              disabled={pending || active}
              aria-pressed={active}
              className={buttonClass(active ? "primary" : "secondary", "md", "justify-start disabled:opacity-100")}
            >
              {active && <Check className="size-4" />} {t.label}
            </button>
          );
        })}
      </div>
      <FormMessage state={state} />
    </form>
  );
}
