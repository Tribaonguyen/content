/**
 * Dữ liệu mẫu (GIẢ) mô phỏng 3 kiểu Google Sheet đối tác đang gửi — dùng chung cho các file test.
 */

/** Ghép lưới thành TSV như khi copy từ Google Sheet (ô nhiều dòng/tab/ngoặc kép được bọc ngoặc kép). */
export const toTsv = (rows: string[][]) =>
  rows.map((r) => r.map((c) => (/[\t\n"]/.test(c) ? `"${c.replace(/"/g, '""')}"` : c)).join("\t")).join("\n");

/** KIỂU A — tiêu đề sheet ở hàng 1, header hàng 2, quận/địa chỉ/lưu ý chỉ ở dòng đầu nhóm. */
export const POLICY_A =
  "Xem phòng liên hệ: 0900111222 Dung\nHoa hồng 40-80%\nCọc 1 tháng\nko xe điện\nko pet\nko người nước ngoài\nBỎ CỌC KO CHIA";
export const SHEET_A: string[][] = [
  ["DANH SÁCH PHÒNG TRỐNG - NHÀ XINH (cập nhật 20/11)", "", "", "", "", "", ""],
  ["Quận", "ĐỊA CHỈ", "MÃ PHÒNG", "GIÁ", "ĐẶC ĐIỂM", "THỜI GIAN", "Lưu Ý"],
  ["Bình Thạnh", "12/3 Xô Viết Nghệ Tĩnh, BT", "501, G03", "3.800.000 đ", "studio", "1/12 trống", POLICY_A],
  ["", "", "201", "4.800.000 đ", "duplex", "1/12 trống", ""],
  ["", "", "302", "6.000.000 đ", "1pn bancol", "trống sẵn", ""],
  ["", "", "", "", "", "", ""],
  ["", "47 Bùi Đình Túy, BT", "G01", "5.000.000 đ", "duplex bancol", "trống sẵn", "Xem phòng liên hệ: 0900111333 Hoa\nHoa hồng 50%\nCọc 2 tháng"],
  ["", "", "401", "8.000.000 đ", "2PN", "15/12 trống", ""],
];

/** KIỂU B — 2 dòng mô tả tòa phía trên, header hàng 3, 2 cột giá, cột cửa sổ không tên. */
const DESC_B =
  "TÒA NHÀ CĂN HỘ DỊCH VỤ\nĐịa chỉ: 1269 Văn Tiến Dũng - Bình Hưng (Xã Bình Hưng, Huyện Bình Chánh (cũ))\nVị trí: https://maps.app.goo.gl/demoXyz123\nHotline: 0900123002";
export const SHEET_B: string[][] = [
  [DESC_B, "", "", "", "", "", "", "", "", "", "", ""],
  ["Full nội thất: máy lạnh, tủ lạnh, giường nệm, tủ quần áo", "", "", "", "", "", "", "", "", "", "", ""],
  ["STT", "TẦNG", "MÃ", "LOẠI PHÒNG", "DIỆN TÍCH", "GIÁ", "Giá thuê", "HĐ 12 tháng Giảm 5%", "TÌNH TRẠNG", "Hình ảnh", "NỘI THẤT", ""],
  ["1", "1", "106", "1 Phòng ngủ", "23m²", "6.000.000", "5.800.000", "5.510.000", "Trống", "Bấm để xem", "Full nội thất + máy nước nóng", "Cửa sổ"],
  ["2", "2", "208", "Phòng studio", "18m²", "4.400.000", "4.200.000", "3.990.000", "Trống", "Bấm để xem", "Full nội thất", "Cửa sổ + Bancol"],
  ["3", "1", "105", "1 Phòng ngủ", "24m²", "5.800.000", "5.600.000", "5.320.000", "Đang thuê", "", "Full nội thất", "Cửa sổ"],
  ["4", "Trệt", "MB01", "Mặt bằng", "40m²", "15.000.000", "15.000.000", "", "Trống", "", "", ""],
];

/** KIỂU C — 2 dòng trống trước header, mã phòng trong ghi chú, phí dịch vụ nhiều dòng. */
const FEE_C = "Điện: 4,300đ/Kwh\nNước: 100,000đ/người\nWifi: 100,000đ/phòng";
export const SHEET_C: string[][] = [
  ["", "", "", "", "", "", "", ""],
  ["  ", " ", "", "", "", "", "", ""],
  ["QUẬN", "ĐỊA CHỈ", "SỐ PHÒNG TRỐNG", "GIÁ THUÊ", "DIỆN TÍCH", "GHI CHÚ PHÒNG", "PHÍ DỊCH VỤ", "HÌNH ẢNH"],
  ["QUẬN 3", "35 Võ Văn Tần, P.6", "1", "10,000,000", "40m2", "502 (08/04 Trống)", FEE_C, "Bấm để xem"],
  ["", "", "1", "10,500,000", "40m2", "401 (Trống)", "", "Bấm để xem"],
  ["BÌNH THẠNH", "108 Võ Duy Ninh", "2", "6,500,000", "15m2", "102 (trống sẵn)\n103 (15/04 trống)", "Điện: 4,000đ/Kwh\nNước: 120,000đ/người", "https://photos.app.goo.gl/demo"],
];
