"use client";
import type { ComponentProps } from "react";
import { Select } from "@/components/ui/Form";

/** Ô chọn tự gửi form GET khi đổi giá trị (lọc nhanh trên điện thoại). */
export function AutoSubmitSelect(props: ComponentProps<"select">) {
  return <Select {...props} onChange={(e) => e.currentTarget.form?.requestSubmit()} />;
}
