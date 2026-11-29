/**
 * Đọc file Excel (.xlsx) bằng exceljs → lưới ô cho bộ chuẩn hóa.
 *  - Ô gộp: exceljs trả giá trị ô chính cho mọi ô con (tự "điền xuống" nhóm địa chỉ gộp dọc).
 *  - Link: ô "Bấm để xem" có hyperlink → giữ cả link để lấy ảnh.
 *  - Ngày (Date) → "dd/mm/yyyy"; công thức → kết quả.
 */
import "server-only";
import ExcelJS from "exceljs";
import { BusinessError } from "@/core/errors";

export type WorkbookSheet = { name: string; rows: number; grid: string[][] };

const MAX_ROWS = 5_000;
const MAX_COLS = 60;

const LINK_LABEL = /^\s*$|bấm|bam|xem|link|ảnh|anh|hình|hinh|video|click|here|album/i;

function cellText(v: ExcelJS.CellValue): string {
  if (v === null || v === undefined) return "";
  if (typeof v === "string") return v;
  if (typeof v === "number") return Number.isInteger(v) ? String(v) : String(Math.round(v * 1e6) / 1e6);
  if (typeof v === "boolean") return v ? "TRUE" : "FALSE";
  if (v instanceof Date) {
    const d = String(v.getUTCDate()).padStart(2, "0");
    const m = String(v.getUTCMonth() + 1).padStart(2, "0");
    return `${d}/${m}/${v.getUTCFullYear()}`;
  }
  if (typeof v === "object") {
    if ("richText" in v) return v.richText.map((r) => r.text).join("");
    if ("hyperlink" in v) {
      const text = typeof v.text === "string" ? v.text : cellText(v.text as ExcelJS.CellValue);
      if (!v.hyperlink || text === v.hyperlink) return text || v.hyperlink || "";
      return LINK_LABEL.test(text) ? `${text} ${v.hyperlink}`.trim() : text;
    }
    if ("result" in v) return cellText((v.result ?? "") as ExcelJS.CellValue);
    if ("error" in v) return "";
  }
  return String(v);
}

/** Đọc mọi tab (sheet) trong file .xlsx. */
export async function readWorkbook(data: ArrayBuffer | Uint8Array): Promise<WorkbookSheet[]> {
  const wb = new ExcelJS.Workbook();
  try {
    const buf = Buffer.from(data instanceof Uint8Array ? data : new Uint8Array(data));
    await wb.xlsx.load(buf as unknown as Parameters<typeof wb.xlsx.load>[0]);
  } catch {
    throw new BusinessError("Không đọc được file Excel. Hãy lưu lại dạng .xlsx (Excel 2007 trở lên) hoặc dán trực tiếp từ sheet.");
  }
  return wb.worksheets.map((ws) => {
    const rowCount = Math.min(ws.rowCount, MAX_ROWS);
    const colCount = Math.min(ws.columnCount, MAX_COLS);
    const grid: string[][] = [];
    for (let r = 1; r <= rowCount; r++) {
      const row = ws.getRow(r);
      const cells: string[] = [];
      for (let c = 1; c <= colCount; c++) cells.push(cellText(row.getCell(c).value));
      grid.push(cells);
    }
    while (grid.length && grid[grid.length - 1].every((c) => !c.trim())) grid.pop();
    return { name: ws.name, rows: grid.length, grid };
  });
}
