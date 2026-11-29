import { describe, expect, it } from "vitest";
import { buttonClass } from "./Button";

const tokens = (s: string) => s.split(/\s+/);

describe("buttonClass — gộp lớp display", () => {
  it("mặc định inline-flex", () => {
    expect(tokens(buttonClass())).toContain("inline-flex");
  });
  it("người gọi truyền 'hidden sm:inline-flex' → không thêm inline-flex mặc định", () => {
    const t = tokens(buttonClass("secondary", "sm", "hidden sm:inline-flex"));
    expect(t).toContain("hidden");
    expect(t).toContain("sm:inline-flex");
    expect(t).not.toContain("inline-flex");
  });
  it("'flex w-full' → dùng flex; lớp có tiền tố (sm:hidden) vẫn giữ inline-flex mặc định", () => {
    expect(tokens(buttonClass("primary", "md", "flex w-full"))).not.toContain("inline-flex");
    expect(tokens(buttonClass("primary", "md", "sm:hidden"))).toContain("inline-flex");
  });
});
