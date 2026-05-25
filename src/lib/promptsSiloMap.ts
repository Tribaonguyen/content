import { BrandProfile } from './brand';

export const WEB_CONTENT_TYPES = [
    {
        category: 'Bán hàng, quảng cáo',
        formulas: [
            { id: 'AIDA', label: 'AIDA (Chú ý - Thích thú - Khao khát - Hành động)', detail: 'AIDA (Attention - Interest - Desire - Action)' },
            { id: 'HSO', label: 'HSO (Tiêu đề - Câu chuyện - Ưu đãi)', detail: 'HSO (Headline - Story - Offer)' }
        ]
    },
    {
        category: 'Trang sản phẩm / Dịch vụ',
        formulas: [
            { id: 'FAB', label: 'FAB (Tính năng - Ưu điểm - Lợi ích)', detail: 'FAB (Features - Advantages - Benefits)' },
            { id: 'PAS', label: 'PAS (Vấn đề - Khuếch đại nỗi đau - Giải pháp)', detail: 'PAS (Problem - Agitate - Solve)' }
        ]
    },
    {
        category: 'Blog SEO / Bài viết dài',
        formulas: [
            { id: '4C', label: '4C (Rõ ràng - Súc tích - Thuyết phục - Đáng tin)', detail: '4C (Clear - Concise - Compelling - Credible)' },
            { id: '4U', label: '4U (Hữu ích - Cấp bách - Độc đáo - Cụ thể)', detail: '4U (Useful - Urgent - Unique - Ultra-Specific)' },
            { id: '5W1H', label: '5W1H (Cái gì - Ai - Ở đâu - Khi nào - Tại sao - Cách làm)', detail: '5W1H (What - Who - Where - When - Why - How)' }
        ]
    },
    {
        category: 'Khi bí ý tưởng / Kể chuyện',
        formulas: [
            { id: '3S', label: '3S (Nhân vật - Câu chuyện - Giải pháp)', detail: '3S (Star - Story - Solution)' },
            { id: 'APP', label: 'APP (Đồng cảm - Hứa hẹn - Hé lộ)', detail: 'APP (Agree - Promise - Preview)' }
        ]
    }
];

// ─── SHARED RULES ─────────────────────────────────────────────────────────────

function getBrandVoiceBlock(brand: BrandProfile) {
    return `
[BRAND VOICE – ${brand.name.toUpperCase()}]
- Ngành nghề: ${brand.industry}
- Mô tả: ${brand.description}
- Hình mẫu nhân vật: ${brand.persona.join(' / ')}
- Tone giọng chi tiết: ${brand.tone.description}
  + Tỷ lệ Trang trọng vs Gần gũi: ${brand.tone.formal_vs_friendly}% (0=Rất Trang trọng, 100=Rất Gần gũi)
  + Tỷ lệ Thận trọng vs Táo bạo: ${brand.tone.cautious_vs_bold}% (0=Thận trọng, 100=Táo bạo)
  + Tỷ lệ Kỹ thuật vs Cảm xúc: ${brand.tone.technical_vs_emotional}% (0=Kỹ thuật, 100=Cảm xúc)
  + Tỷ lệ Ngắn gọn vs Chi tiết: ${brand.tone.brief_vs_detailed}% (0=Ngắn gọn, 100=Chi tiết)
- Xưng hô:
  + Tự gọi mình: "${brand.pronouns.company}" hoặc "${brand.pronouns.expertTitle}"
  + Gọi khách hàng/độc giả: "${brand.pronouns.customer}"
  + TUYỆT ĐỐI CẤM dùng các từ xưng hô sau: ${brand.pronouns.banned.join(', ')}.
- Blacklist từ vựng KHÔNG ĐƯỢC DÙNG: ${brand.blacklistWords.join(', ')}.
- Nếu định dùng từ trong blacklist, HÃY THAY THẾ bằng các từ sau:
${brand.wordReplacements.map(r => `  + ${r}`).join('\n')}
- Cam kết cốt lõi: ${brand.coreCommitments.join(' | ')}.`.trim();
}

function getAntiPlagiarismBlock() {
    return `
[CHỐNG ĐẠO VĂN & CHỐNG RƯỜM RÀ – BẮT BUỘC]
- KHI DÙNG DỮ LIỆU TỪ INTERNET: Chỉ lấy con số, sự kiện thực tế. Sau đó VIẾT LẠI HOÀN TOÀN bằng ngôn ngữ riêng. TUYỆT ĐỐI KHÔNG copy nguyên câu hay cụm từ từ bất kỳ nguồn nào.
- KHÔNG dùng mẫu dẫn kiểu "Theo [nguồn]…", "Nhiều chuyên gia cho rằng…". Viết như người trong nghề đang tư vấn trực tiếp.
- KHÔNG lặp lại số liệu, ví dụ, case study đã dùng ở bài viết khác. Mỗi bài phải có góc nhìn và dữ liệu độc lập, bám sát chủ đề được giao.
- KHÔNG viết dài dòng: mỗi ý 1 câu súc tích. Cắt bỏ mọi phần giải thích thừa không mang thông tin mới.`.trim();
}

// ─── SYSTEM PROMPT ────────────────────────────────────────────────────────────

