/**
 * Hồi quy lỗi hydration #418: HTML không hợp lệ (<p> chứa <p>/<div>...) làm trình duyệt tự sửa DOM
 * → khác cây React. Trước đây MaskedHint là <p> nằm trong CardHeader.description (<p>) — chỉ lộ khi user bị che dữ liệu.
 */
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { CardHeader } from "@/components/ui/Card";
import { MaskedHint, DaysLeftBadge, TenantStatusBadge, NoticeBadge } from "./components/bits";

/** Tìm thẻ khối nằm trong <p> (trình duyệt sẽ tự đóng <p> → lệch hydration). */
function blockInsideParagraph(html: string): string | null {
  const re = /<(\/?)(p|div|ul|ol|dl|table|section|h[1-6]|pre|form)\b[^>]*>/g;
  let depthP = 0;
  for (let m = re.exec(html); m; m = re.exec(html)) {
    const [, closing, tag] = m;
    if (tag === "p") {
      if (closing) depthP = Math.max(0, depthP - 1);
      else if (depthP > 0) return "<p> trong <p>";
      else depthP++;
    } else if (!closing && depthP > 0) return `<${tag}> trong <p>`;
  }
  return null;
}

describe("HTML hợp lệ để tránh lỗi hydration", () => {
  it("bộ dò phát hiện được <p> lồng <p>", () => {
    expect(blockInsideParagraph("<p>a<p>b</p></p>")).not.toBeNull();
    expect(blockInsideParagraph("<p>a<span>b</span></p><div><p>c</p></div>")).toBeNull();
  });

  it("MaskedHint đặt trong CardHeader.description không tạo <p> lồng nhau", () => {
    const html = renderToStaticMarkup(createElement(CardHeader, { title: "Hồ sơ", description: createElement(MaskedHint) }));
    expect(html).toContain("đã được che");
    expect(blockInsideParagraph(html)).toBeNull();
  });

  it("các badge của module là phần tử inline", () => {
    for (const el of [createElement(DaysLeftBadge, { days: 5 }), createElement(TenantStatusBadge, { status: "renting" }), createElement(NoticeBadge)]) {
      const html = renderToStaticMarkup(createElement("p", null, el));
      expect(blockInsideParagraph(html)).toBeNull();
    }
  });
});
