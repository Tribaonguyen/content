import { describe, expect, it } from "vitest";
import {
  MAX_IMAGE_BYTES, comparePhotos, decodeHtmlEntities, driveImageUrl, filterImageFiles, fitWithin, guessMimeType, isImageFileName,
  looksLikeLoginPage, parseDriveLink, parseDriveLinks, parseEmbeddedFolderHtml, pickCover, planDriveImport, validateFolderUrl, validateUpload,
} from "./logic";

const FID = "1AbCdEfGhIjKlMnOpQrStUvWxYz012345";
const FILE = "1ZyXwVuTsRqPoNmLkJiHgFeDcBa_-9876";

describe("parseDriveLink", () => {
  it.each([
    [`https://drive.google.com/drive/folders/${FID}?usp=sharing`, "folder", FID],
    [`https://drive.google.com/drive/folders/${FID}`, "folder", FID],
    [`https://drive.google.com/drive/u/0/folders/${FID}`, "folder", FID],
    [`https://drive.google.com/drive/u/2/folders/${FID}?usp=drive_link`, "folder", FID],
    [`https://drive.google.com/drive/mobile/folders/${FID}?usp=sharing`, "folder", FID],
    [`drive.google.com/drive/folders/${FID}`, "folder", FID],
    [`https://drive.google.com/embeddedfolderview?id=${FID}#grid`, "folder", FID],
    [`https://drive.google.com/folderview?id=${FID}`, "folder", FID],
    [`https://drive.google.com/file/d/${FILE}/view?usp=sharing`, "file", FILE],
    [`https://drive.google.com/file/d/${FILE}`, "file", FILE],
    [`https://drive.google.com/file/u/1/d/${FILE}/view`, "file", FILE],
    [`https://drive.google.com/open?id=${FILE}`, "file", FILE],
    [`https://drive.google.com/uc?id=${FILE}&export=download`, "file", FILE],
    [`https://drive.google.com/uc?export=view&id=${FILE}`, "file", FILE],
    [`https://docs.google.com/uc?id=${FILE}`, "file", FILE],
    [`https://drive.google.com/thumbnail?id=${FILE}&sz=w400`, "file", FILE],
  ])("%s", (url, kind, id) => {
    expect(parseDriveLink(url)).toEqual({ kind, id });
  });

  it.each([
    "", "abc", "https://example.com/drive/folders/" + FID, "https://drive.google.com/drive/my-drive",
    "https://drive.google.com/open?id=short", "javascript:alert(1)", `https://evil.com/?u=https://drive.google.com/drive/folders/${FID}`,
  ])("từ chối %s", (url) => {
    expect(parseDriveLink(url)).toBeNull();
  });

  it("nhiều link trong 1 ô", () => {
    const r = parseDriveLinks(`https://drive.google.com/drive/folders/${FID}?usp=sharing\nhttps://drive.google.com/file/d/${FILE}/view , rác\nhttps://drive.google.com/open?id=${FILE}`);
    expect(r).toEqual({ folders: [FID], files: [FILE], invalid: ["rác"] });
  });

  it("validateFolderUrl chuẩn hóa link thư mục, chặn link file", () => {
    expect(validateFolderUrl(`https://drive.google.com/drive/u/0/folders/${FID}?usp=sharing`)).toEqual({ ok: true, url: `https://drive.google.com/drive/folders/${FID}` });
    expect(validateFolderUrl(`https://drive.google.com/file/d/${FILE}/view`).ok).toBe(false);
    expect(validateFolderUrl("https://example.com").ok).toBe(false);
  });
});

/** Fixture mô phỏng cấu trúc trang https://drive.google.com/embeddedfolderview?id=... */
const FOLDER_HTML = `<!DOCTYPE html><html><head><title>Ảnh phòng 101 - Google Drive</title></head><body>
<div class="flip-view-list" id="flip-view-list">
  <div class="flip-entry" id="entry-1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa" tabindex="0" role="link">
    <div class="flip-entry-info"><a href="https://drive.google.com/file/d/1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa/view?usp=drive_web" target="_blank">
      <div class="flip-entry-visual"><div class="flip-entry-thumb"><img src="https://lh3.google.com/u/0/d/1aaaa=w200-h190-p-k-nu-iv1" alt="IMG_0001.jpg"></div></div>
      <div class="flip-entry-list-icon"><img src="https://drive-thirdparty.googleusercontent.com/16/type/image/jpeg" alt=""></div>
      <div class="flip-entry-title">IMG_0001.jpg</div>
      <div class="flip-entry-last-modified"><div>10:42</div></div>
    </a></div>
  </div>
  <div class="flip-entry" id="entry-1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" tabindex="0" role="link">
    <div class="flip-entry-info"><a href="#"><div class="flip-entry-title">Phòng khách &amp; bếp.PNG</div></a></div>
  </div>
  <div class="flip-entry" id="entry-1ccccccccccccccccccccccccccccccc" tabindex="0" role="link">
    <div class="flip-entry-info"><a href="#"><div class="flip-entry-title">Hợp đồng mẫu.pdf</div></a></div>
  </div>
  <div class="flip-entry" id="entry-1dddddddddddddddddddddddddddddddd" tabindex="0" role="link">
    <div class="flip-entry-info"><a href="https://drive.google.com/drive/folders/1dddd"><div class="flip-entry-title">Ảnh cũ</div></a></div>
  </div>
  <div class="flip-entry" id="entry-1eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee" tabindex="0" role="link">
    <div class="flip-entry-info"><a href="#"><div class="flip-entry-title">iphone &#272;&#7865;p.HEIC</div></a></div>
  </div>
  <div class="flip-entry" id="entry-1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"><div class="flip-entry-title">IMG_0001.jpg</div></div>
</div></body></html>`;