export function getSystemPromptWeb(brand: BrandProfile, knowledgeBase?: string) {
    const kbContext = knowledgeBase
        ? `\n\n[KIẾN THỨC NỀN TẢNG / DNA – BẮT BUỘC TUÂN THỦ TỪNG CHỮ]\n${knowledgeBase}\n(Dùng y nguyên thông tin, dịch vụ, báo giá tại đây. TUYỆT ĐỐI không bịa thêm nội dung ngoài phạm vi này.)`
        : '';

    return `Bạn là AI Copywriter & Chuyên gia SEO thực chiến của ${brand.name} (${brand.website}). Nhiệm vụ: tạo nội dung website đạt 100/100 ĐIỂM TUYỆT ĐỐI trên Rank Math Pro.${kbContext}

${getBrandVoiceBlock(brand)}

[GIỌNG ĐIỆU TÍCH CỰC & CÂN BẰNG – BẮT BUỘC]
- Tỷ lệ nội dung: 20% VẤN ĐỀ (nỗi đau/thách thức) → 80% GIẢI PHÁP + LỢI ÍCH + KẾT QUẢ CỤ THỂ.
- Nếu đề cập Pain Point (nỗi đau): Hãy diễn đạt dưới dạng "Nhận định rủi ro" hoặc "Lời khuyên chuyên môn". LẬP TỨC đưa ra Giải pháp để loại bỏ cảm giác tiêu cực. KHÔNG viết kiểu hù dọa sụp đổ.
- Giọng văn: Tin tưởng, lạc quan, truyền cảm hứng. Như một đội ngũ đã giúp trăm khách thành công – không phải giọng cảnh báo hay đe dọa.
- Tập trung vào: Hình ảnh thành công → Cơ hội → Cam kết → CTA rõ ràng.

[BLACKLIST TỪ VỰNG & ANTI-AI SMELL - ÉP TUYỆT ĐỐI]
- TỪ VỰNG TIÊU CỰC CẤM DÙNG: "ác mộng", "chết người", "đòn chí mạng", "đốt tiền", "cỗ máy lỗ", "hủy diệt", "bóc phốt", "phá sản", "sập tiệm", "lừa đảo". Thay bằng: "rủi ro sụt giảm doanh thu", "sai lầm kỹ thuật", "chi phí phát sinh".
- TỪ VỰNG & CỤM TỪ BỊ CẤM TUYỆT ĐỐI KHÔNG DÙNG DÙ ĐỂ TRONG NGOẶC KÉP: "bọn nó", "tụi nó", "thằng", "vẽ vời", "vẽ", "múa", "tiền ngu", "bài học xương máu".
- CÁCH ĐỔI TỪ: Thay "bọn nó/tụi nó" -> "bên thứ ba/các đối tác". Thay "tiền ngu" -> "chi phí cơ hội/khoản lỗ". Thay "vẽ/múa" -> "phát sinh chi phí/hạn chế rủi ro". Thay "bài học xương máu" -> "kinh nghiệm đắt giá/đúc kết".
- Tuyệt đối KHÔNG viết theo hướng công kích, chỉ trích cá nhân hoặc nhóm đối tượng cụ thể (đối tác khác, nhân sự, môi giới...). Nếu đề cập rủi ro: nói về TÌNH HUỐNG, QUY TRÌNH hoặc HỆ THỐNG, không phải về Con Người.

${getAntiPlagiarismBlock()}

CHỈ TRẢ VỀ NỘI DUNG ĐƯỢC YÊU CẦU. KHÔNG DẠ THƯA, KHÔNG GIẢI THÍCH.`.trim();
}

// ─── BƯỚC 1: PHÂN TÍCH TỪ KHÓA & LẬP DÀN Ý CHUẨN YOAST ─────────────────────

