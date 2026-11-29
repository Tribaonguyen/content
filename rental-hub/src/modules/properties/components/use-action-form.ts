"use client";
import { useActionState } from "react";
import type { ActionResult } from "@/core/action";

export type FormValues = Record<string, string>;
type ServerAction<T> = (prev: ActionResult<T>, fd: FormData) => Promise<ActionResult<T>>;
type State<T> = { result: ActionResult<T>; values: FormValues; version: number };

/**
 * useActionState + giữ lại giá trị đã nhập sau khi gửi.
 * React 19 tự reset form sau mỗi lần action chạy → khi lỗi người dùng mất hết dữ liệu.
 * Hook trả `values` (lần gửi gần nhất) và `version`: đặt `key={version}` cho phần ô nhập
 * và dùng `values` làm defaultValue để form hiện lại đúng dữ liệu vừa nhập.
 */
export function useActionForm<T = undefined>(action: ServerAction<T>, initialValues: FormValues = {}) {
  const [state, formAction, pending] = useActionState<State<T>, FormData>(
    async (prev, fd) => {
      const values: FormValues = {};
      fd.forEach((v, k) => {
        if (typeof v === "string" && !k.startsWith("$ACTION")) values[k] = v;
      });
      const result = await action(prev.result, fd);
      return { result, values, version: prev.version + 1 };
    },
    { result: null, values: initialValues, version: 0 },
  );
  return { state: state.result, values: state.values, version: state.version, formAction, pending };
}
