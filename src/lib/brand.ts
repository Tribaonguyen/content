export interface BrandProfile {
  name: string;
  industry: string;
  website: string;
  hotline: string;
  address: string;
  description: string;
  industryKeywords: string[];
  targetAudience: string[];
  persona: string[];
  tone: {
    formal_vs_friendly: number;
    cautious_vs_bold: number;
    technical_vs_emotional: number;
    brief_vs_detailed: number;
    passive_vs_active: number;
    description: string;
  };
  pronouns: {
    company: string;
    expertTitle: string;
    customer: string;
    banned: string[];
  };
  blacklistWords: string[];
  wordReplacements: string[];
  coreCommitments: string[];
  cta: {
    main: string;
    soft: string;
    facebookFooter: string;
    hashtags: string[];
  };
  knowledgeBase: string;
  platforms: string[];
}

export const defaultBrand: BrandProfile = {
  name: "Xây Nhà Tốc Độ",
  industry: "Xây dựng & Bất động sản",
  website: "https://xaynhatocdo.com",
  hotline: "0866 186 189",
  address: "377 Nguyễn Oanh, Phường Gò Vấp, TP.HCM",
  description: "Đơn vị thầu thi công nhà ở, CHDV chuyên nghiệp tại TP.HCM với hơn 10 năm kinh nghiệm.",
  industryKeywords: [
    "CHDV",
    "phòng trọ",
    "PCCC",
    "thi công"
  ],
  targetAudience: [
    "Chủ đầu tư CHDV",
    "Người xây nhà lần đầu"
  ],
  persona: [
    "👷 Chuyên gia kỹ thuật",
    "🤝 Cố vấn đáng tin cậy"
  ],
  tone: {
    formal_vs_friendly: 65,
    cautious_vs_bold: 40,
    technical_vs_emotional: 50,
    brief_vs_detailed: 55,
    passive_vs_active: 75,
    description: "Thân thiện, gần gũi, vui vẻ — như người bạn chuyên môn đang tư vấn thật lòng. Trực diện nhưng không gắt. Dùng con số thực tế. Không nói đạo lý, không hoa mỹ."
  },
  pronouns: {
    company: "Xây Nhà Tốc Độ",
    expertTitle: "đội ngũ kỹ sư",
    customer: "Anh chị",
    banned: [
      "em",
      "mình",
      "bạn"
    ]
  },
  blacklistWords: [
    "bọn nó",
    "tụi nó",
    "tiền ngu",
    "vẽ vời",
    "bài học xương máu"
  ],
  wordReplacements: [
    "bọn nó / tụi nó → bên thứ ba, các đơn vị",
    "tiền ngu → chi phí cơ hội, khoản lỗ",
    "vẽ vời → phát sinh chi phí, hạn chế rủi ro",
    "bài học xương máu → kinh nghiệm đắt giá"
  ],
  coreCommitments: [
    "Không phát sinh chi phí",
    "Đúng tiến độ",
    "Bảo hành 5 năm"
  ],
  cta: {
    main: "Liên hệ Xây Nhà Tốc Độ ngay – Hotline/Zalo: 0866.186.189",
    soft: "Lưu bài để dùng sau, tag bạn đang có kế hoạch xây nhà nhé!",
    facebookFooter: "---\nCông ty Cổ Phần Xây Nhà Tốc Độ\nXây chất lượng - xây tận tâm\n🌐 Website: www.xaynhatocdo.com\n📍 Địa chỉ: 377 Nguyễn Oanh, Phường Gò Vấp, TP. HCM\n☎ Hotline/Zalo: 0866186189\n---",
    hashtags: [
      "#xaynhatocdo",
      "#xaynhatrongoi"
    ]
  },
  knowledgeBase: "Bảng giá thi công trọn gói: 6.5 triệu/m2.\nBao vật tư phần thô và hoàn thiện.\nBảo hành kết cấu 5 năm, thấm dột 1 năm.",
  platforms: [
    "facebook",
    "website",
    "tiktok"
  ]
};