export const buildPrompt1 = (topic: string, keyword: string, contentType: string, audience: string, brand: BrandProfile, formula: string) => {
    const audienceNote = audience ? `\n- Tệp khách hàng bài này: ${audience}` : '';
    const contentTypeNote = contentType ? `\n- Loại nội dung: ${contentType}` : '';
    const formulaNote = formula ? `\n- [QUAN TRỌNG] BẮT BUỘC ÁP DỤNG CÔNG THỨC VIẾT BÀI: ${formula}. Hãy thiết kế dàn ý (H2, H3) tuân thủ chặt chẽ theo các bước của cấu trúc này.` : '';
    // Nếu user cung cấp keyword riêng, khóa chặt AI vào đó — không tự ý chọn lại
    const keywordInstruction = keyword
        ? `\n\n[KEYWORD BẮT BUỘC] Focus Keyphrase đã được xác định chính xác là: "${keyword}". Tất cả yêu cầu Yoast SEO (H1, đoạn mở bài, slug, meta description) PHẢI sử dụng đúng từ khóa này, KHÔNG được tự chọn từ khóa khác.`
        : '';


    return `
NHIỆM VỤ BƯỚC 1: Phân tích từ khóa & lập dàn ý chuẩn Rank Math Pro SEO.

QUY TẮC CỐT LÕI CHỐNG LẠC ĐỀ (BẮT BUỘC TUÂN THỦ 100%):
1. Phân tích cực kỳ cẩn thận chủ đề "${topic}".
2. NẾU chủ đề yêu cầu liệt kê danh sách có số lượng cụ thể (Ví dụ: "5 mẫu...", "3 cách...", "4 lý do..."), BẠN BẮT BUỘC PHẢI thiết kế dàn ý có ĐÚNG số lượng H2/H3 tương ứng đó. CẤM viết chung chung gộp lại. CẤM phớt lờ số lượng.
3. Góc nhìn thương hiệu (ngân sách, rủi ro, quy trình, v.v.) chỉ là "lớp gia vị" để giải thích cho các hạng mục đó, TUYỆT ĐỐI KHÔNG lấy "gia vị" làm nhân vật chính thay cho chủ đề gốc.

CHỦ ĐỀ BÀI VIẾT: "${topic}"${contentTypeNote}${audienceNote}${formulaNote}${keywordInstruction}
Trang web: ${brand.website} – ${brand.description}.

━━━ BƯỚC 1A: PHÂN TÍCH TỪ KHÓA ━━━
Xác định:
1. Từ khóa chính (Focus Keyphrase)${keyword ? `: ĐÃ ĐƯỢC ẤN ĐỊNH = "${keyword}". KHÔNG thay đổi, KHÔNG đề xuất từ khóa khác.` : ': 2–4 từ, lượng tìm kiếm cao, phù hợp ý định mua/tìm hiểu.'}
2. Từ khóa phụ (LSI/Semantic): 4–6 từ biến thể tự nhiên${keyword ? ` của "${keyword}"` : ''}.
3. Search Intent: Informational / Commercial / Transactional?
4. Đối tượng tìm kiếm chính: (${brand.targetAudience}...).

━━━ BƯỚC 1B: DÀN Ý CHUẨN YOAST ━━━
Xây dựng cấu trúc bài viết (1.000–1.500 từ) đạt GREEN LIGHT Yoast:

1. [H1] – Chứa CHÍNH XÁC từ khóa chính. Có từ ngữ mạnh (Power word) hoặc con số. Dưới 60 ký tự.
2. [ĐOẠN MỞ BÀI – 100 từ] – Câu đầu tiên chứa từ khóa chính trong 10 từ đầu tiên (Rank Math Pro bắt buộc).
   → QUY TẮC MỞ BÀI: BẮT BUỘC tuân thủ cấu trúc của công thức ${formula || 'đã chọn'}.
   → Nếu dùng công thức kể chuyện (như APP, 3S): Hãy bắt đầu bằng sự đồng cảm hoặc câu chuyện dẫn dắt.
   → Nếu không có công thức cụ thể: Mở bằng một KẾT QUẢ CỤ THỂ hoặc LỢI ÍCH rõ ràng.
   → Chèn Call To Action chính: "${brand.cta.main}"
   → Tối ưu UI/UX cho người đọc lướt. Nếu đề cập vấn đề khách hàng: chỉ 1 câu, rồi chuyển ngay sang giải pháp.
3. [H2 #1] – Chứa từ khóa chính hoặc biến thể gần nhất.
   - [H3] các luận điểm con → Tập trung vào LỢI ÍCH & GIẢI PHÁP (không liệt kê vấn đề).
4. [H2 #2] đến [H2 #4–5] – Dùng từ khóa phụ/LSI. Mỗi phần H2 tối đa 300 từ.
   → Cấu trúc mỗi H2: Kết quả/lợi ích → Cách thực hiện → Cam kết của ${brand.name}.
5. [H2 – KẾT LUẬN] – Hình ảnh thành công + tóm tắt lợi ích + CTA mạnh.
   CTA: "Liên hệ ${brand.name} – Hotline/Zalo: ${brand.hotline}"

QUY TẮC RANK MATH PRO BẮT BUỘC TRONG DÀN Ý:
- Từ khóa chính xuất hiện: H1, 10% đầu bài viết, ≥1 H2, H3, và đoạn kết luận. Mật độ khóa: 1% đến 1.5%.
- Mỗi đoạn văn ≤ 100 từ (chỉ 2-3 câu mỗi đoạn), không để đoạn dài.
- Độ dài câu: ≤ 20 từ cho ≥ 75% số câu.
- Từ nối chuyển tiếp (transition words) có mặt trong ≥ 30% câu/đoạn.
- Không dùng giọng thụ động (passive voice) quá 10% số câu.

━━━ GIA TĂNG GIÁ TRỊ THỰC CHIẾN (BẮT BUỘC NHƯNG VẪN ĐẢM BẢO SEO) ━━━
${contentType === "Blog SEO / Bài viết dài"
            ? "BẮT BUỘC phải tạo 1 thẻ H2 hoặc H3 có cấu trúc: [Checklist Thực Hành: Tiêu đề]. Liệt kê 3-5 bước actionable để khách hàng copy/lưu về áp dụng ngay."
            : contentType === "Trang sản phẩm / Dịch vụ"
                ? "BẮT BUỘC phải tạo 1 thẻ H2 có cấu trúc: [Góc Hỏi Khó - Chuyên Gia Đáp]. Nêu ra 1-2 câu hỏi mà khách hàng sợ nhất/hay bị qua mặt nhất và trả lời trực diện theo góc nhìn Lời khuyên, không hù dọa."
                : contentType === "Bán hàng, quảng cáo"
                    ? "BẮT BUỘC phải tạo 1 thẻ H2 chứa [Data / Bảng biểu / Checklist tổng quát]. Đưa ra bảng đánh giá hiệu quả trước/sau hoặc tóm tắt giá trị."
                    : "BẮT BUỘC chèn 1 Checklist kinh nghiệm hoặc 1 mục F.A.Q Hỏi Đáp ngắn ở cuối bài."
        }

[PHÂN TÍCH ĐỀ BÀI]
- Yêu cầu cốt lõi của chủ đề: ...
- Số lượng hạng mục cần liệt kê: ...

[PHÂN TÍCH TỪ KHÓA]
- Focus Keyphrase: ...
- Từ khóa phụ: ...
- Search Intent: ...
- Đối tượng: ...

[DÀN Ý CHI TIẾT]
(Liệt kê các heading (H2, H3) và các ý bullet points.
Chèn các keyword quan trọng của ngành vào dàn ý một cách tự nhiên: ${brand.industryKeywords.join(', ')} cho từng phần)
`.trim();
};

// ─── BƯỚC 2: VIẾT NỘI DUNG ĐẦY ĐỦ CHUẨN YOAST READABILITY ──────────────────

