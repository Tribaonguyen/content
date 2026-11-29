"use client";
import type { ComponentProps } from "react";
import { Select } from "@/components/ui/Form";

/** Ô chọn tự gửi form GET chứa nó khi đổi giá trị (lọc tòa/trạng thái không cần bấm nút). */
export function AutoSubmitSelect(props: ComponentProps<typeof Select>) {
  return (
    <Select
      {...props}
      onChange={(e) => {
        props.onChange?.(e);
        e.currentTarget.form?.requestSubmit();
      }}
    />
  );
}
