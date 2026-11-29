/**
 * BỘ CHUẨN HÓA NGUỒN NHÀ NGOÀI — trái tim module `sources`.
 * THUẦN: không CSDL, không server-only → chạy được ở server, client và test.
 *
 * Đầu vào : lưới ô `string[][]` (dán TSV, CSV, XLSX, Google Sheet CSV) + ngày nhập (để suy ra năm).
 * Đầu ra  : mapping cột → trường, danh sách tin đã chuẩn hóa (1 phòng / dòng sau khi tách "501, G03"),
 *           cảnh báo + hành động đề xuất (create / skip / review). "update" do lớp CSDL quyết định
 *           (khi dedupeKey đã có tin của đối tác) qua `resolveAgainstExisting`.
 *
 * Các kiểu sheet thật đang gặp (xem normalize.test.ts):
 *  A. Có dòng tiêu đề sheet, header ở hàng 2; quận/địa chỉ/lưu ý chỉ ghi ở dòng đầu nhóm (điền xuống);
 *     ô mã "501, G03" → 2 tin; khối "Lưu ý" là chính sách (hoa hồng, cọc, ko pet...) áp cho cả nhóm.
 *  B. 2 dòng mô tả tòa phía trên header (địa chỉ, hotline, nội thất); 2 cột giá; "Đang thuê" → bỏ qua.
 *  C. Dòng trống trước header; mã phòng nằm trong ghi chú "502 (08/04 Trống)"; phí dịch vụ nhiều dòng.
 */
import { addDays, formatVND, parseMoney } from "@/core/format";
import { foldVietnamese, normalizeDistrict } from "@/core/inventory-logic";
import { ROOM_TYPES } from "@/core/labels";
import type { ListingStatus } from "@/db/schema/sources";

// ============================================================================
// Trường & từ điển đồng nghĩa header
// ============================================================================

export const FIELD_KEYS = [
  "district", "ward", "address", "building", "code", "price", "priceAlt", "priceNote", "area", "roomType",
  "status", "note", "serviceFee", "photos", "floor", "furniture", "window", "features", "count",
  "commission", "deposit", "contact", "stt",
] as const;
export type FieldKey = (typeof FIELD_KEYS)[number];

export const FIELD_LABELS: Record<FieldKey, string> = {
  district: "Quận",
  ward: "Phường / xã",
  address: "Địa chỉ",
  building: "Tên tòa / dự án",
  code: "Mã phòng",
  price: "Giá thuê (chính)",
  priceAlt: "Giá phụ (dự phòng)",
  priceNote: "Giá ưu đãi / ghi chú giá",
  area: "Diện tích",
  roomType: "Loại phòng / đặc điểm",
  status: "Tình trạng / thời gian trống",
  note: "Ghi chú / lưu ý (chính sách)",
  serviceFee: "Phí dịch vụ",
  photos: "Hình ảnh",
  floor: "Tầng",
  furniture: "Nội thất",
  window: "Cửa sổ / ban công",
  features: "Tiện ích khác",
  count: "Số phòng trống",
  commission: "Hoa hồng",
  deposit: "Cọc",
  contact: "Liên hệ xem phòng",
  stt: "STT (bỏ qua)",
};

export const isFieldKey = (v: unknown): v is FieldKey => typeof v === "string" && (FIELD_KEYS as readonly string[]).includes(v);

/** Từ đồng nghĩa (đã bỏ dấu, chữ thường, bỏ ký tự đặc biệt). */
const SYNONYMS: Partial<Record<FieldKey, string[]>> = {
  district: ["quan", "quan huyen", "q", "khu vuc", "district", "khu", "quan huyen tp"],
  ward: ["phuong", "phuong xa", "xa", "ward"],
  address: ["dia chi", "dc", "d c", "address", "dia chi nha", "so nha", "duong", "dia chi toa nha", "dia chi cu the", "dia chi phong"],
  building: ["toa nha", "ten toa", "ten toa nha", "du an", "ten nha", "building", "toa", "ten du an"],
  code: ["ma phong", "ma", "so phong", "phong", "ma can", "can", "room", "ma p", "ten phong", "phong so", "ma can ho", "so can"],
  price: [
    "gia", "gia thue", "gia phong", "gia cho thue", "gia thue thang", "price", "gia tien", "tien phong", "gia thue phong",
    "gia niem yet", "gia goc", "gia thang", "tien thue",
  ],
  priceNote: ["uu dai", "khuyen mai", "gia uu dai"],
  area: ["dien tich", "dt", "m2", "dien tich m2", "area", "s", "dien tich su dung", "dtsd", "dien tich phong"],
  roomType: ["loai phong", "loai", "dac diem", "kieu phong", "dang phong", "loai can", "type", "loai hinh", "kieu", "loai can ho"],
  status: [
    "thoi gian", "tinh trang", "trang thai", "ngay trong", "thoi gian trong", "status", "tg trong", "trong tu", "ngay vao",
    "ngay co phong", "thoi gian vao o", "tinh trang phong", "ngay don vao",
  ],
  note: ["luu y", "ghi chu", "ghi chu phong", "chinh sach", "note", "mo ta", "thong tin", "thong tin them", "ghi chu khac", "mo ta phong"],
  serviceFee: ["phi dich vu", "dich vu", "phi dv", "chi phi", "dien nuoc", "chi phi khac", "phi", "gia dich vu", "dien nuoc dich vu", "chi phi dich vu"],
  photos: ["hinh anh", "anh", "hinh", "link anh", "album", "photo", "photos", "video", "hinh anh video", "link hinh", "link", "anh phong"],
  floor: ["tang", "lau", "floor"],
  furniture: ["noi that", "trang bi", "tien nghi"],
  window: ["cua so", "ban cong", "view", "cua so ban cong"],
  features: ["tien ich", "dac diem khac"],
  count: ["so phong trong", "so luong", "sl", "so luong phong", "so phong con", "so phong con trong", "sl trong", "so luong trong"],
  commission: ["hoa hong", "hh", "commission", "hoa hong sale"],
  deposit: ["coc", "dat coc", "tien coc"],
  contact: ["lien he", "sdt", "dien thoai", "hotline", "nguoi dan", "lien he xem phong", "so dien thoai", "zalo"],
  stt: ["stt", "tt", "#", "no", "so tt"],
};

/** Độ ưu tiên khi có nhiều cột giá: "Giá thuê" (giá thực thu) > "Giá" > "Giá niêm yết/gốc". */
const PRICE_SCORE: Record<string, number> = {
  "gia thue": 3, "gia thue thang": 3, "gia thue phong": 3, "gia cho thue": 3, "tien thue": 3, "gia phong": 2.5, "tien phong": 2.5,
  "gia": 2, "price": 2, "gia tien": 2, "gia thang": 2, "gia niem yet": 1, "gia goc": 1,
};

const EXACT = new Map<string, { field: FieldKey; score: number }>();
for (const [field, words] of Object.entries(SYNONYMS) as [FieldKey, string[]][]) {
  for (const w of words) if (!EXACT.has(w)) EXACT.set(w, { field, score: field === "price" ? PRICE_SCORE[w] ?? 2 : 1 });
}
const PREFIX_SINGLE = new Set(["gia", "tang", "anh", "hinh", "coc", "quan", "phuong", "loai"]);
const PREFIXES = [...EXACT.keys()].filter((w) => w.includes(" ") || PREFIX_SINGLE.has(w)).sort((a, b) => b.length - a.length);
const PRICE_NOTE_RE = /\b(giam|uu dai|khuyen mai|chiet khau)\b|\bhd\s*\d+\s*thang\b|\bhop dong\s*\d+\s*thang\b/;

const headerKey = (s: string) => foldVietnamese(s).replace(/[^a-z0-9%#]+/g, " ").replace(/\s+/g, " ").trim();

/** Nhận diện 1 ô header → trường (null nếu không khớp). */
export function matchHeader(label: string | null | undefined): { field: FieldKey; score: number } | null {
  const raw = (label ?? "").trim();
  if (!raw || raw.length > 60 || raw.includes("\n")) return null;
  const variants = [headerKey(raw), headerKey(raw.replace(/\([^)]*\)/g, " "))].filter(Boolean);
  for (const h of variants) {
    if (PRICE_NOTE_RE.test(h)) return { field: "priceNote", score: 1 };
    const exact = EXACT.get(h);
    if (exact) return exact;
  }
  for (const h of variants) {
    for (const w of PREFIXES) if (h.startsWith(`${w} `)) return EXACT.get(w)!;
  }
  return null;
}

// ============================================================================
// Tiện ích chữ
// ============================================================================

const MARKS = /[̀-ͯ]/g;

/** Bỏ dấu + chữ thường nhưng GIỮ NGUYÊN độ dài (để cắt chuỗi gốc theo vị trí khớp regex). */
export function foldAligned(s: string): string {
  let out = "";
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "đ" || c === "Đ") { out += "d"; continue; }
    if (c.charCodeAt(0) < 128) { out += c.toLowerCase(); continue; }
    const base = c.normalize("NFD").replace(MARKS, "");
    const ch = base.length === 0 ? " " : base[0];
    const lower = ch.toLowerCase();
    out += lower.length === 1 ? lower : ch;
  }
  return out;
}