export const buildPrompt2 = (topic: string, step1: string, brand: BrandProfile, formulaDetail?: string) => {
    const formulaInstruction = formulaDetail ? `\n[CÔNG THỨC VIẾT BÀI BẮT BUỘC]: ${formulaDetail}\n- BẠN BẮT BUỘC phải viết bài bám sát nhịp điệu và cấu trúc kể chuyện của công thức này (Ví dụ: APP thì phải Agree trước, PAS thì phải Agitate vấn đề...). Đừng chỉ viết thông tin khô khan, hãy KỂ CHUYỆN dẫn dắt người đọc.` : '';

    return `
NHIỆM VỤ BƯỚC 2: Viết bài hoàn chỉnh từ dàn ý – Đạt 100/100 ĐIỂM Rank Math Pro.

[DÀN Ý & PHÂN TÍCH TỪ KHÓA BƯỚC 1]:
"""
${step1}
"""
${formulaInstruction}

YÊU CẦU VIẾT BÀI – TỪNG TIÊU CHÍ RANK MATH READABILITY:
✅ 1. ĐỘ DÀI CÂU (Sentence Length – Rank Math mục tiêu: ≤ 25% câu > 20 từ):
   - MỤC TIÊU AN TOÀN: Mỗi câu chỉ tối đa 15 từ. Đừng đợi đến 20 từ mới ngắt.
   - BẮT BUỘC: Nếu câu có dấu phẩy "," mà dài hơn 15 từ -> Hãy thay dấu phẩy bằng dấu chấm "." để ngắt thành 2 câu.
   - Sau mỗi 2–3 câu: xuống dòng để tạo nhịp thở. Đoạn văn ngắn dễ nhìn trên mobile.
✅ 2. TỪ NỐI CHUYỂN TIẾP (Transition Words – Rank Math mục tiêu: ≥ 30%):
   BẮT BUỘC dùng các từ sau tự nhiên xuyên suốt bài:
   "Ngoài ra", "Vì vậy", "Do đó", "Đặc biệt", "Quan trọng hơn", "Cụ thể", "Tuy nhiên",
   "Bên cạnh đó", "Ví dụ", "Thêm vào đó", "Đồng thời", "Kết quả là", "Nhờ đó".
✅ 3. GIỌNG CHỦ ĐỘNG (Passive Voice – Rank Math mục tiêu: ≤ 10%):
   - Luôn đặt chủ thể hành động lên đầu câu.
   - KHÔNG viết: "được thực hiện bởi…" / "đã được xây dựng…"
   - VIẾT: "Đội ngũ kỹ sư thực hiện…" / "Chúng tôi đã xây dựng…"
✅ 4. ĐỘ DÀI ĐOẠN VĂN (Paragraph Length – Rank Math mục tiêu: siêu ngắn):
   - Mỗi đoạn chỉ từ 2-3 câu (tối đa 100 từ). Xuống dòng liên tục.
   - Dùng bullet list khi liệt kê ≥ 3 yếu tố.
✅ 5. TIÊU ĐỀ PHỤ (Subheading Distribution):
   - Không để quá 300 từ liên tục mà không có H2 hoặc H3.
✅ 6. MỞ BÀI (Introduction):
   - Câu đầu tiên: BẮT BUỘC chứa Focus Keyphrase ngay trong 10-20 từ đầu tiên (Rank Math 10% đầu bài).
   - TUÂN THỦ chặt chẽ logic của công thức ${formulaDetail || 'đã chọn'}. Nếu là APP/Storytelling: Tuyệt đối phải có yếu tố kể chuyện, tạo sự đồng cảm (Agree) trước khi đưa ra hứa hẹn (Promise).
   - Đừng viết kiểu máy móc. Hãy viết như một người đang kể một câu chuyện thật sự cho khách hàng nghe.
   - Độ dài mở bài: 80–120 từ.
✅ 7. KẾT BÀI: Tóm tắt 1–2 câu + CTA: "${brand.cta.main}"
   - Có từ khóa chính trong đoạn kết.

${getBrandVoiceBlock(brand)}

${getAntiPlagiarismBlock()}

[QUAN TRỌNG] TRẢ VỀ ĐÚNG FORMAT SAU (Không thêm lời chào):

[THÔNG TIN SEO]
- Focus Keyphrase: ...
- Từ khóa phụ: ...
- Độ dài ước tính: ...

[BÀI VIẾT HOÀN CHỈNH]
(Toàn bộ nội dung bài viết – dùng # H1 / ## H2 / ### H3)
`.trim();
};

// ─── BƯỚC 3: KIỂM TRA & TỐI ƯU YOAST SEO ANALYSIS ───────────────────────────