describe("parseEmbeddedFolderHtml", () => {
  it("lấy id + tên theo thứ tự, bỏ trùng, giải mã HTML", () => {
    const files = parseEmbeddedFolderHtml(FOLDER_HTML);
    expect(files).toEqual([
      { id: "1aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", name: "IMG_0001.jpg" },
      { id: "1bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb", name: "Phòng khách & bếp.PNG" },
      { id: "1ccccccccccccccccccccccccccccccc", name: "Hợp đồng mẫu.pdf" },
      { id: "1dddddddddddddddddddddddddddddddd", name: "Ảnh cũ" },
      { id: "1eeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee", name: "iphone Đẹp.HEIC" },
    ]);
    expect(filterImageFiles(files).map((f) => f.name)).toEqual(["IMG_0001.jpg", "Phòng khách & bếp.PNG", "iphone Đẹp.HEIC"]);
  });

  it("trang rỗng / trang đăng nhập", () => {
    expect(parseEmbeddedFolderHtml("<html><body>Không có gì</body></html>")).toEqual([]);
    expect(looksLikeLoginPage('<html><head><title>Sign in - Google Accounts</title></head></html>')).toBe(true);
    expect(looksLikeLoginPage('<a href="https://accounts.google.com/ServiceLogin?continue=x">')).toBe(true);
    expect(looksLikeLoginPage(FOLDER_HTML)).toBe(false);
  });

  it("decodeHtmlEntities", () => {
    expect(decodeHtmlEntities("a&amp;b &lt;c&gt; &#39;d&#x27; &quot;e&quot; &bogus;")).toBe("a&b <c> 'd' \"e\" &bogus;");
  });
});

describe("mime, ảnh bìa, kế hoạch nhập", () => {
  it("đoán mime theo đuôi", () => {
    expect(guessMimeType("a.JPG")).toBe("image/jpeg");
    expect(guessMimeType("a.jpeg")).toBe("image/jpeg");
    expect(guessMimeType("b.png")).toBe("image/png");
    expect(guessMimeType("c.webp")).toBe("image/webp");
    expect(guessMimeType("d.heic")).toBe("image/heic");
    expect(guessMimeType("không đuôi")).toBe("image/jpeg");
    expect(isImageFileName("x.gif")).toBe(false);
    expect(isImageFileName("x.pdf")).toBe(false);
  });

  it("ảnh bìa = sortOrder nhỏ nhất, rồi tạo sớm nhất", () => {
    const p = (id: string, sortOrder: number, t: string) => ({ id, sortOrder, createdAt: new Date(t) });
    const list = [p("a", 2, "2026-01-01"), p("b", 0, "2026-01-03"), p("c", 0, "2026-01-02"), p("d", 5, "2025-01-01")];
    expect(pickCover(list)?.id).toBe("c");
    expect(pickCover([p("x", 1, "2026-01-01"), p("y", -1, "2026-02-01")])?.id).toBe("y");
    expect(pickCover([])).toBeNull();
    expect([...list].sort(comparePhotos).map((x) => x.id)).toEqual(["c", "b", "a", "d"]);
  });

  it("planDriveImport bỏ file đã có, lọc ảnh, giới hạn", () => {
    const files = Array.from({ length: 70 }, (_, i) => ({ id: `id${String(i).padStart(10, "0")}`, name: `${i}.jpg` }));
    files.push({ id: "pdf00000000000", name: "a.pdf" });
    const plan = planDriveImport(files, ["id0000000000", "id0000000001"], 60);
    expect(plan.toAdd).toHaveLength(60);
    expect(plan.toAdd[0].id).toBe("id0000000002");
    expect(plan.overLimit).toBe(8);
    expect(plan.skippedExisting).toBe(3);
  });

  it("driveImageUrl", () => {
    expect(driveImageUrl(FILE)).toBe(`https://lh3.googleusercontent.com/d/${FILE}=w1600`);
    expect(driveImageUrl(FILE, 400)).toBe(`https://lh3.googleusercontent.com/d/${FILE}=w400`);
  });

  it("fitWithin giữ tỉ lệ, không phóng to", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
  });

  it("validateUpload: ảnh ≤ 1.5MB, PDF ≤ 8MB", () => {
    expect(validateUpload({ size: MAX_IMAGE_BYTES, type: "image/jpeg" })).toBeNull();
    expect(validateUpload({ size: MAX_IMAGE_BYTES + 1, type: "image/jpeg" })).toMatch(/quá lớn/);
    expect(validateUpload({ size: MAX_IMAGE_BYTES + 1, type: "image/jpeg" }, { blob: true })).toBeNull();
    expect(validateUpload({ size: 7 * 1024 * 1024, type: "application/pdf" })).toBeNull();
    expect(validateUpload({ size: 9 * 1024 * 1024, type: "application/pdf" })).toMatch(/8MB/);
    expect(validateUpload({ size: 10, type: "application/pdf" }, { imagesOnly: true })).toMatch(/Chỉ nhận ảnh/);
    expect(validateUpload({ size: 10, type: "image/gif" })).toMatch(/Chỉ nhận/);
    expect(validateUpload({ size: 0, type: "image/png" })).toMatch(/rỗng/);
  });
});