/** Khóa so khớp: bỏ dấu, chữ thường, ký tự đặc biệt → khoảng trắng (giống seed: "12/3 Xô Viết" → "12 3 xo viet"). */
export const matchKey = (s: string | null | undefined) => foldVietnamese(s ?? "").replace(/[^a-z0-9]+/g, " ").trim();

const clean = (s: unknown): string =>
  String(s ?? "").normalize("NFC").replace(/\r\n?/g, "\n").replace(/[   \t]/g, " ").replace(/[ ]{2,}/g, " ").replace(/ *\n */g, "\n").trim();

/** Tách chuỗi theo ký tự phân cách nằm NGOÀI ngoặc đơn. */
function splitOutside(text: string, isSep: (ch: string, i: number, s: string) => number): string[] {
  const out: string[] = [];
  let depth = 0;
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    const sepLen = depth === 0 ? isSep(ch, i, text) : 0;
    if (sepLen > 0) {
      out.push(cur);
      cur = "";
      i += sepLen - 1;
      continue;
    }
    cur += ch;
  }
  out.push(cur);
  return out.map((s) => s.trim()).filter(Boolean);
}

/** Tách khối chữ nhiều dòng: xuống dòng, ";", "|", "•", " / " (gạch chéo có khoảng trắng). */
export function splitLines(text: string | null | undefined): string[] {
  const t = clean(text);
  if (!t) return [];
  return splitOutside(t, (ch, i, s) => {
    if (ch === "\n" || ch === ";" || ch === "|" || ch === "•") return 1;
    if (ch === " " && s[i + 1] === "/" && s[i + 2] === " ") return 3;
    return 0;
  }).map((l) => l.replace(/^[-–+*•]+\s*/, "").trim()).filter(Boolean);
}

const uniq = <T,>(a: T[]) => [...new Set(a)];
const letter = (i: number): string => (i < 26 ? String.fromCharCode(65 + i) : letter(Math.floor(i / 26) - 1) + String.fromCharCode(65 + (i % 26)));