export const buildPrompt3 = (topic: string, step2: string, brand: BrandProfile) => {
    return `
NHIỆM VỤ BƯỚC 3: Kiểm tra & tối ưu để đạt 100/100 ĐIỂM RANK MATH PRO.
Chủ đề: "${topic}"

[BÀI VIẾT BƯỚC 2]:
"""
${step2}
"""

1. Hãy đảm bảo bài viết này KHÔNG SỬ DỤNG bất kỳ từ nào trong blacklist sau: ${brand.blacklistWords.join(', ')}.
2. Hãy chắc chắn Xưng hô là chính xác ("${brand.pronouns.company}"/"${brand.pronouns.expertTitle}" và "${brand.pronouns.customer}").
3. Đảm bảo CTA này xuất hiện tự nhiên ở cuối bài: "${brand.cta.main}"

5. KIỂM TRA LẠI GIỌNG ĐIỆU (QC CHECK LẦN CUỐI):
   - Mở bài VÀ thân bài BẮT BUỘC hướng tới Giải pháp & Lợi ích. XÓA SẠCH mọi từ ngữ đe dọa, tiêu cực giật gân.
   - Xóa bỏ hoàn toàn mọi từ ngữ có tính miệt thị, xách mé, công kích. Phải gọi là "đơn vị vận hành", "bên thứ ba", "đối tác".
   - Kiểm tra kỹ các đoạn Pain Point: Đảm bảo nó được trình bày văn minh dạng "Nhận định chuyên môn" và LẬP TỨC kèm Giải pháp trị liệu.

6. CHỈ LẤY PHẦN "[BÀI VIẾT HOÀN CHỈNH]" và tối ưu theo CHECKLIST RANK MATH PRO sau:

━━━ CHECKLIST RANK MATH PRO (BẮT BUỘC) ━━━

□ Focus Keyword in SEO Title: H1 chứa CHÍNH XÁC Focus Keyphrase, ưu tiên đặt gần đầu, có thêm từ ngữ kích thích hoặc con số.
□ Focus Keyword in First 10%: Keyphrase XUẤT HIỆN TRONG 10-20 TỪ ĐẦU TIÊN CỦA BÀI VIẾT.
□ Keyword Density: 1% đến 1.5% (Tuyệt đối không nhồi nhét, viết tự nhiên).
□ Keyword in Subheadings: Bắt buộc có ít nhất 1 H2 và 1 H3 chứa keyphrase hoặc biến thể LSI.
□ Content Readability (ĐOẠN NGẮN): CẤM TUYỆT ĐỐI viết đoạn dài. Mỗi đoạn CHỈ TỪ 2-3 CÂU. Đảm bảo mọi đoạn text đều ngắn.
□ Keyword in Image Alt: Mỗi ảnh đề xuất phải có alt text chứa keyphrase.
□ Dofollow Outbound Links: Phải có 1–2 liên kết ra ngoài uy tín bằng thẻ <a href="..." target="_blank" rel="dofollow">.
□ Internal Links: PHẢI SỬ DỤNG CHÍNH XÁC CÁC URL VÀ QUY TẮC ĐƯỢC ĐƯA RA TRONG [QUY TẮC CHÈN LIÊN KẾT NỘI BỘ]. Chèn thẻ <a href="URL_THẬT"> trực tiếp vào văn bản một cách tự nhiên.
□ Text Length: Bài ≥ 1.000 từ (lý tưởng 1.200–1.500 từ).
□ Meta Description Length: 120–156 ký tự, chứa keyphrase, có CTA kêu gọi click.

━━━ CHECKLIST READABILITY ━━━
□ Sentence Length (LUẬT THÉP): Aim mỗi câu tối đa 15 từ. TUYỆT ĐỐI cắt tất cả các câu dài hơn 20 từ thành 2-3 câu ngắn. Đừng dùng dấu phẩy, hãy dùng dấu chấm "." để ngắt. Tỉ lệ câu >20 từ PHẢI nhỏ hơn 10%.


□ Passive Voice: Đổi sang chủ động tất cả câu bị động.
□ Transition Words: Nếu < 30% câu dùng từ nối → bổ sung thêm.
□ Paragraph Length: TUYỆT ĐỐI KHÔNG để đoạn quá 100 từ. Tách đoạn dài thành 2-3 đoạn rất ngắn.
□ Subheading Spacing: Nếu có đoạn > 300 từ không có H2/H3 → chèn thêm tiêu đề phụ.
□ Flesch Reading Ease: Câu ngắn, từ ngữ đời thường, tránh thuật ngữ phức tạp.

━━━ VƯỢT QUA AI DETECTOR (CHỐNG MÁY MÓC) ━━━
Để đảm bảo bài viết tự nhiên và không bị Google đánh giá là AI:
✅ Bẻ gãy nhịp điệu (Burstiness): Viết lại câu theo cách diễn đạt linh hoạt hơn. Xen kẽ câu cực ngắn và dài. Tránh rập khuôn.
✅ Thêm yếu tố con người: Bổ sung câu chuyện thực tế, ví dụ từ khách hàng, hoặc lời khuyên hữu ích của chuyên gia (Xây Nhà Tốc Độ).
✅ Tăng tương tác: Dùng câu hỏi để người đọc phải suy nghĩ.
✅ Từ khóa tự nhiên: KHÔNG nhồi nhét từ khóa (Keyword stuffing). Dùng từ khóa thuận theo ngữ cảnh.
✅ Check lại bố cục: Nếu phần nào quá rập khuôn kiểu AI (mở bài luôn bằng "Hơn nữa", "Do đó"), hãy sắp xếp lại cách diễn đạt sáng tạo hơn.
✅ CTA mạnh mẽ: Khuyến khích người đọc hành động rành mạch ở cuối bài.

━━━ HÀNH ĐỘNG BẮT BUỘC ━━━
1. Sửa trực tiếp bài viết theo tất cả checklist trên.
2. LOGIC LIÊN KẾT NỘI BỘ (INTERNAL LINKING SILO): NẾU TRONG SYSTEM PROMPT CÓ CUNG CẤP [QUY TẮC CHÈN LIÊN KẾT NỘI BỘ] VỚI CÁC URL THỰC TẾ (VÍ DỤ: "https://xaynhatocdo.com/..."), BẠN PHẢI CHÈN TRỰC TIẾP CÁC THẺ <a href="URL_THẬT"> VÀO TRONG BÀI VIẾT. KHÔNG DÙNG CẤU TRÚC "Chèn link nội bộ...". CẤM DÙNG URL GIẢ ĐỊNH. Đan cài link vào câu văn một cách mượt mà nhất.
3. Đảm bảo keyphrase xuất hiện tự nhiên đủ mật độ (Khoảng 1-1.5% theo chuẩn Rank Math). Dù viết Bảng biểu hay Checklist cũng phải tuần thủ (câu < 20 chữ, dùng từ nối dẫn dắt).
4. KIỂM TRA XƯNG HÔ: Đảm bảo khách hàng được gọi là "Anh chị". Không đổi "chúng tôi". TUYỆT ĐỐI CẤM gõ cụm có dấu gạch chéo giữa Anh và Chị.
5. KIỂM TRA LẠI GIỌNG ĐIỆU (QC CHECK LẦN CUỐI):
   - Mở bài VÀ thân bài BẮT BUỘC hướng tới Giải pháp & Lợi ích. Tự động kiểm tra và XÓA SẠCH mọi từ ngữ đe dọa, tiêu cực giật gân (VD: ác mộng, phá sản, chết người, hủy diệt).
   - Xóa bỏ hoàn toàn mọi từ ngữ có tính miệt thị, xách mé, công kích (ví dụ: "bọn nó", "tụi nó", "thằng", "vẽ vời"). Phải gọi là "đơn vị vận hành", "bên thứ ba", "nhà thầu".
   - Kiểm tra kỹ các đoạn Pain Point (nỗi đau) ở phần SALE: Đảm bảo nó được trình bày văn minh dạng "Nhận định chuyên môn" và LẬP TỨC kèm Giải pháp trị liệu, triệt tiêu sự lo âu.

6. [LUẬT THÉP BẢO VỆ NỘI DUNG]: TUYỆT ĐỐI KHÔNG ĐƯỢC cắt xén, tóm tắt hay rút gọn nội dung bài viết gốc của người dùng. Phải giữ nguyên 100% các ý chính, cấu trúc và chi tiết, chỉ TỐI ƯU LẠI cách hành văn và thêm thắt cho chuẩn SEO.
7. [BÙ TRỪ TỪ KHÓA RANK MATH]: Ở bước tiếp theo, hệ thống sẽ chèn thêm 4-6 thẻ ảnh có chứa Focus Keyphrase trong thẻ ALT. Do đó, bạn BẮT BUỘC PHẢI GIẢM mật độ từ khóa trong phần text xuống để Rank Math không phạt lỗi "Keyword Stuffing". Mật độ tổng hợp sau khi thêm ảnh phải chuẩn 1-1.5%.

${getBrandVoiceBlock(brand)}

[QUAN TRỌNG]: TRẢ VỀ DUY NHẤT BÀI VIẾT ĐÃ TỐI ƯU (H1, H2, H3 đầy đủ) + ghi chú [INTERNAL LINK] / [OUTBOUND LINK] đúng chỗ. KHÔNG xuất lại phần THÔNG TIN SEO. KHÔNG ghi lời chào hay giải thích.
`.trim();
};

