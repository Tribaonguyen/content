/**
 * Đọc dữ liệu đầu vào thành lưới ô (THUẦN): dán TSV từ Google Sheet/Excel, file CSV (BOM, phân cách , hoặc ;),
 * link Google Sheet → URL xuất CSV. Đọc .xlsx ở `xlsx.ts` (server), tải link ở `fetch-sheet.ts` (server).
 */

/** Đoán ký tự phân cách: ưu tiên tab (dán từ Sheet/Excel), sau đó ; hoặc , (đếm ngoài dấu ngoặc kép). */
export function detectDelimiter(text: string): "\t" | "," | ";" {
  const counts = { "\t": 0, ",": 0, ";": 0 };
  let inQ = false;
  let lines = 0;
  for (let i = 0; i < text.length && lines < 30; i++) {
    const ch = text[i];
    if (ch === '"') inQ = !inQ;
    else if (!inQ && ch === "\n") lines++;
    else if (!inQ && (ch === "\t" || ch === "," || ch === ";")) counts[ch]++;
  }
  if (counts["\t"] > 0 && counts["\t"] >= Math.min(counts[","], counts[";"])) return "\t";
  return counts[";"] > counts[","] ? ";" : ",";
}

/** Bộ đọc CSV/TSV theo RFC 4180: ô trong ngoặc kép có thể chứa xuống dòng, "" = dấu ngoặc kép. */
export function parseDelimited(input: string, delimiter?: "\t" | "," | ";"): string[][] {
  const text = input.replace(/^﻿/, "").replace(/\r\n?/g, "\n");
  const d = delimiter ?? detectDelimiter(text);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQ = false;
  let atCellStart = true;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQ) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; }
        else inQ = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && atCellStart) { inQ = true; atCellStart = false; continue; }
    if (ch === d) { row.push(cell); cell = ""; atCellStart = true; continue; }
    if (ch === "\n") { row.push(cell); rows.push(row); row = []; cell = ""; atCellStart = true; continue; }
    cell += ch;
    atCellStart = false;
  }
  if (cell !== "" || row.length) { row.push(cell); rows.push(row); }
  while (rows.length && rows[rows.length - 1].every((c) => c.trim() === "")) rows.pop();
  return rows;
}

/** Giải mã bytes file CSV: bỏ BOM, UTF-8; nếu không phải UTF-8 hợp lệ thử Windows-1258 (Excel tiếng Việt cũ). */
export function decodeText(bytes: Uint8Array): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes).replace(/^﻿/, "");
  } catch {
    try {
      return new TextDecoder("windows-1258").decode(bytes);
    } catch {
      return new TextDecoder("utf-8").decode(bytes).replace(/^﻿/, "");
    }
  }
}

export type SheetLink = { id: string; gid: string | null; published: boolean; exportUrl: string };

/**
 * Link Google Sheet → URL xuất CSV.
 *  - https://docs.google.com/spreadsheets/d/<id>/edit#gid=<gid>  → /export?format=csv&gid=<gid>
 *  - https://docs.google.com/spreadsheets/d/e/<pubId>/pubhtml     → /pub?output=csv
 * Chỉ nhận host docs.google.com (URL tự dựng lại, không dùng nguyên văn chuỗi người dùng nhập).
 */
export function parseGoogleSheetUrl(input: string | null | undefined): SheetLink | null {
  const s = (input ?? "").trim();
  if (!s) return null;
  let u: URL;
  try {
    u = new URL(s);
  } catch {
    return null;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return null;
  if (u.hostname !== "docs.google.com") return null;
  const gidRaw = u.searchParams.get("gid") ?? u.hash.match(/gid=(\d+)/)?.[1] ?? null;
  const gid = gidRaw && /^\d{1,12}$/.test(gidRaw) ? gidRaw : null;
  const pub = u.pathname.match(/^\/spreadsheets\/d\/e\/([A-Za-z0-9_-]{10,200})\//);
  if (pub) {
    const q = new URLSearchParams({ output: "csv" });
    if (gid) q.set("gid", gid);
    return { id: pub[1], gid, published: true, exportUrl: `https://docs.google.com/spreadsheets/d/e/${pub[1]}/pub?${q}` };
  }
  const m = u.pathname.match(/^\/spreadsheets\/d\/([A-Za-z0-9_-]{10,200})(?:\/|$)/);
  if (!m) return null;
  const q = new URLSearchParams({ format: "csv" });
  if (gid) q.set("gid", gid);
  return { id: m[1], gid, published: false, exportUrl: `https://docs.google.com/spreadsheets/d/${m[1]}/export?${q}` };
}