/** "QUẬN BÌNH THẠNH" → "Quận Bình Thạnh" (chỉ đổi khi cả chuỗi viết hoa). */
export function prettyText(s: string): string {
  const t = s.trim();
  if (!t || t !== t.toUpperCase() || t === t.toLowerCase()) return t;
  return t.toLowerCase().replace(/(^|[\s(,.-])(\p{L})/gu, (_m, p: string, c: string) => p + c.toUpperCase());
}

const URL_RE = /https?:\/\/[^\s"'<>]+/i;
export const findUrl = (s: string | null | undefined): string | null => (s ?? "").match(URL_RE)?.[0]?.replace(/[),.;]+$/, "") ?? null;

const PHONE_RE = /(?:\+84|84|0)(?:[\s.]?\d){8,10}/;
export function findPhone(s: string | null | undefined): string | null {
  const m = (s ?? "").match(PHONE_RE);
  if (!m) return null;
  let d = m[0].replace(/\D/g, "");
  if (d.startsWith("84")) d = `0${d.slice(2)}`;
  return d.length >= 10 && d.length <= 11 ? d : null;
}

// ============================================================================
// Quận / địa chỉ
// ============================================================================

const NAMED_DISTRICTS: Record<string, string> = {
  "binh thanh": "Bình Thạnh", "go vap": "Gò Vấp", "phu nhuan": "Phú Nhuận", "tan binh": "Tân Bình", "tan phu": "Tân Phú",
  "binh tan": "Bình Tân", "thu duc": "Thủ Đức", "binh chanh": "Bình Chánh", "hoc mon": "Hóc Môn", "cu chi": "Củ Chi",
  "nha be": "Nhà Bè", "can gio": "Cần Giờ",
};
const EXTRA_ALIASES: Record<string, string> = {
  "b thanh": "binh thanh", bthanh: "binh thanh", btan: "binh tan", "b tan": "binh tan", bc: "binh chanh", hm: "hoc mon",
  nb: "nha be", cc: "cu chi", cg: "can gio", gvap: "go vap", pnhuan: "phu nhuan", tbinh: "tan binh", tphu: "tan phu",
};

/** Tên quận (cũ) TP.HCM chuẩn để hiển thị: "Q.3"/"QUẬN 3"/"q3" → "Quận 3"; "BT"/"Q.BT" → "Bình Thạnh". Không nhận ra → null. */
export function canonicalDistrict(input: string | null | undefined): string | null {
  let s = foldVietnamese(input ?? "").replace(/\(\s*cu\s*\)/g, " ").replace(/[.,]/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return null;
  s = s.replace(/^(huyen|h)\s+/, "").replace(/^(thanh pho|tp)\s+(?=thu duc$)/, "");
  s = EXTRA_ALIASES[s] ?? s;
  let n = normalizeDistrict(s);
  n = EXTRA_ALIASES[n] ?? n;
  if (/^\d{1,2}$/.test(n)) {
    const k = Number(n);
    return k >= 1 && k <= 12 ? `Quận ${k}` : null;
  }
  return NAMED_DISTRICTS[n] ?? null;
}

const WARD_RE = /^(phuong|p\.?\s*\d|p\.|xa\s|x\.\s*|thi tran|tt\.?\s)/;
const DISTRICT_PREFIX_RE = /^(quan|q\.?\s*\d|q\.|huyen|h\.\s|tp\.?\s*thu duc|thanh pho thu duc)/;
const CITY_RE = /^(tp\.?\s*)?(hcm|tphcm|tp hcm|ho chi minh|sai gon|sg)$|^(thanh pho|tp\.?)\s*(ho chi minh|hcm)$|^viet nam$/;

function normalizeWard(t: string): string {
  const s = t.trim();
  const fa = foldAligned(s);
  let m = fa.match(/^p\.?\s*(\d+)$/);
  if (m) return `Phường ${Number(m[1])}`;
  m = fa.match(/^(?:phuong|p\.)\s*/);
  if (m) return `Phường ${prettyText(s.slice(m[0].length))}`.trim();
  m = fa.match(/^(?:xa|x\.)\s*/);
  if (m) return `Xã ${prettyText(s.slice(m[0].length))}`.trim();
  return prettyText(s);
}

function districtFromToken(t: string): string | null {
  const ft = foldVietnamese(t).trim();
  if (!ft || ft === "tp" || ft === "tp.") return null;
  if (DISTRICT_PREFIX_RE.test(ft)) return canonicalDistrict(t);
  if (/^[A-ZĐ][A-ZĐa-zâ]{1,4}$/.test(t.trim()) && t.trim().length <= 5) return canonicalDistrict(t); // BT, GV, PN, TB, BTân
  const n = normalizeDistrict(t);
  return NAMED_DISTRICTS[n] ?? null;
}

export type AddressParts = { street: string; full: string; wardNew: string | null; wardOld: string | null; district: string | null };

/**
 * Tách địa chỉ: "12/3 Xô Viết Nghệ Tĩnh, BT" → street "12/3 Xô Viết Nghệ Tĩnh", quận Bình Thạnh;
 * "1269 Văn Tiến Dũng - Bình Hưng (Xã Bình Hưng, Huyện Bình Chánh (cũ))" → phường mới Bình Hưng, phường cũ Xã Bình Hưng, quận Bình Chánh.
 */
export function parseAddress(raw: string | null | undefined): AddressParts | null {
  let text = clean(raw).replace(/\n/g, ", ");
  if (!text) return null;
  let wardOld: string | null = null;
  let wardNew: string | null = null;
  let district: string | null = null;
  let hasOld = false;
  text = text.replace(/\(((?:[^()]|\([^()]*\))*)\)/g, (m, inner: string) => {
    const fi = foldVietnamese(inner);
    if (!/\bcu\b|phuong|\bxa\b|quan|huyen|\bp\.|\bq\./.test(fi)) return m;
    hasOld = true;
    for (const tok of inner.split(",")) {
      const t = tok.replace(/\(\s*cũ\s*\)/gi, "").replace(/(^|\s)cũ(\s|$)/gi, " ").replace(/^\s*cũ\s*:\s*/i, "").trim();
      if (!t) continue;
      const ft = foldVietnamese(t);
      if (WARD_RE.test(ft)) wardOld ??= normalizeWard(t);
      else district ??= canonicalDistrict(t) ?? (DISTRICT_PREFIX_RE.test(ft) ? prettyText(t.replace(/^(quận|huyện|q\.|h\.)\s*/i, "")) : null);
    }
    return " ";
  }).replace(/\s+/g, " ").trim();

  const tokens = text.split(/\s*,\s*|\s+[-–]\s+/).map((t) => t.trim()).filter(Boolean);
  if (!tokens.length) return null;
  let street = tokens[0];
  const extra: string[] = [];
  for (const t of tokens.slice(1)) {
    const ft = foldVietnamese(t);
    if (CITY_RE.test(ft)) continue;
    if (WARD_RE.test(ft)) {
      const w = normalizeWard(t);
      if (/\d/.test(w)) wardOld ??= w;
      else wardNew ??= w;
      continue;
    }
    const d = districtFromToken(t);
    if (d) { district ??= d; continue; }
    if (hasOld && !wardNew) { wardNew = prettyText(t); continue; }
    extra.push(t);
  }
  // Viết tắt dính cuối: "47 Bùi Đình Túy BT", "35 Võ Văn Tần Q.3"
  const tail = street.match(/^(.*\S)\s+(Q\.?\s?\d{1,2}|BT|GV|PN|TB|TĐ|BTân|BC|HM|NB)$/) ?? street.match(/^(.*\S)\s+((?:quận|q\.)\s*\d{1,2})$/i);
  if (tail) {
    const d = canonicalDistrict(tail[2]);
    if (d) { district ??= d; street = tail[1]; }
  }
  if (extra.length) street = [street, ...extra].join(", ");
  street = street.replace(/[,\s-]+$/, "").trim();
  if (!street) return null;
  const full = uniq([street, wardNew ?? wardOld, district].filter((x): x is string => !!x)).join(", ");
  return { street, full, wardNew, wardOld, district };
}

// ============================================================================
// Giá · diện tích · loại phòng · đặc điểm · ngày trống
// ============================================================================

function singleMoney(text: string): { v: number; info?: string } | null {
  const t = text.trim();
  if (!t) return null;
  const m = parseMoney(t);
  let v: number | null = m;
  if (v === null) {
    const dec = t.replace(/\s|đ|₫/gi, "").match(/^(\d+)[.,](\d{1,2})$/);
    if (dec) v = Number(`${dec[1]}.${dec[2]}`);
  }
  if (v === null || !Number.isFinite(v) || v <= 0) return null;
  if (v <= 500) return { v: Math.round(v * 1_000_000), info: `Giá "${t}" được hiểu là ${formatVND(Math.round(v * 1_000_000))}` };
  if (v >= 1_000 && v < 100_000) return { v: Math.round(v * 1_000), info: `Giá "${t}" được hiểu là ${formatVND(Math.round(v * 1_000))} (đơn vị nghìn)` };
  return { v: Math.round(v) };
}

/** Đọc giá: "3.800.000 đ", "4tr1", "10,000,000", "6.5" (triệu), "5tr - 5tr5" (khoảng → lấy mức thấp). */
export function parsePrice(text: string | null | undefined): { value: number | null; note?: string; info?: string } {
  let t = clean(text).replace(/\n/g, " ");
  if (!t) return { value: null };
  if (/lien he|thoa thuan|\bcall\b|\bib\b|inbox/.test(foldVietnamese(t))) return { value: null };
  t = t.replace(/\/\s*(tháng|thang|th|phòng|phong|căn|can)\b.*$/i, "").replace(/^(giá|gia)\s*:?\s*/i, "").replace(/\s*(vnđ|vnd)\s*$/i, "").trim();
  const range = t.match(/^(.+?)\s*(?:-|–|—|~|đến|tới)\s*(.+)$/i);
  if (range) {
    const a = singleMoney(range[1]);
    const b = singleMoney(range[2]);
    if (a && b) {
      const lo = Math.min(a.v, b.v), hi = Math.max(a.v, b.v);
      return { value: lo, note: `Khoảng giá ${formatVND(lo)} – ${formatVND(hi)}` };
    }
  }
  const s = singleMoney(t);
  return s ? { value: s.v, info: s.info } : { value: null };
}

/** "22m²", "40m2", "22,5 m2", "3x5m" → số m². */
export function parseArea(text: string | null | undefined): number | null {
  const t = clean(text).toLowerCase().replace(/,/g, ".");
  if (!t) return null;
  const mul = t.match(/(\d+(?:\.\d+)?)\s*m?\s*[x×*]\s*(\d+(?:\.\d+)?)/);
  let v: number | null = null;
  if (mul) v = Number(mul[1]) * Number(mul[2]);
  else {
    const m = t.match(/(\d+(?:\.\d+)?)/);
    if (m) v = Number(m[1]);
  }
  if (v === null || !Number.isFinite(v) || v < 3 || v > 10_000) return null;
  return Math.round(v * 100) / 100;
}

/** Loại phòng → key ROOM_TYPES. null nếu không nhận ra. */
export function parseRoomType(text: string | null | undefined): { type: string; info?: string } | null {
  const f = ` ${matchKey(text)} `;
  if (f.trim() === "") return null;
  if (/ (mat bang|mb|mat tien|kiot|ki ot|kiosk|shophouse|van phong) /.test(f)) return { type: "mat_bang" };
  if (/ (nguyen can|nha nguyen can|nha rieng|nha pho) /.test(f)) return { type: "nguyen_can" };
  if (/ (sleepbox|sleep box|ktx|ky tuc xa|giuong tang|dorm|homestay) /.test(f)) return { type: "sleepbox" };
  if (/ (duplex|dup lex) /.test(f)) return { type: "duplex" };
  const pn = f.match(/ (\d) ?(pn|phong ngu|br|bedroom|bedrooms|ngu) /);
  if (pn) {
    const n = Number(pn[1]);
    if (n >= 3) return { type: "2pn", info: `${n} phòng ngủ — danh mục chưa có, tạm xếp 2PN` };
    if (n === 2) return { type: "2pn" };
    if (n === 1) return { type: "1pn" };
  }
  if (/ (mot phong ngu) /.test(f)) return { type: "1pn" };
  if (/ (hai phong ngu) /.test(f)) return { type: "2pn" };
  if (/ (gac lung|gac xep|co gac|gac|loft) /.test(f)) return { type: "gac_lung" };
  if (/ (studio|stu|can ho mini|ccmn|chung cu mini) /.test(f)) return { type: "studio" };
  if (/ (phong tro|nha tro|phong thuong|phong don|tro|phong) /.test(f)) return { type: "phong_tro" };
  return null;
}

/** Loại hình BĐS suy từ loại phòng (+ gợi ý từ dòng mô tả tòa). */
export function propertyTypeFor(roomType: string, hint?: string | null): string {
  if (roomType === "phong_tro" || roomType === "sleepbox") return "nha_tro";
  if (roomType === "mat_bang") return "mat_bang";
  if (roomType === "nguyen_can") return "nha_nguyen_can";
  return hint && hint !== "mat_bang" && hint !== "nha_nguyen_can" ? hint : "chdv";
}

const NEG_RE = /(^|[^a-z0-9])(ko|k|khong|khg|kh|cam|no|hong|not|han che|tu choi)([^a-z0-9]|$)/;

/** Từ chối (ko/không/cấm...) đứng trước từ khóa trong cùng mệnh đề? */
function negatedAt(fa: string, idx: number): boolean {
  let start = 0;
  for (const sep of [",", ".", ";", ":", "(", "+", "&", "\n"]) start = Math.max(start, fa.lastIndexOf(sep, idx - 1) + 1);
  start = Math.max(start, idx - 28);
  return NEG_RE.test(fa.slice(start, idx));
}

type Features = Record<string, string>;

/** Đặc điểm phòng: cửa sổ, ban công, nội thất, bếp, máy giặt. */
export function parseRoomFeatures(text: string | null | undefined, opts: { column?: "furniture" | "window" } = {}): Features {
  const out: Features = {};
  const src = clean(text);
  if (!src) return out;
  const fa = foldAligned(src);
  // Cửa sổ
  if (/gieng\s*troi/.test(fa)) out.window = "gieng_troi";
  else {
    const m = fa.match(/cua\s*so/);
    if (m && m.index !== undefined) {
      out.window = negatedAt(fa, m.index) || /cua\s*so\s*(hanh\s*lang|trong\s*nha|thong\s*hanh\s*lang|ao)/.test(fa) ? "khong" : "troi";
    } else if (opts.column === "window") {
      if (/^\s*(co|yes|x|v)\s*$/.test(fa)) out.window = "troi";
      else if (/^\s*(khong|ko|no|k)\s*$/.test(fa)) out.window = "khong";
    }
  }
  // Ban công
  const bc = fa.match(/ban\s*cong|ban\s*col|bancol|balcony|lo\s*gia|logia/);
  if (bc && bc.index !== undefined) out.balcony = negatedAt(fa, bc.index) ? "khong" : "co";
  // Nội thất
  if (/(full|day\s*du|du)\s*(noi\s*that|nt\b|do\b)|noi\s*that\s*(full|day\s*du)|furnished/.test(fa) || (opts.column === "furniture" && /\bfull\b|day\s*du/.test(fa))) out.furniture = "full";
  else if (/noi\s*that\s*co\s*ban/.test(fa)) out.furniture = "co_ban";
  else if (opts.column === "furniture" && /co\s*ban/.test(fa)) out.furniture = "co_ban";
  else if (/(khong|ko)\s*(co\s*)?noi\s*that|nha\s*trong\b|trong\s*tron/.test(fa) || (opts.column === "furniture" && /^\s*(khong|ko|trong)\s*$/.test(fa))) out.furniture = "trong";
  // Bếp
  if (/bep\s*rieng/.test(fa)) out.kitchen = "rieng";
  else if (/bep\s*chung/.test(fa)) out.kitchen = "chung";
  else { const k = fa.match(/\bbep\b/); if (k && k.index !== undefined && negatedAt(fa, k.index)) out.kitchen = "khong"; }
  // Máy giặt
  if (/may\s*giat\s*rieng/.test(fa)) out.washer = "rieng";
  else if (/may\s*giat\s*chung/.test(fa)) out.washer = "chung";
  else { const w = fa.match(/may\s*giat/); if (w && w.index !== undefined && negatedAt(fa, w.index)) out.washer = "khong"; }
  return out;
}

const POLICY_FEATURES: { key: "ev" | "pet" | "foreigner"; re: RegExp }[] = [
  { key: "ev", re: /xe\s*(may\s*)?dien|xe\s*dap\s*dien|\bvinfast\b/ },
  { key: "pet", re: /\bpets?\b|thu\s*cung|cho\s*meo|nuoi\s*(cho|meo|thu)/ },
  { key: "foreigner", re: /nuoc\s*ngoai|\bforeigners?\b|ngoai\s*quoc|\bexpats?\b/ },
];

export type PolicyParts = {
  contact: string | null;
  commissionText: string | null;
  commissionPct: number | null;
  depositMonths: number | null;
  features: Features; // ev / pet / foreigner / freeHours + đặc điểm phòng nhắc trong khối chính sách
  lines: string[]; // phần chữ còn lại (vd "BỎ CỌC KO CHIA")
  policyLike: boolean; // có ít nhất 1 thông tin chính sách (liên hệ, hoa hồng, cọc, pet/xe điện/nước ngoài/giờ giấc)
};

const emptyPolicy = (): PolicyParts => ({ contact: null, commissionText: null, commissionPct: null, depositMonths: null, features: {}, lines: [], policyLike: false });

/**
 * Tách khối chính sách: "Xem phòng liên hệ: 0900… Dung / Hoa hồng 40-80% / Cọc 1 tháng / ko xe điện / ko pet /
 * ko người nước ngoài / BỎ CỌC KO CHIA" → contact, commissionText "40–80%", commissionPct 40, depositMonths 1,
 * features { ev: khong, pet: khong, foreigner: khong }, lines ["BỎ CỌC KO CHIA"].
 */
export function parsePolicy(text: string | null | undefined): PolicyParts {
  const out = emptyPolicy();
  const contacts: string[] = [];
  for (const line of splitLines(text)) {
    const fa = foldAligned(line);
    let consumed = false;

    // Hoa hồng
    const hh = fa.match(/(?:^|[^a-z0-9])(hoa\s*hong|hh|commission)\b\s*[:\-]?\s*/);
    if (hh && hh.index !== undefined) {
      const tail = line.slice(hh.index + hh[0].length).trim();
      if (/\d|nua\s*thang/.test(foldVietnamese(tail))) {
        out.commissionText ??= tail.replace(/(\d+)\s*%?\s*(?:-|–|—|~|đến|tới)\s*(\d+)/gi, "$1–$2").replace(/\s+/g, " ").slice(0, 80);
        const ft = foldVietnamese(tail);
        const r = ft.match(/(\d{1,3})\s*%?\s*(?:-|–|—|~|den|toi)\s*\d{1,3}\s*%/) ?? ft.match(/(\d{1,3})(?:[.,]\d+)?\s*%/);
        let pct: number | null = r ? Number(r[1]) : null;
        if (pct === null) {
          const mo = ft.match(/(\d+(?:[.,]\d+)?)\s*(thang|th)\b/);
          if (mo) pct = Math.round(Number(mo[1].replace(",", ".")) * 100);
          else if (/nua\s*thang/.test(ft)) pct = 50;
        }
        if (pct !== null && pct > 0 && pct <= 300) out.commissionPct ??= pct;
        consumed = true;
      }
    }
    // Cọc
    const dep = fa.match(/\bcoc\b\s*:?\s*(\d+(?:[.,]\d)?)\s*(thang|th|t)\b/) ?? fa.match(/(\d+(?:[.,]\d)?)\s*(thang|th)\s*coc\b/);
    if (dep) {
      const months = Number(dep[1].replace(",", "."));
      if (months > 0 && months <= 12) { out.depositMonths ??= months; consumed = true; }
    }
    // Liên hệ xem phòng
    const phone = findPhone(line);
    const contactPrefix = fa.match(/^\s*(xem\s*phong\s*)?(lien\s*he|lh\b|sdt|s\.d\.t|hotline|zalo|goi|call|dan\s*khach)\s*(xem\s*phong)?\s*[:\-.]?\s*/);
    if (phone || (contactPrefix && contactPrefix[0].trim())) {
      let c = line;
      if (contactPrefix && contactPrefix[0].trim()) c = line.slice(contactPrefix[0].length);
      else {
        const p2 = fa.match(/^\s*xem\s*phong\s*[:\-]?\s*/);
        if (p2 && p2[0].trim()) c = line.slice(p2[0].length);
      }
      c = c.trim();
      if (c && !hh) { contacts.push(c); consumed = true; }
    }
    // Chính sách: xe điện, thú cưng, người nước ngoài, giờ giấc
    for (const { key, re } of POLICY_FEATURES) {
      const m = fa.match(re);
      if (m && m.index !== undefined) {
        out.features[key] ??= negatedAt(fa, m.index) ? "khong" : "co";
        consumed = true;
      }
    }
    if (/gio\s*giac\s*tu\s*do|tu\s*do\s*gio\s*giac|gio\s*tu\s*do|(khong|ko)\s*chung\s*chu|ra\s*vao\s*tu\s*do|free\s*time/.test(fa)) {
      out.features.freeHours ??= "tu_do"; consumed = true;
    } else if (/dong\s*cua\s*\d|gio\s*giac\s*\d|ve\s*truoc\s*\d|gio\s*dong\s*cong/.test(fa)) {
      out.features.freeHours ??= "gio_giac"; consumed = true;
    }
    if (consumed) out.policyLike = true;
    // Đặc điểm phòng nhắc trong khối chữ (không coi là "đã dùng" để giữ lại mô tả)
    for (const [k, v] of Object.entries(parseRoomFeatures(line))) out.features[k] ??= v;
    if (!consumed) out.lines.push(line);
  }
  if (contacts.length) out.contact = uniq(contacts).join(" · ").slice(0, 300);
  return out;
}

function mergePolicy(into: PolicyParts, p: PolicyParts) {
  into.contact ??= p.contact;
  into.commissionText ??= p.commissionText;
  into.commissionPct ??= p.commissionPct;
  into.depositMonths ??= p.depositMonths;
  for (const [k, v] of Object.entries(p.features)) into.features[k] ??= v;
  into.lines = uniq([...into.lines, ...p.lines]);
  into.policyLike ||= p.policyLike;
}

function isoDate(y: number, m: number, d: number): string | null {
  if (m < 1 || m > 12 || d < 1) return null;
  const dim = new Date(Date.UTC(y, m, 0)).getUTCDate();
  if (d > dim) return null;
  return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
}

/** "1/12" + ngày nhập → năm gần nhất ≥ ngày nhập (cho phép trễ 45 ngày: sheet cũ ghi ngày vừa qua = đã trống). */
export function inferDate(d: number, m: number, y: number | null, importDate: string): string | null {
  if (y !== null) return isoDate(y < 100 ? 2000 + y : y, m, d);
  const iy = Number(importDate.slice(0, 4));
  const cand = isoDate(iy, m, d);
  if (cand && cand >= addDays(importDate, -45)) return cand;
  return isoDate(iy + 1, m, d);
}

function findDate(text: string, importDate: string): string | null {
  const f = foldVietnamese(text);
  const m = f.match(/(?:^|[^\d])(\d{1,2})\s*[/.-]\s*(\d{1,2})(?:\s*[/.-]\s*(\d{4}|\d{2}))?(?!\d)/);
  if (m) return inferDate(Number(m[1]), Number(m[2]), m[3] ? Number(m[3]) : null, importDate);
  const rel = f.match(/(dau|giua|cuoi)\s*thang\s*(\d{1,2})\b/);
  if (rel) {
    const mo = Number(rel[2]);
    const first = inferDate(1, mo, null, importDate);
    if (!first) return null;
    if (rel[1] === "dau") return first;
    if (rel[1] === "giua") return `${first.slice(0, 8)}15`;
    const y = Number(first.slice(0, 4));
    return isoDate(y, mo, new Date(Date.UTC(y, mo, 0)).getUTCDate());
  }
  const th = f.match(/\bthang\s*(\d{1,2})\b/);
  if (th) return inferDate(1, Number(th[1]), null, importDate);
  return null;
}

/** "1/12 trống", "trống sẵn", "Đang thuê", "08/04 Trống", "sắp trống" → trạng thái + ngày trống. */
export function parseAvailability(text: string | null | undefined, importDate: string): { status: ListingStatus; availableFrom: string | null; known: boolean } {
  const f = foldVietnamese(clean(text));
  if (!f) return { status: "available", availableFrom: null, known: false };
  const date = findDate(f, importDate);
  if (/\bcoc\b|da\s*dat/.test(f) && !/trong/.test(f)) return { status: "rented", availableFrom: null, known: true };
  const rented = /dang\s*thue|da\s*thue|da\s*cho\s*thue|dang\s*o\b|co\s*khach|co\s*nguoi\s*o|het\s*phong|\bfull\b|\bhet\b|\bsold\b|\brented\b/.test(f);
  if (rented) {
    if (date && date > importDate) return { status: "soon", availableFrom: date, known: true };
    return { status: "rented", availableFrom: null, known: true };
  }
  if (/ngung|tam\s*dung|khong\s*ban|ko\s*ban|dung\s*ban|sua\s*chua|bao\s*tri/.test(f)) return { status: "inactive", availableFrom: null, known: true };
  if (date) return date > importDate ? { status: "soon", availableFrom: date, known: true } : { status: "available", availableFrom: null, known: true };
  if (/sap\s*trong|sap\s*co|\bsap\b|du\s*kien/.test(f)) return { status: "soon", availableFrom: null, known: true };
  return { status: "available", availableFrom: null, known: /trong|san|ngay|\bcon\b|available|vao\s*o/.test(f) };
}

// ============================================================================
// Mã phòng
// ============================================================================

export type CodeEntry = { code: string; extra: string | null; bad: boolean };

function cleanCodeToken(p: string): CodeEntry | null {
  const fa = foldAligned(p);
  const pre = fa.match(/^\s*(?:phong\s+|p\.\s*|can\s+|ma\s+)?/);
  const rest = p.slice(pre ? pre[0].length : 0).trim();
  const tok = rest.match(/^[^\s(),;:]+/);
  if (!tok) return null;
  const code = tok[0].replace(/[.\-_]+$/, "");
  if (!code) return null;
  const extra = rest.slice(tok[0].length).replace(/[()]/g, " ").replace(/^[\s\-–:]+/, "").replace(/\s+/g, " ").trim() || null;
  const bad = code.length > 12 || (!/\d/.test(code) && code.length > 4);
  return { code, extra, bad };
}

/** Ô mã có thể chứa nhiều phòng: "501, G03" → 2 mã; "501 (1/12 trống)" → mã + thông tin trống riêng. */
export function splitCodes(text: string | null | undefined): CodeEntry[] {
  const t = clean(text);
  if (!t) return [];
  const parts = splitOutside(t, (ch, i, s) => {
    if (",;\n&+".includes(ch)) return 1;
    if (ch === " " && /^ (và|va|and) /i.test(s.slice(i, i + 5))) return s.slice(i).match(/^ (và|va|and) /i)![0].length;
    return 0;
  }).flatMap((p) => (/^[A-Za-z]{0,3}\.?\s?\d{1,4}[A-Za-z]?(\s*\/\s*[A-Za-z]{0,3}\.?\s?\d{1,4}[A-Za-z]?)+$/.test(p) ? p.split("/") : [p]));
  return parts.map(cleanCodeToken).filter((x): x is CodeEntry => !!x);
}

/** Mã phòng nằm trong ghi chú: "502 (08/04 Trống)", "102 - trống sẵn" (mỗi dòng/đoạn 1 phòng). */
function extractNoteCodes(note: string): { codes: CodeEntry[]; rest: string[] } {
  const codes: CodeEntry[] = [];
  const rest: string[] = [];
  for (const line of splitLines(note)) {
    const parts = splitOutside(line, (ch) => (ch === "," ? 1 : 0));
    let leading = true;
    const remain: string[] = [];
    for (const p of parts) {
      const m = leading ? p.match(/^\s*(?:phòng\s+|phong\s+|p\.\s*)?([A-Za-z]{0,3}\d{1,4}[A-Za-z]{0,2})(?=\s*(?:$|\(|[-–:]))\s*(.*)$/i) : null;
      if (m) {
        const extra = m[2].replace(/[()]/g, " ").replace(/^[\s\-–:]+/, "").replace(/\s+/g, " ").trim() || null;
        codes.push({ code: m[1], extra, bad: false });
      } else {
        leading = false;
        remain.push(p);
      }
    }
    if (remain.length) rest.push(remain.join(", "));
  }
  return { codes, rest };
}

// ============================================================================
// Kết quả
// ============================================================================

export type ListingDraft = {
  externalCode: string | null;
  buildingName: string | null;
  address: string | null;
  wardNew: string | null;
  wardOld: string | null;
  districtOld: string | null;
  propertyType: string;
  roomType: string;
  areaM2: number | null;
  price: number | null;
  priceNote: string | null;
  depositMonths: number | null;
  serviceFeeNote: string | null;
  status: ListingStatus;
  availableFrom: string | null;
  features: Features;
  commissionText: string | null;
  commissionPct: number | null;
  photosUrl: string | null;
  contactNote: string | null;
  note: string | null;
};

export type RowFlags = {
  priceRaw: string | null; // chữ trong ô giá khi không đọc được
  roomTypeRaw: string | null;
  roomTypeKnown: boolean;
  dedupeBase: string; // địa chỉ (phần số nhà + đường) hoặc tên tòa dùng làm khóa
  badCode: string | null;
  duplicateRows: number[];
  propertyHint: string | null;
  /** Chữ trong ô quận không khớp danh mục quận (vd "ko pet" do ô nhiều dòng bị tách sai) */
  districtUnknown?: string | null;
};

export type RowEdit = {
  price?: number | null;
  roomType?: string;
  districtOld?: string | null;
  externalCode?: string | null;
  /** auto = theo phân tích; import = nhập dù có cảnh báo; skip = bỏ qua */
  action?: "auto" | "import" | "skip";
};

export type ImportAction = "create" | "update" | "skip" | "review";

export type NormalizedRow = {
  key: string; // `${sourceRow}:${part}` — ổn định giữa các lần phân tích lại (để giữ sửa tay)
  sourceRow: number; // số dòng trong file (1-based)
  part: number; // thứ tự khi 1 ô chứa nhiều mã
  raw: Record<string, string>;
  listing: ListingDraft;
  dedupeKey: string;
  flags: RowFlags;
  issues: string[]; // cảnh báo → "review"
  infos: string[]; // ghi chú thông tin, không chặn
  action: ImportAction;
  edit?: RowEdit;
  listingId?: string | null;
};

export type ColumnInfo = { index: number; letter: string; header: string; field: FieldKey | null; auto: boolean; samples: string[] };

export type BuildingInfo = {
  title: string | null;
  buildingName: string | null;
  addressRaw: string | null;
  contact: string | null;
  mapUrl: string | null;
  propertyType: string | null;
  features: Features;
  policy: PolicyParts;
  notes: string[];
};

export type NormalizeOptions = {
  /** Ngày nhập YYYY-MM-DD (suy ra năm cho "1/12"). */
  importDate: string;
  /** Ghi đè dòng header (0-based); -1 = file không có dòng tiêu đề. */
  headerRow?: number | null;
  /** Ghi đè mapping: chỉ số cột → trường (null = bỏ qua cột). */
  mapping?: Record<number, FieldKey | null> | null;
  /** Nhập cả phòng đang thuê (làm dữ liệu giá) thay vì bỏ qua. */
  includeRented?: boolean;
  /** Loại phòng mặc định khi file không ghi (không cảnh báo). */
  defaultRoomType?: string | null;
  /** Sửa tay theo key dòng, áp lại sau mỗi lần phân tích. */
  edits?: Record<string, RowEdit> | null;
};

export type NormalizeResult = {
  headerRow: number; // -1 nếu không có
  dataStart: number;
  columns: ColumnInfo[];
  building: BuildingInfo;
  rows: NormalizedRow[];
  stats: Record<ImportAction, number> & { total: number };
};

// ============================================================================
// Lưới & header
// ============================================================================

const MAX_ROWS = 5_000;
const MAX_COLS = 60;

/** Chuẩn hóa lưới: chuỗi, bỏ khoảng trắng thừa, bỏ dòng/cột trống ở cuối. */
export function cleanGrid(input: unknown[][]): string[][] {
  const rows = input.slice(0, MAX_ROWS).map((r) => (Array.isArray(r) ? r.slice(0, MAX_COLS).map(clean) : []));
  while (rows.length && rows[rows.length - 1].every((c) => !c)) rows.pop();
  let width = 0;
  for (const r of rows) {
    let w = r.length;
    while (w > 0 && !r[w - 1]) w--;
    width = Math.max(width, w);
  }
  return rows.map((r) => Array.from({ length: width }, (_, i) => r[i] ?? ""));
}

function headerMatches(row: string[]): number {
  const fields = new Set<FieldKey>();
  for (const c of row) {
    const m = matchHeader(c);
    if (m && m.field !== "stt") fields.add(m.field);
  }
  return fields.size;
}

/** Dòng header = dòng đầu tiên trong 12 dòng đầu khớp ≥ 3 từ đồng nghĩa (không có thì lấy dòng khớp ≥ 2 nhiều nhất). */
export function detectHeaderRow(grid: string[][]): number {
  let best = -1, bestScore = 1;
  for (let r = 0; r < Math.min(12, grid.length); r++) {
    const score = headerMatches(grid[r]);
    if (score >= 3) return r;
    if (score > bestScore) { best = r; bestScore = score; }
  }
  return best;
}

/** Header 2 tầng (ô gộp "GIÁ" phía trên "Giá thuê | HĐ 12 tháng"): dòng ngay dưới chỉ gồm ô khớp từ đồng nghĩa. */
function subHeaderRow(grid: string[][], headerRow: number): boolean {
  const next = grid[headerRow + 1];
  if (!next) return false;
  const filled = next.filter(Boolean);
  if (!filled.length || filled.length > next.length - 1) return false;
  return filled.every((c) => matchHeader(c) !== null);
}

const SNIFF: { field: FieldKey; re: RegExp }[] = [
  { field: "window", re: /cua\s*so|ban\s*cong|bancol|ban\s*col|gieng\s*troi|balcony/ },
  { field: "photos", re: /https?:\/\/|bam\s*de\s*xem|xem\s*anh|xem\s*hinh|\blink\b|click/ },
  { field: "area", re: /^\s*\d+(?:[.,]\d+)?\s*(m2|m²|m)\s*$/ },
  { field: "furniture", re: /noi\s*that|full\s*do/ },
];

function sniffColumn(values: string[]): FieldKey | null {
  const vals = values.filter(Boolean).slice(0, 40);
  if (vals.length < 1) return null;
  for (const { field, re } of SNIFF) {
    const hit = vals.filter((v) => re.test(foldVietnamese(v))).length;
    if (hit / vals.length >= 0.6) return field;
  }
  return null;
}

const SINGLE_FIELDS = new Set<FieldKey>(["district", "ward", "building", "code", "area", "floor", "count", "stt"]);

function autoMap(labels: string[], dataRows: string[][]): (FieldKey | null)[] {
  const fields: (FieldKey | null)[] = labels.map(() => null);
  const prices: { c: number; score: number }[] = [];
  labels.forEach((label, c) => {
    const m = matchHeader(label);
    if (!m) return;
    if (m.field === "price") prices.push({ c, score: m.score });
    else fields[c] = m.field;
  });
  if (prices.length) {
    const best = [...prices].sort((a, b) => b.score - a.score || a.c - b.c)[0];
    for (const p of prices) fields[p.c] = p.c === best.c ? "price" : "priceAlt";
  }
  // Trường đơn bị trùng → cột sau thành ghi chú
  const seen = new Set<FieldKey>();
  fields.forEach((f, c) => {
    if (!f || !SINGLE_FIELDS.has(f)) return;
    if (seen.has(f)) fields[c] = f === "stt" ? null : "note";
    seen.add(f);
  });
  // Cột không tên / không nhận ra → đoán theo nội dung (vd cột cửa sổ không có tiêu đề)
  labels.forEach((_l, c) => {
    if (fields[c]) return;
    const f = sniffColumn(dataRows.map((r) => r[c] ?? ""));
    if (f && !(SINGLE_FIELDS.has(f) && fields.includes(f)) && !(f === "photos" && fields.includes("photos"))) fields[c] = f;
  });
  return fields;
}

// ============================================================================
// Dòng mô tả tòa (phía trên header)
// ============================================================================

const GENERIC_TITLE = /(toa\s*nha|can\s*ho\s*dich\s*vu|can\s*ho|chdv|nha\s*tro|phong\s*tro|cho\s*thue|danh\s*sach|phong\s*trong|cap\s*nhat|gio\s*hang|bang\s*gia|mat\s*bang|nguyen\s*can|thang\s*\d+|ngay|nam\s*\d+|\d+\s*[/.-]\s*\d+(\s*[/.-]\s*\d+)?|[^a-z0-9 ]+)/g;

export function parsePreamble(rows: string[][]): BuildingInfo {
  const info: BuildingInfo = { title: null, buildingName: null, addressRaw: null, contact: null, mapUrl: null, propertyType: null, features: {}, policy: emptyPolicy(), notes: [] };
  const lines = rows.flatMap((r) => r.filter(Boolean)).flatMap((c) => splitLines(c));
  lines.forEach((line, i) => {
    const fa = foldAligned(line);
    const addr = fa.match(/^\s*(dia\s*chi|d\/c|dc)\s*[:\-]\s*/);
    if (addr) { info.addressRaw ??= line.slice(addr[0].length).trim(); return; }
    if (/^\s*(vi\s*tri|ban\s*do|google\s*maps?|maps?|link\s*map)\b/.test(fa) || /maps\.app\.goo\.gl|goo\.gl\/maps|google\.[a-z.]+\/maps/.test(fa)) {
      info.mapUrl ??= findUrl(line) ?? line.replace(/^[^:]*:\s*/, "");
      return;
    }
    const p = parsePolicy(line);
    if (p.policyLike) { mergePolicy(info.policy, p); return; }
    const kind = /mat\s*bang/.test(fa) ? "mat_bang" : /nguyen\s*can/.test(fa) ? "nha_nguyen_can" : /nha\s*tro\b|phong\s*tro\b/.test(fa) ? "nha_tro" : /can\s*ho\s*dich\s*vu|chdv|can\s*ho/.test(fa) ? "chdv" : null;
    if (i === 0 && !info.title && (kind || /toa\s*nha|danh\s*sach|cho\s*thue|gio\s*hang|bang\s*gia/.test(fa) || line === line.toUpperCase())) {
      info.title = line;
      info.propertyType ??= kind;
      const rest = foldVietnamese(line).replace(GENERIC_TITLE, " ").replace(/\s+/g, " ").trim();
      if (rest.length >= 3) info.buildingName = prettyText(line);
      return;
    }
    const feats = parseRoomFeatures(line, /noi\s*that/.test(fa) ? { column: "furniture" } : {});
    for (const [k, v] of Object.entries(feats)) info.features[k] ??= v;
    info.notes.push(line);
  });
  info.contact = info.policy.contact;
  return info;
}

// ============================================================================
// Chuẩn hóa chính
// ============================================================================

type Cell = { field: FieldKey; label: string; value: string };

type PassRow = {
  r: number;
  cells: Cell[];
  district: string | null;
  address: string | null;
  building: string | null;
  ward: string | null;
  serviceFee: string | null;
  groupKey: string;
  emits: boolean;
  own: PolicyParts; // chính sách của chính dòng (ghi chú + cột hoa hồng/cọc/liên hệ)
  ownRowLines: string[]; // ghi chú riêng của dòng (không phải chính sách)
  ownRowFeatures: Features;
  noteCodes: CodeEntry[];
};

const valOf = (cells: Cell[], f: FieldKey) => cells.find((c) => c.field === f && c.value)?.value ?? "";
const valsOf = (cells: Cell[], f: FieldKey) => cells.filter((c) => c.field === f && c.value);
const joinOf = (cells: Cell[], f: FieldKey) => valsOf(cells, f).map((c) => c.value).join("\n");

/** Khóa chống trùng = matchKey(địa chỉ) + "#" + matchKey(mã); không có mã thì dùng giá + diện tích. */
export function makeDedupeKey(base: string, code: string | null, price: number | null, area: number | null): string {
  const b = matchKey(base);
  const c = code ? matchKey(code) : "";
  return `${b}#${c || `p${price ?? 0}-a${area ?? 0}`}`;
}

export function normalizeGrid(input: unknown[][], opts: NormalizeOptions): NormalizeResult {
  const grid = cleanGrid(input);
  const width = grid[0]?.length ?? 0;
  const headerRow = opts.headerRow !== undefined && opts.headerRow !== null && opts.headerRow >= -1 && opts.headerRow < grid.length
    ? opts.headerRow
    : detectHeaderRow(grid);
  const hasSub = headerRow >= 0 && subHeaderRow(grid, headerRow);
  const dataStart = headerRow < 0 ? 0 : headerRow + (hasSub ? 2 : 1);
  const labels = Array.from({ length: width }, (_, c) => {
    if (headerRow < 0) return "";
    const top = grid[headerRow][c] ?? "";
    const sub = hasSub ? grid[headerRow + 1][c] ?? "" : "";
    return sub || top;
  });
  const dataRows = grid.slice(dataStart);
  const auto = autoMap(labels, dataRows);
  const fields = auto.map((f, c) => {
    const o = opts.mapping?.[c];
    return o === undefined ? f : o;
  });
  const columns: ColumnInfo[] = labels.map((header, c) => ({
    index: c,
    letter: letter(c),
    header,
    field: fields[c],
    auto: opts.mapping?.[c] === undefined,
    samples: uniq(dataRows.map((r) => r[c]).filter(Boolean)).slice(0, 3).map((s) => (s.length > 60 ? `${s.slice(0, 57)}…` : s)),
  }));
  const building = parsePreamble(grid.slice(0, Math.max(0, headerRow)));
  const hasAddressCol = fields.includes("address") || fields.includes("building");

  // Tên khóa cho dữ liệu gốc
  const rawKeys: string[] = [];
  labels.forEach((l, c) => {
    let k = l.replace(/\s+/g, " ").trim() || `Cột ${letter(c)}`;
    let n = 2;
    while (rawKeys.includes(k)) k = `${l || `Cột ${letter(c)}`} (${n++})`;
    rawKeys.push(k);
  });

  // ---- Lượt 1: điền xuống ngữ cảnh, xác định dòng phát sinh tin ----
  const pass: PassRow[] = [];
  const ctx = { district: null as string | null, address: null as string | null, building: null as string | null, ward: null as string | null, serviceFee: null as string | null };
  for (let r = dataStart; r < grid.length; r++) {
    const row = grid[r];
    const filled = row.map((v, c) => ({ v, c })).filter((x) => x.v);
    if (!filled.length) continue;
    if (headerMatches(row) >= 3) continue; // header lặp lại giữa sheet
    const cells: Cell[] = filled.filter((x) => fields[x.c] && fields[x.c] !== "stt").map((x) => ({ field: fields[x.c]!, label: labels[x.c], value: x.v }));
    // Dòng tiêu đề nhóm (1 ô): "QUẬN BÌNH THẠNH" hoặc chỉ có địa chỉ
    if (filled.length === 1) {
      const f = fields[filled[0].c];
      if (!f || !["code", "price", "priceAlt"].includes(f)) {
        const v = filled[0].v;
        if (f === "address" || f === "building") { ctx.address = f === "address" ? v : ctx.address; ctx.building = f === "building" ? v : ctx.building; ctx.serviceFee = null; continue; }
        if (canonicalDistrict(v)) { ctx.district = v; ctx.address = null; ctx.building = null; ctx.serviceFee = null; continue; }
        if (f === "district") continue; // chữ lạ trong cột quận (vd dòng ghi chú bị tách) — không dùng làm quận
        if (f !== "note" && f !== "serviceFee") continue;
      }
    }
    const district = valOf(cells, "district");
    const address = joinOf(cells, "address").replace(/\n/g, ", ");
    const bname = valOf(cells, "building");
    if (district && matchKey(district) !== matchKey(ctx.district)) {
      ctx.district = district;
      if (!address && !bname) { ctx.address = null; ctx.building = null; ctx.serviceFee = null; }
    }
    if (address && matchKey(address) !== matchKey(ctx.address)) { ctx.address = address; ctx.serviceFee = null; }
    if (bname && matchKey(bname) !== matchKey(ctx.building)) { ctx.building = bname; if (!address) ctx.serviceFee = null; }
    const ward = valOf(cells, "ward");
    if (ward) ctx.ward = ward;
    const fee = joinOf(cells, "serviceFee");
    if (fee) ctx.serviceFee = fee;

    // Ghi chú: mã phòng trong ghi chú + chính sách
    const noteText = joinOf(cells, "note");
    const { codes: noteCodes, rest: noteRest } = noteText ? extractNoteCodes(noteText) : { codes: [], rest: [] };
    const notePolicy = parsePolicy(noteRest.join("\n"));
    const own = emptyPolicy();
    let ownRowLines: string[] = [];
    let ownRowFeatures: Features = {};
    if (notePolicy.policyLike) mergePolicy(own, notePolicy);
    else { ownRowLines = notePolicy.lines; ownRowFeatures = notePolicy.features; }
    for (const f of ["commission", "deposit", "contact"] as const) {
      const v = joinOf(cells, f);
      if (!v) continue;
      const p = parsePolicy(f === "commission" && !/hoa\s*hong|hh/i.test(foldVietnamese(v)) ? `Hoa hồng ${v}` : f === "deposit" && !/coc/.test(foldVietnamese(v)) ? `Cọc ${v}` : f === "contact" && !findPhone(v) ? `Liên hệ: ${v}` : v);
      mergePolicy(own, { ...p, policyLike: true });
    }
    const emits = !!(valOf(cells, "code") || valOf(cells, "price") || valOf(cells, "priceAlt") || noteCodes.length);
    pass.push({
      r, cells, district: ctx.district, address: ctx.address, building: ctx.building, ward: ctx.ward, serviceFee: ctx.serviceFee,
      groupKey: `${matchKey(ctx.address)}|${matchKey(ctx.building)}|${ctx.address || ctx.building ? "" : matchKey(ctx.district)}`,
      emits, own, ownRowLines, ownRowFeatures, noteCodes,
    });
  }

  // ---- Lượt 2: chính sách & phí dịch vụ theo nhóm cùng địa chỉ ----
  const groupPolicy = new Map<string, PolicyParts>();
  const groupFee = new Map<string, string>();
  for (const p of pass) {
    const g = groupPolicy.get(p.groupKey) ?? emptyPolicy();
    mergePolicy(g, p.own);
    groupPolicy.set(p.groupKey, g);
    if (p.serviceFee && !groupFee.has(p.groupKey)) groupFee.set(p.groupKey, p.serviceFee);
  }

  // ---- Lượt 3: phát sinh tin ----
  const rows: NormalizedRow[] = [];
  const preAddr = building.addressRaw ? parseAddress(building.addressRaw) : null;
  for (const p of pass) {
    if (!p.emits) continue;
    const cells = p.cells;
    const raw: Record<string, string> = { _dong: String(p.r + 1) };
    grid[p.r].forEach((v, c) => { if (v) raw[rawKeys[c]] = v; });
    const infos: string[] = [];

    // Giá
    const priceText = valOf(cells, "price");
    const altCell = valsOf(cells, "priceAlt")[0];
    const pr = parsePrice(priceText);
    const alt = altCell ? parsePrice(altCell.value) : { value: null };
    const priceNotes: string[] = [];
    let price = pr.value;
    if (price === null && alt.value !== null) { price = alt.value; if (pr.info) infos.push(pr.info); }
    else if (price !== null && alt.value !== null && alt.value !== price && altCell) {
      priceNotes.push(`${headerKey(altCell.label) === "gia" ? "Giá gốc" : altCell.label.trim()}: ${formatVND(alt.value)}`);
    }
    if (pr.note) priceNotes.push(pr.note);
    if (pr.info) infos.push(pr.info);
    for (const c of valsOf(cells, "priceNote")) {
      const v = parsePrice(c.value);
      priceNotes.push(`${c.label.trim() || "Ưu đãi"}: ${v.value !== null ? formatVND(v.value) : c.value}`);
    }
    const priceRaw = price === null ? (priceText || altCell?.value || null) : null;

    // Địa chỉ / quận
    const addr = p.address ? parseAddress(p.address) : preAddr;
    if (!p.address && preAddr) infos.push("Địa chỉ lấy từ dòng mô tả tòa phía trên bảng");
    const districtCanon = p.district ? canonicalDistrict(p.district) : null;
    const districtOld = districtCanon ?? addr?.district ?? (p.district ? prettyText(p.district) : null);
    const districtUnknown = p.district && !districtCanon && !addr?.district ? p.district : null;
    const wardCol = p.ward ? normalizeWard(p.ward) : null;
    const buildingName = p.building ? prettyText(p.building) : (!hasAddressCol ? building.buildingName : null) ?? addr?.street ?? null;
    const address = addr ? uniq([addr.street, addr.wardNew ?? addr.wardOld ?? wardCol, districtOld].filter((x): x is string => !!x)).join(", ") : null;
    const dedupeBase = addr?.street ?? p.building ?? building.buildingName ?? "";

    // Chính sách: dòng ?? nhóm ?? mô tả tòa
    const g = groupPolicy.get(p.groupKey) ?? emptyPolicy();
    const pol = emptyPolicy();
    mergePolicy(pol, p.own);
    mergePolicy(pol, g);
    mergePolicy(pol, building.policy);

    // Loại phòng + đặc điểm
    const typeText = joinOf(cells, "roomType");
    const furnText = joinOf(cells, "furniture");
    const winText = joinOf(cells, "window");
    const featText = joinOf(cells, "features");
    const features: Features = { ...building.features };
    Object.assign(features, pol.features, p.ownRowFeatures, parseRoomFeatures(typeText), parseRoomFeatures(furnText, { column: "furniture" }), parseRoomFeatures(winText, { column: "window" }), parseRoomFeatures(featText));
    const typeGuess = parseRoomType(typeText) ?? parseRoomType(p.ownRowLines.join(" ")) ?? parseRoomType(building.title);
    if (typeGuess?.info) infos.push(typeGuess.info);
    const roomTypeKnown = !!typeGuess || (!!opts.defaultRoomType && opts.defaultRoomType in ROOM_TYPES);
    const roomType = typeGuess?.type ?? (opts.defaultRoomType && opts.defaultRoomType in ROOM_TYPES ? opts.defaultRoomType : "studio");

    const area = parseArea(valOf(cells, "area")) ?? (typeText ? (/(m2|m²)/i.test(typeText) ? parseArea(typeText.match(/\d+(?:[.,]\d+)?\s*(m2|m²)/i)?.[0]) : null) : null);
    if (valOf(cells, "area") && area === null) infos.push(`Diện tích không đọc được: "${valOf(cells, "area")}"`);
    const floorText = valOf(cells, "floor");
    const fee = (joinOf(cells, "serviceFee") || groupFee.get(p.groupKey) || "").trim();
    const photosText = joinOf(cells, "photos");
    const photosUrl = findUrl(photosText);
    if (photosText && !photosUrl) infos.push(`Ô ảnh chỉ có chữ "${photosText.slice(0, 30)}" — link không đi kèm khi dán/CSV (dùng file .xlsx để giữ link)`);
    const countText = valOf(cells, "count");

    // Mã phòng: ô mã → ghi chú
    let entries = splitCodes(valOf(cells, "code"));
    if (!entries.length && p.noteCodes.length) entries = p.noteCodes;
    if (!entries.length) entries = [{ code: "", extra: null, bad: false }];
    const count = Number(countText);
    if (countText && Number.isFinite(count) && count > 1 && entries.length < count && entries[0].code) infos.push(`File ghi ${count} phòng trống nhưng chỉ đọc được ${entries.length} mã`);
    const statusText = valOf(cells, "status");
    const noteBase = uniq([
      floorText ? (/^\d+$/.test(floorText) ? `Tầng ${floorText}` : `Tầng: ${floorText}`) : "",
      ...p.ownRowLines,
      ...pol.lines,
      ...(!hasAddressCol ? [...building.notes, building.mapUrl ? `Bản đồ: ${building.mapUrl}` : ""] : []),
    ].filter(Boolean));

    entries.forEach((e, part) => {
      const av = parseAvailability(e.extra || statusText, opts.importDate);
      if ((e.extra || statusText) && !av.known) infos.push(`Chưa hiểu tình trạng "${(e.extra || statusText).slice(0, 40)}" — coi là còn trống`);
      const listing: ListingDraft = {
        externalCode: e.code || null,
        buildingName,
        address,
        wardNew: addr?.wardNew ?? (addr?.wardOld ? null : wardCol),
        wardOld: addr?.wardOld ?? null,
        districtOld,
        propertyType: propertyTypeFor(roomType, building.propertyType),
        roomType,
        areaM2: area,
        price,
        priceNote: priceNotes.length ? uniq(priceNotes).join(" · ").slice(0, 500) : null,
        depositMonths: pol.depositMonths,
        serviceFeeNote: fee ? splitLines(fee).join(" · ").slice(0, 1000) : null,
        status: av.status,
        availableFrom: av.availableFrom,
        features: { ...features },
        commissionText: pol.commissionText,
        commissionPct: pol.commissionPct,
        photosUrl,
        contactNote: pol.contact ?? building.contact,
        note: noteBase.length ? noteBase.join(" · ").slice(0, 1000) : null,
      };
      rows.push({
        key: `${p.r + 1}:${part}`,
        sourceRow: p.r + 1,
        part,
        raw,
        listing,
        dedupeKey: "",
        flags: {
          priceRaw, roomTypeRaw: typeText || null, roomTypeKnown, dedupeBase, badCode: e.bad ? e.code : null, duplicateRows: [],
          propertyHint: building.propertyType,
          districtUnknown,
        },
        issues: [],
        infos: [...infos],
        action: "create",
      });
    });
  }

  if (opts.edits) for (const row of rows) { const e = opts.edits[row.key]; if (e) applyRowEdit(row, e); }
  finalizeRows(rows, { includeRented: !!opts.includeRented });
  return { headerRow, dataStart, columns, building, rows, stats: countActions(rows) };
}

// ============================================================================
// Kiểm tra · hành động · sửa tay
// ============================================================================

/** Cảnh báo của 1 dòng (có cảnh báo → "Cần duyệt"). */
export function listingIssues(row: Pick<NormalizedRow, "listing" | "flags">): string[] {
  const { listing: l, flags: f } = row;
  const out: string[] = [];
  if (l.price === null) out.push(f.priceRaw ? `Giá không đọc được: "${f.priceRaw.slice(0, 40)}"` : "Thiếu giá");
  else if (l.price < 300_000 || l.price > 1_000_000_000) out.push(`Giá bất thường: ${formatVND(l.price)}`);
  if (!l.address && !l.buildingName) out.push("Thiếu địa chỉ");
  if (!l.districtOld) out.push("Không xác định được quận");
  else if (f.districtUnknown && l.districtOld === prettyText(f.districtUnknown)) out.push(`Quận chưa có trong danh mục: "${f.districtUnknown.slice(0, 30)}" — kiểm tra lại`);
  if (!f.roomTypeKnown) out.push(`Loại phòng không rõ${f.roomTypeRaw ? ` ("${f.roomTypeRaw.slice(0, 30)}")` : ""} — tạm xếp ${ROOM_TYPES[l.roomType] ?? l.roomType}`);
  if (f.badCode) out.push(`Mã phòng bất thường: "${f.badCode.slice(0, 30)}"`);
  if (f.duplicateRows.length) out.push(`Mã trùng trong cùng file (dòng ${f.duplicateRows.join(", ")})`);
  return out;
}

function decideAction(row: NormalizedRow, includeRented: boolean): ImportAction {
  if (row.edit?.action === "skip") return "skip";
  if (row.edit?.action === "import") return row.listing.price === null ? "review" : "create";
  if ((row.listing.status === "rented" || row.listing.status === "inactive") && !includeRented) return "skip";
  return row.issues.length ? "review" : "create";
}

/** Tính lại khóa chống trùng, trùng trong file, cảnh báo, hành động (dùng sau phân tích và sau mỗi lần sửa tay). */
export function finalizeRows(rows: NormalizedRow[], opts: { includeRented: boolean }): NormalizedRow[] {
  const byKey = new Map<string, NormalizedRow[]>();
  for (const row of rows) {
    row.dedupeKey = makeDedupeKey(row.flags.dedupeBase, row.listing.externalCode, row.listing.price, row.listing.areaM2);
    const list = byKey.get(row.dedupeKey) ?? [];
    list.push(row);
    byKey.set(row.dedupeKey, list);
  }
  for (const row of rows) {
    const same = (byKey.get(row.dedupeKey) ?? []).filter((r) => r !== row && r.edit?.action !== "skip");
    row.flags.duplicateRows = row.edit?.action === "skip" ? [] : uniq(same.map((r) => r.sourceRow)).sort((a, b) => a - b);
    row.issues = listingIssues(row);
    row.action = decideAction(row, opts.includeRented);
    if (row.action === "skip" && (row.listing.status === "rented" || row.listing.status === "inactive") && row.edit?.action !== "skip") {
      const msg = "Phòng đang thuê/ngừng bán — bỏ qua (bật \"Nhập cả phòng đang thuê\" để làm dữ liệu giá)";
      if (!row.infos.includes(msg)) row.infos.push(msg);
    }
  }
  return rows;
}

/** Áp sửa tay (giá, loại, quận, mã, hành động) lên 1 dòng. Gọi finalizeRows sau đó. */
export function applyRowEdit(row: NormalizedRow, edit: RowEdit): NormalizedRow {
  const l = row.listing;
  if ("price" in edit) { l.price = edit.price ?? null; row.flags.priceRaw = null; }
  if (edit.roomType && edit.roomType in ROOM_TYPES) {
    l.roomType = edit.roomType;
    row.flags.roomTypeKnown = true;
    l.propertyType = propertyTypeFor(edit.roomType, row.flags.propertyHint);
  }
  if ("districtOld" in edit) {
    const d = (edit.districtOld ?? "").trim();
    l.districtOld = d ? canonicalDistrict(d) ?? prettyText(d) : null;
  }
  if ("externalCode" in edit) {
    const c = (edit.externalCode ?? "").trim() || null;
    if (c !== l.externalCode) row.flags.badCode = null;
    l.externalCode = c;
  }
  row.edit = { ...row.edit, ...edit };
  return row;
}

/** Đối chiếu với tin đã có của đối tác: create → update; dòng đang thuê bị bỏ qua nhưng tin đã có → update (đánh dấu đã thuê). */
export function resolveAgainstExisting(rows: NormalizedRow[], existing: Map<string, { id: string; status: string }>): NormalizedRow[] {
  for (const row of rows) {
    const ex = existing.get(row.dedupeKey);
    row.listingId = ex?.id ?? null;
    if (!ex) continue;
    if (row.action === "create") row.action = "update";
    else if (row.action === "skip" && row.edit?.action !== "skip" && (row.listing.status === "rented" || row.listing.status === "inactive") && ex.status !== row.listing.status) {
      row.action = "update";
      const msg = "Tin đã có trong hệ thống → cập nhật trạng thái theo file";
      if (!row.infos.includes(msg)) row.infos.push(msg);
    }
  }
  return rows;
}

export function countActions(rows: { action: ImportAction }[]): Record<ImportAction, number> & { total: number } {
  const s = { total: rows.length, create: 0, update: 0, skip: 0, review: 0 };
  for (const r of rows) s[r.action]++;
  return s;
}