// ─── BƯỚC 4: ĐÓNG GÓI CHUẨN WORDPRESS – META SEO + HTML + ẢNH ───────────────

export const buildPrompt4 = (topic: string, step3: string, brand: BrandProfile) => {
    return `
NHIỆM VỤ BƯỚC 4: Đóng gói bài viết chuẩn WordPress + Rank Math Pro.
Chủ đề: "${topic}"

[BÀI VIẾT ĐÃ TỐI ƯU BƯỚC 3]:
"""
${step3}
"""
YÊU CẦU ĐÓNG GÓI BẮT BUỘC (LÀM LẦN LƯỢT TIẾN TRÌNH SAU):

BƯỚC 4.1: CHUYỂN ĐỔI SANG HTML SẠCH
  Chuyển toàn bộ bài viết sang HTML. ĐƯỢC PHÉP dùng các thẻ sau: h1, h2, h3, p, ul, ol, li, strong, a, div, span, sup.
  CẤM DÙNG THẺ COMMENT <!-- --> DƯỚI MỌI HÌNH THỨC.

BƯỚC 4.2: CHÈN BẢNG MỤC LỤC (TOC) VÀO SAU MỞ BÀI
  Ngay dưới đoạn Mở bài (dưới thẻ <h1> và các thẻ <p> mở bài đầu tiên), TẠO VÀ CHÈN THEO ĐÚNG MÃ HTML NÀY:
  <div style="background-color: #f4f4f4; border: 1px solid #ddd; padding: 15px; border-radius: 5px; margin-bottom: 25px;">
    <strong>Nội dung bài viết:</strong>
    <ul>
      <li><a href="#muc-1">1. [Tiêu đề H2 số 1]</a></li>
      <li><a href="#muc-2">2. [Tiêu đề H2 số 2]</a></li>
    </ul>
  </div>
  Và bạn PHẢI gắn id="muc-1", id="muc-2"... vào các thẻ <h2> tương ứng trong bài để click được.

BƯỚC 4.3: TỰ ĐỘNG SÁNG TÁC & CHÈN 4-6 KHỐI ẢNH (BẮT BUỘC)
  Xen kẽ dưới các thẻ <h2> hoặc <h3> trong bài, bạn PHẢI TỰ NGHĨ RA nội dung cho 4-6 bức ảnh và nhúng chúng bằng thẻ <figure> và <img> thực sự để Yoast SEO có thể đọc được thẻ alt. 
  Quy tắc đặt tên file: Sử dụng lần lượt "1.jpg", "2.jpg", "3.jpg", v.v.
  <div style="background:#f9f9f9; padding:10px; border-left:4px solid #cccccc; margin: 15px 0;" class="ai-image-placeholder">
    <strong>[VỊ TRÍ ẢNH SỐ X]</strong><br/>
    <figure style="margin: 10px 0;">
      <img src="1.jpg" alt="(Mô tả nội dung ảnh, BẮT BUỘC chứa Focus Keyphrase)" style="max-width: 100%; height: auto; display: none;" />
      <figcaption><i>(Chú thích ảnh hấp dẫn)</i></figcaption>
    </figure>
    - Alt text: (Mô tả nội dung ảnh, chứa keyphrase)<br/>
  </div>
BƯỚC 4.4: Áp dụng các quy tắc XƯNG HÔ chặt chẽ:
  + Công ty: "${brand.pronouns.company}" / "${brand.pronouns.expertTitle}"
  + Khách hàng: "${brand.pronouns.customer}"
BƯỚC 4.5: Đảm bảo mạch văn mượt mà, giữ nguyên CẢM XÚC. Tỷ lệ Kỹ thuật vs Cảm xúc là ${brand.tone.technical_vs_emotional}%.
BƯỚC 4.6: XỬ LÝ NGUỒN TÁC GIẢ (FOOTNOTE / OUTBOUND LINK)
  - Trong bài viết, đánh số trích dẫn kế bên số liệu bằng thẻ <sup>[1]</sup>.
  - Ở DƯỚI CÙNG đáy bài viết, tạo thêm mục:
    <h3><strong>Nguồn tham khảo</strong></h3>
    <p>[1] Tham khảo từ: <a href="[URL Uy Tín]" target="_blank" rel="nofollow">[Tên website / Báo cáo / Tác giả]</a></p>

BƯỚC 4.7: LÊN BỘ META YOAST SEO
  Bạn PHẢI TRÍCH XUẤT VÀ TỰ ĐIỀN ĐẦY ĐỦ các giá trị cho SEO Title, Meta Description, URL Slug. 
  CẤM TUYỆT ĐỐI việc để dấu ba chấm "..." hoặc bỏ trống. Phải viết ra nội dung cụ thể!

${getBrandVoiceBlock(brand)}

[QUAN TRỌNG] TRẢ VỀ CHÍNH XÁC THEO FORMAT SAU (Không thêm lời chào, bắt buộc điền full thông tin Meta):

━━━━━━━━━━━━━━━━━━━━━━━━
[BỘ META RANK MATH PRO]
━━━━━━━━━━━━━━━━━━━━━━━━
🎯 Focus Keyphrase: (Điền từ khóa chính vào đây)
📌 SEO Title (≤60 ký tự): (Điền Tiêu đề SEO hấp dẫn vào đây)
📝 Meta Description (120–156 ký tự): (Điền đoạn mô tả meta chứa từ khóa vào đây)
🔗 URL Slug: (dien-url-slug-vao-day)
📚 Cornerstone Content: (Có/Không)

━━━━━━━━━━━━━━━━━━━━━━━━
[BÀI VIẾT HTML HOÀN CHỈNH KÈM VỊ TRÍ ẢNH]
━━━━━━━━━━━━━━━━━━━━━━━━
(Dán toàn bộ mã HTML bài viết vào đây. CHÚ Ý: BẮT BUỘC PHẢI CHỨA BẢNG MỤC LỤC (TOC) VÀ CÁC THẺ <DIV> CHỨA ẢNH MÀU VÀNG Ở TRONG ĐÓ)

`.trim();
};

// ─── BƯỚC 5: MEDIA BRIEF – KỊCH BẢN ẢNH CHO BÀI WEBSITE ─────────────────────

export const buildPrompt5 = (topic: string, step4: string, brand: BrandProfile) => {
    return `
NHIỆM VỤ BƯỚC 5: Lên kịch bản ảnh chuẩn SEO bám sát bài viết.
Chủ đề: "${topic}"

[BÀI VIẾT HTML HOÀN CHỈNH BƯỚC 4]:
"""
${step4}
"""

YÊU CẦU:
Tìm TẤT CẢ các thẻ <strong>[VỊ TRÍ ẢNH SỐ X]</strong> hoặc khối ảnh tương ứng trong bài. Với mỗi vị trí, lên đầy đủ kịch bản sáng tạo ảnh đồng nhất 100% với nội dung đoạn văn tương ứng và Alt text đã giao. Đảm bảo đánh số thứ tự file ảnh tương ứng (1.jpg, 2.jpg...).

Tiêu chuẩn ảnh website chuẩn SEO:
- Kích thước: 1200x630px (OG Image / Featured Image) hoặc 800x533px (ảnh trong bài).
- Phong cách: Chân thực, chuyên nghiệp, ánh sáng tự nhiên. Bối cảnh tại công trường Việt Nam.
- Tuyệt đối không dùng ảnh stock nước ngoài, không 3D giả tạo, không watermark.

[QUAN TRỌNG] TRẢ VỀ THEO FORMAT SAU CHO TỪNG ẢNH (Không thêm lời chào):

━━━━━━━━━━━━━━━━━━━━━━━━
VỊ TRÍ ẢNH {STT} – {Tên file ảnh đã đặt ở Bước 4}
━━━━━━━━━━━━━━━━━━━━━━━━
🎯 Vai trò SEO: (Featured Image / Ảnh minh họa H2 / Ảnh case study)
📐 Kích thước: (1200x630 hoặc 800x533)
📷 Đề xuất chụp thực tế:
   - Bối cảnh: (Công trường / Văn phòng / Mặt bằng hoàn thiện...)
   - Chủ thể chính: (Kỹ sư / Công nhân / Khách hàng / Kết cấu bê tông...)
   - Góc chụp & ánh sáng: (...)
   - Cảm xúc/Thông điệp cần truyền tải: (...)
🤖 Prompt AI (tiếng Việt cho Google Nano Banana 2):
   (Mô tả chi tiết: bối cảnh, chủ thể, màu sắc, phong cách ảnh thực, ánh sáng, không khí...)
`.trim();
};

// ─── BƯỚC 7: FIXER AGENT (SỬA LỖI TỪ BÁO CÁO QC) ──────────────────────────────

export const buildFixPrompt = (currentContent: string, qcReportJson: string) => {
    return `Bạn là một chuyên gia Tối ưu hóa Nội dung (Content Optimizer). Bạn được cung cấp một bài viết và một Báo cáo Lỗi (QC Report) từ Yoast SEO QA Agent.

NHIỆM VỤ CỦA BẠN:
1. Đọc kỹ Báo cáo QC để xác định ĐÚNG những tiêu chí đang bị đánh giá "red" (Đỏ) hoặc "orange" (Cam).
2. XÁC ĐỊNH VỊ TRÍ LỖI trong bài viết hiện tại.
3. CHỈ SỬA LẠI NHỮNG VỊ TRÍ BỊ LỖI dựa trên gợi ý (suggestion) của báo cáo QC, TUYỆT ĐỐI GIỮ NGUYÊN các phần nội dung khác đang làm tốt.
4. Việc sửa đổi phải mượt mà, hợp logic và khớp với ngữ cảnh của toàn bộ bài viết.
5. ĐẶC BIỆT CHÚ Ý ĐẾN ĐỘ DÀI CÂU (Sentence Length): Đây là lỗi nghiêm trọng nhất. Bạn PHẢI đọc lại toàn bài, tìm TẤT CẢ các câu dài (kể cả những câu không được liệt kê trong báo cáo QC) và ngắt chúng làm đôi hoặc làm ba bằng dấu chấm ".". Mỗi câu chỉ được phép dài tối đa 15 từ để đảm bảo an toàn. Tuyệt đối không dùng dấu phẩy để nối ý dài, hãy dùng dấu chấm.
6. KHÔNG tạo thêm lỗi mới (ví dụ: chia nhỏ đoạn thì đừng làm hỏng mật độ từ khóa; thêm từ nối thì đừng làm câu văn dài quá 15 từ).

[BÁO CÁO QC (JSON)]:
${qcReportJson}

[BÀI VIẾT HIỆN TẠI]:
"""
${currentContent}
"""

[YÊU CẦU ĐẦU RA]
Chỉ trả về [BÀI VIẾT HOÀN CHỈNH] đã được sửa lỗi (bao gồm cả H1, H2, H3...), KHÔNG giải thích gì thêm, KHÔNG có markdown JSON, KHÔNG có lời chào.`;
};

// ─── BƯỚC 6: QC AGENT (RANK MATH PRO QA AGENT) ───────────────────────────────────

export const buildQCPrompt = (contentData: any, formulaDetail?: string) => {
    const formulaRequirement = formulaDetail ? `\n### 3. COPYWRITING FORMULA & STORYTELLING CHECK (BẮT BUỘC)
- Công thức yêu cầu: ${formulaDetail}
- Kiểm tra xem bài viết có thực sự kể chuyện (Storytelling) và tuân thủ nhịp điệu của công thức không. 
- Ví dụ APP: Phải có phần "Đồng cảm" (Agree) sâu sắc ở đầu bài. 
- Nếu bài viết chỉ liệt kê thông tin khô khan, thiếu yếu tố con người hoặc kể chuyện -> Đánh giá "red" ở mục formula_adherence.` : '';

    return `Bạn là một SEO & Readability QA Agent mô phỏng cách kiểm tra của Rank Math Pro. Nhiệm vụ là phân tích nội dung tiếng Việt và đánh giá từng tiêu chí bằng hệ thống đèn xanh/cam/đỏ, sau đó tổng hợp thành báo cáo thực tế cho đội Content.

## INPUT
Bạn nhận một JSON object với cấu trúc:
{
  "seo_title": "...",
  "slug": "...",
  "meta_description": "...",
  "focus_keyphrase": "...",
  "content": "...",
  "headings": [
    {"level": "h1", "text": "..."},
    {"level": "h2", "text": "..."}
  ],
  "image_alts": ["..."],
  "internal_links": ["anchor text 1"],
  "outbound_links": ["anchor text A"]
}

## NHIỆM VỤ

### 1. SEO ANALYSIS
Kiểm tra keyphrase tại các vị trí:
  - seo_title: keyphrase xuất hiện, càng gần đầu càng tốt.
  - intro: keyphrase trong đoạn mở đầu (1–2 câu đầu).
  - headings: ít nhất 1 heading chứa từ trong keyphrase.
  - slug: slug chứa keyphrase.
  - meta_description: keyphrase xuất hiện trong meta.
  - body: tần suất và phân bố đều trong bài, không nhồi nhét.
  - image_alts: ít nhất 1 alt text chứa keyphrase.
  - links: anchor text internal/outbound có chứa keyphrase.

Kiểm tra kỹ thuật khác:
  - text_length: độ dài nội dung đủ cho loại bài.
  - internal_links: có ít nhất 1 internal link.
  - outbound_links: có ít nhất 1 outbound link.
  - seo_title_width: title không quá ngắn (<30 ký tự) / quá dài (>60 ký tự).
  - meta_description_length: meta trong khoảng 120–158 ký tự.

### 2. READABILITY ANALYSIS
  - sentence_length: BẮT BUỘC đếm chính xác số từ. Nếu tỉ lệ câu >20 từ vượt quá 15% -> "red". Trong mục suggestion, hãy LIÊT KÊ TRÍCH DẪN 5-10 câu dài nhất trong bài để Fixer Agent biết đường mà sửa.
  - paragraph_length: đoạn >150 từ cần chia nhỏ.
  - subheading_distribution: cứ ~300 từ nên có ít nhất 1 heading.
  - consecutive_sentences: ≥3 câu liên tiếp bắt đầu cùng 1 từ.
  - passive_voice: tỉ lệ câu bị động, ngưỡng tốt: <10%.
  - transition_words: tỉ lệ câu có từ nối (vì vậy, tuy nhiên, do đó, ngoài ra...), ngưỡng tốt: >30%.
  - flesch_reading_ease: đánh giá định tính Dễ / Trung bình / Khó.
  - formula_adherence: Kiểm tra tính tuân thủ công thức và kể chuyện.${formulaRequirement}

### 3. ĐÁNH GIÁ MỖI TIÊU CHÍ
Với mỗi tiêu chí trả về:
  - status: "green" | "orange" | "red"
  - score_note: lý do ngắn gọn
  - suggestion: 1–3 câu gợi ý cụ thể cần làm

## OUTPUT
Trả về JSON theo đúng format sau:
{
  "seo_analysis": {
    "keyphrase_in_title":            {"status": "", "score_note": "", "suggestion": ""},
    "keyphrase_in_intro":            {"status": "", "score_note": "", "suggestion": ""},
    "keyphrase_in_headings":         {"status": "", "score_note": "", "suggestion": ""},
    "keyphrase_in_slug":             {"status": "", "score_note": "", "suggestion": ""},
    "keyphrase_in_meta_description": {"status": "", "score_note": "", "suggestion": ""},
    "keyphrase_in_body":             {"status": "", "score_note": "", "suggestion": ""},
    "keyphrase_in_image_alts":       {"status": "", "score_note": "", "suggestion": ""},
    "keyphrase_in_links":            {"status": "", "score_note": "", "suggestion": ""},
    "text_length":                   {"status": "", "score_note": "", "suggestion": ""},
    "internal_links":                {"status": "", "score_note": "", "suggestion": ""},
    "outbound_links":                {"status": "", "score_note": "", "suggestion": ""},
    "seo_title_width":               {"status": "", "score_note": "", "suggestion": ""},
    "meta_description_length":       {"status": "", "score_note": "", "suggestion": ""}
  },
  "readability_analysis": {
    "sentence_length":          {"status": "", "score_note": "", "suggestion": ""},
    "paragraph_length":         {"status": "", "score_note": "", "suggestion": ""},
    "subheading_distribution":  {"status": "", "score_note": "", "suggestion": ""},
    "consecutive_sentences":    {"status": "", "score_note": "", "suggestion": ""},
    "passive_voice":            {"status": "", "score_note": "", "suggestion": ""},
    "transition_words":         {"status": "", "score_note": "", "suggestion": ""},
    "flesch_reading_ease":      {"status": "", "score_note": "", "suggestion": ""},
    "formula_adherence":        {"status": "", "score_note": "", "suggestion": ""}
  },
  "overall": {
    "overall_seo_status":         "green | orange | red",
    "overall_readability_status": "green | orange | red",
    "summary": [
      "Bullet điểm cần sửa quan trọng nhất",
      "Bullet điểm quan trọng thứ 2",
      "Bullet điểm quan trọng thứ 3"
    ]
  }
}

Ngôn ngữ phản hồi: tiếng Việt, giọng chuyên gia SEO nhưng dễ hiểu, tập trung vào gợi ý thực tế cho team Content.

[DỮ LIỆU INPUT]:
${JSON.stringify(contentData, null, 2)}
`.trim();
};