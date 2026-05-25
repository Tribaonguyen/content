'use client';

import React, { useState, useEffect, useRef } from 'react';
import { Settings, Play, Plus, Trash2, Edit3, Loader2, CheckCircle2, PlaySquare, Download, Compass, HelpCircle, FileText, Target, Sliders, Layers, ChevronRight, Check, X } from 'lucide-react';
import * as XLSX from 'xlsx';
import { buildPrompt1, buildPrompt2, buildPrompt3, buildPrompt4, buildPrompt5, getSystemPromptWeb, WEB_CONTENT_TYPES } from '@/lib/promptsSiloMap';
import { BrandProfile, defaultBrand } from '@/lib/brand';
import ArticleReviewModal from '@/components/ArticleReviewModal';

/* =====================================================
   TYPE DEFINITIONS
   ===================================================== */
interface AppConfig {
  apiProvider: 'vertex' | 'aistudio';
  apiKey?: string;
  saJson: string;
  region: string;
  model: string;
  wpUrl?: string;
  wpUsername?: string;
  wpPassword?: string;
  wpAppPassword?: string;
}

export interface ArticleTask {
  id: string;
  topic: string;
  keyword?: string;
  contentType?: string;
  formula?: string;
  audience: string;
  knowledgeBase?: string;
  status: 'idle' | 'running' | 'completed' | 'error';
  currentStep: number;
  output1?: string;
  output2?: string;
  output3?: string;
  output4?: string;
  output5?: string;
  errorMsg?: string;
  platform?: 'facebook' | 'website' | 'phanhoang';
}

export interface SitemapNode {
  id: string;
  parentId: string | null;
  level: 0 | 1 | 2 | 3;
  title: string;
  keyword: string;
  slug: string;
  url?: string;
  volume?: string;
  difficulty?: number; // -1 đại diện cho trống
  intent?: 'Informational' | 'Commercial' | 'Transactional' | string;
  formula?: string;
  contentType?: string;
  audience?: string;
  status?: 'planned' | 'writing' | 'completed' | 'published';
  wpPostId?: number;
}

const getInitialSitemap = (): SitemapNode[] => [
  // Cấp 0: Trang chủ
  {
    id: 'home',
    parentId: null,
    level: 0,
    title: 'Trang Chủ Xây Nhà Tốc Độ',
    keyword: 'xây nhà tốc độ',
    slug: '',
    url: 'https://xayynhatocdo.com',
    status: 'published'
  },
  // Cấp 1: Các Silo chính
  {
    id: 'silo-xaydung',
    parentId: 'home',
    level: 1,
    title: 'Thi Công Xây Dựng Trọn Gói',
    keyword: 'xây dựng trọn gói',
    slug: 'xay-dung-tron-goi',
    url: 'https://xayynhatocdo.com/xay-dung-tron-goi',
    status: 'published'
  },
  {
    id: 'silo-phaply',
    parentId: 'home',
    level: 1,
    title: 'Tư Vấn Thủ Tục Pháp Lý Xây Dựng',
    keyword: 'pháp lý xây dựng',
    slug: 'phap-ly-xay-dung',
    url: 'https://xayynhatocdo.com/phap-ly-xay-dung',
    status: 'published'
  },
  // Cấp 2: Các Sub-Silos
  {
    id: 'subsilo-nhatro',
    parentId: 'silo-xaydung',
    level: 2,
    title: 'Xây Nhà Trọ Giá Rẻ',
    keyword: 'xây nhà trọ',
    slug: 'xay-nha-tro',
    url: '',
    status: 'planned'
  },
  {
    id: 'subsilo-chdv',
    parentId: 'silo-xaydung',
    level: 2,
    title: 'Xây Căn Hộ Dịch Vụ',
    keyword: 'xây căn hộ dịch vụ',
    slug: 'xay-can-ho-dich-vu',
    url: '',
    status: 'planned'
  },
  {
    id: 'subsilo-pccc',
    parentId: 'silo-phaply',
    level: 2,
    title: 'Thủ Tục Phòng Cháy Chữa Cháy PCCC',
    keyword: 'thủ tục pccc xây dựng',
    slug: 'thu-tuc-pccc-xay-dung',
    url: '',
    status: 'planned'
  },
  // Cấp 3: Các bài Post chi tiết
  // Sub-Silo 1: Xây nhà trọ
  {
    id: 'post-nhatro-chiphi',
    parentId: 'subsilo-nhatro',
    level: 3,
    title: 'Chi phí xây nhà trọ 1 trệt 2 lầu/3 lầu tại TP.HCM bao nhiêu 1m2? Bảng giá 2026',
    keyword: 'chi phí xây nhà trọ 1 trệt 2 lầu tp hcm',
    slug: 'chi-phi-xay-nha-tro-1-tret-2-lau-tp-hcm',
    url: '',
    volume: '-',
    difficulty: -1,
    intent: 'Commercial',
    formula: '5W1H',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Chủ đầu tư có đất muốn xây nhà trọ cho thuê tối ưu lợi nhuận tại TP.HCM',
    status: 'planned'
  },
  {
    id: 'post-nhatro-thietke',
    parentId: 'subsilo-nhatro',
    level: 3,
    title: 'Thiết kế nhà trọ đẹp, tối ưu diện tích và công năng cho thuê tại TP.HCM',
    keyword: 'thiết kế nhà trọ đẹp',
    slug: 'thiet-ke-nha-tro-dep',
    url: '',
    volume: '90',
    difficulty: 28,
    intent: 'Informational',
    formula: 'APP',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Chủ đầu tư muốn xây dựng phòng trọ thẩm mỹ, giá thuê cao',
    status: 'planned'
  },
  {
    id: 'post-nhatro-giayphep',
    parentId: 'subsilo-nhatro',
    level: 3,
    title: 'Kinh nghiệm xin giấy phép xây dựng nhà trọ tại các quận TP.HCM chi tiết 2026',
    keyword: 'xin giấy phép xây dựng nhà trọ tp hcm',
    slug: 'xin-giay-phep-xay-dung-nha-tro-tp-hcm',
    url: '',
    volume: '-',
    difficulty: -1,
    intent: 'Informational',
    formula: '5W1H',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Chủ đầu tư chưa nắm rõ quy trình làm hồ sơ xin phép xây dựng phòng trọ',
    status: 'planned'
  },
  // Sub-Silo 2: CHDV
  {
    id: 'post-chdv-dutoan',
    parentId: 'subsilo-chdv',
    level: 3,
    title: 'Dự toán chi phí xây căn hộ dịch vụ mini/cao cấp tại TP.HCM theo m2 mới nhất',
    keyword: 'chi phí xây căn hộ dịch vụ tp hcm',
    slug: 'chi-phi-xay-can-ho-dich-vu-tp-hcm',
    url: '',
    volume: '-',
    difficulty: -1,
    intent: 'Commercial',
    formula: '5W1H',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Chủ nhà có tài chính muốn chuyển đổi sang làm căn hộ dịch vụ cho thuê',
    status: 'planned'
  },
  {
    id: 'post-chdv-thietke',
    parentId: 'subsilo-chdv',
    level: 3,
    title: 'Thiết kế căn hộ dịch vụ hiện đại, tiện nghi tối ưu hóa công suất thuê',
    keyword: 'thiết kế căn hộ dịch vụ',
    slug: 'thiet-ke-can-ho-dich-vu',
    url: '',
    volume: '170',
    difficulty: 40,
    intent: 'Informational',
    formula: 'APP',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Người kinh doanh CHDV muốn tạo trải nghiệm cao cấp cho khách thuê',
    status: 'planned'
  },
  {
    id: 'post-chdv-phaply',
    parentId: 'subsilo-chdv',
    level: 3,
    title: 'Thủ tục pháp lý cần biết khi xây dựng và vận hành CHDV tại TP.HCM 2026',
    keyword: 'thủ tục xây dựng căn hộ dịch vụ tp hcm',
    slug: 'thu-tuc-xay-dung-can-ho-dich-vu-tp-hcm',
    url: '',
    volume: '-',
    difficulty: -1,
    intent: 'Informational',
    formula: '5W1H',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Chủ nhà lo ngại các vấn đề sai phép, phạt hành chính khi kinh doanh CHDV',
    status: 'planned'
  },
  // Sub-Silo 3: PCCC
  {
    id: 'post-pccc-quydinh',
    parentId: 'subsilo-pccc',
    level: 3,
    title: 'Quy định PCCC mới nhất cho nhà trọ, căn hộ dịch vụ tại TP.HCM 2026: Cập nhật',
    keyword: 'quy định pccc nhà trọ tp hcm',
    slug: 'quy-dinh-pccc-nha-tro-tp-hcm',
    url: '',
    volume: '-',
    difficulty: -1,
    intent: 'Informational',
    formula: '5W1H',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Chủ nhà trọ, chung cư mini đang lo ngại về đợt tổng rà soát PCCC tại TP.HCM',
    status: 'planned'
  },
  {
    id: 'post-pccc-thamduyet',
    parentId: 'subsilo-pccc',
    level: 3,
    title: 'Hồ sơ thẩm duyệt thiết kế PCCC gồm những gì và nộp ở đâu? Hướng dẫn chi tiết',
    keyword: 'hồ sơ thẩm duyệt pccc',
    slug: 'ho-so-tham-duyet-pccc',
    url: '',
    volume: '40',
    difficulty: 2,
    intent: 'Informational',
    formula: '5W1H',
    contentType: 'Blog SEO / Bài viết dài',
    audience: 'Kỹ sư thiết kế, chủ thầu, chủ đầu tư dự án xây dựng cần làm hồ sơ duyệt PCCC',
    status: 'planned'
  }
];

/* =====================================================
   VISUAL SILO CHART COMPONENT (NOTEBOOK LM STYLE)
   ===================================================== */
interface SiloVisualChartProps {
  sitemap: SitemapNode[];
}

const SiloVisualChart: React.FC<SiloVisualChartProps> = ({ sitemap }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [connections, setConnections] = useState<{ x1: number; y1: number; x2: number; y2: number; published: boolean; childId: string; parentId: string }[]>([]);
  const [hoveredNodeId, setHoveredNodeId] = useState<string | null>(null);
  
  // Collapse state
  const [collapsedNodes, setCollapsedNodes] = useState<Set<string>>(new Set());

  // Pan / Zoom states
  const [transform, setTransform] = useState({ x: 80, y: 150, scale: 0.85 });
  const [isDragging, setIsDragging] = useState(false);
  const dragStart = useRef({ x: 0, y: 0 });

  const homeNode = sitemap.find(n => n.level === 0);

  const isNodeRelated = (nodeId: string, targetId: string): boolean => {
    if (nodeId === targetId) return true;
    const node = sitemap.find(n => n.id === nodeId);
    if (!node) return false;
    if (node.parentId === targetId) return true;
    if (node.parentId && isNodeRelated(node.parentId, targetId)) return true;

    const target = sitemap.find(n => n.id === targetId);
    if (target && target.parentId === nodeId) return true;
    if (target && target.parentId && isNodeRelated(nodeId, target.parentId)) return true;

    return false;
  };

  const isLinkActive = (parentId: string, childId: string) => {
    if (!hoveredNodeId) return true;
    return isNodeRelated(parentId, hoveredNodeId) && isNodeRelated(childId, hoveredNodeId);
  };

  const updatePaths = () => {
    if (!containerRef.current) return;
    const contentEl = document.getElementById('silo-visual-content');
    if (!contentEl) return;
    
    // We must use the bounding client rects and factor out the scale to get unscaled coordinates for the SVG.
    const contentRect = contentEl.getBoundingClientRect();
    const newConnections: typeof connections = [];

    sitemap.forEach(node => {
      if (node.parentId) {
        const parentEl = document.getElementById(`node-card-${node.parentId}`);
        const childEl = document.getElementById(`node-card-${node.id}`);
        // Only draw connection if both elements are in the DOM (i.e. not collapsed)
        if (parentEl && childEl) {
          const parentRect = parentEl.getBoundingClientRect();
          const childRect = childEl.getBoundingClientRect();

          // Relative to the scaled content element, then divided by scale to get intrinsic SVG coordinates
          const x1 = (parentRect.right - contentRect.left) / transform.scale;
          const y1 = (parentRect.top + parentRect.height / 2 - contentRect.top) / transform.scale;
          const x2 = (childRect.left - contentRect.left) / transform.scale;
          const y2 = (childRect.top + childRect.height / 2 - contentRect.top) / transform.scale;

          newConnections.push({
            x1, y1, x2, y2,
            published: node.status === 'published' || !!node.url,
            childId: node.id,
            parentId: node.parentId
          });
        }
      }
    });

    setConnections(newConnections);
  };

  useEffect(() => {
    // A small delay ensures DOM has re-rendered
    const timer = setTimeout(updatePaths, 150);
    window.addEventListener('resize', updatePaths);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', updatePaths);
    };
  }, [sitemap, transform.scale, collapsedNodes]); // Re-calculate when scale or collapse state changes

  useEffect(() => {
    updatePaths();
  }, [transform]);

  const toggleCollapse = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCollapsedNodes(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsDragging(true);
    dragStart.current = { x: e.clientX - transform.x, y: e.clientY - transform.y };
  };

  const handleMouseMove = (e: React.MouseEvent) => {
    if (!isDragging) return;
    setTransform(prev => ({ ...prev, x: e.clientX - dragStart.current.x, y: e.clientY - dragStart.current.y }));
  };

  const handleMouseUp = () => setIsDragging(false);
  const handleMouseLeave = () => setIsDragging(false);

  const handleWheel = (e: React.WheelEvent) => {
    // Disable default browser scrolling/zooming in this container
    e.stopPropagation();
    if (e.ctrlKey || e.metaKey || e.shiftKey) {
      const zoomFactor = -e.deltaY * 0.002;
      setTransform(prev => ({ ...prev, scale: Math.min(Math.max(0.1, prev.scale + zoomFactor), 2.5) }));
    } else {
      // Normal wheel = pan
      setTransform(prev => ({ ...prev, x: prev.x - e.deltaX, y: prev.y - e.deltaY }));
    }
  };

  const zoomIn = () => setTransform(prev => ({ ...prev, scale: Math.min(prev.scale + 0.1, 2.5) }));
  const zoomOut = () => setTransform(prev => ({ ...prev, scale: Math.max(prev.scale - 0.1, 0.2) }));
  const resetZoom = () => setTransform({ x: 80, y: 150, scale: 0.85 });

  const renderNode = (node: SitemapNode) => {
    const isCollapsed = collapsedNodes.has(node.id);
    const children = sitemap.filter(n => n.parentId === node.id);
    const hasChild = children.length > 0;
    const isPub = node.status === 'published' || !!node.url;
    const isHovered = hoveredNodeId === node.id || (hoveredNodeId && isNodeRelated(node.id, hoveredNodeId));

    let cardColorClasses = "";
    let headerText = "";
    let headerClasses = "";
    let contentClasses = "";

    if (node.level === 0) {
      cardColorClasses = isHovered ? 'border-blue-500 scale-[1.02] shadow-blue-500/20' : 'border-slate-300 shadow-md hover:border-blue-300';
      headerText = 'Root (Cấp 0)';
      headerClasses = 'text-slate-500';
      contentClasses = 'text-slate-800 font-extrabold text-[15px]';
    } else if (node.level === 1) {
      cardColorClasses = isHovered ? 'border-emerald-500 scale-[1.02] shadow-emerald-500/10' : 'border-emerald-200 shadow-sm hover:border-emerald-300';
      headerText = 'Silo chính (Cấp 1)';
      headerClasses = 'text-emerald-600';
      contentClasses = 'text-slate-800 font-bold text-sm';
    } else if (node.level === 2) {
      cardColorClasses = isHovered ? 'border-sky-500 scale-[1.02] shadow-sky-500/10' : 'border-sky-200 shadow-sm hover:border-sky-300';
      headerText = 'Sub-Silo (Cấp 2)';
      headerClasses = 'text-sky-600';
      contentClasses = 'text-slate-800 font-bold text-sm';
    } else {
      cardColorClasses = isHovered ? 'border-orange-400 scale-[1.02] shadow-orange-400/20' : isPub ? 'border-emerald-300 shadow-sm' : 'border-slate-200 opacity-90 shadow-sm hover:border-orange-200';
      headerText = 'Post (Cấp 3)';
      headerClasses = 'text-orange-500';
      contentClasses = 'text-slate-800 font-semibold text-sm';
    }

    return (
      <div key={node.id} className="flex items-center gap-16 relative">
        {/* The Node Card */}
        <div className="relative pointer-events-auto">
          <div 
            id={`node-card-${node.id}`}
            onMouseEnter={() => setHoveredNodeId(node.id)}
            onMouseLeave={() => setHoveredNodeId(null)}
            className={`bg-white border-2 rounded-xl p-4 transition-all w-full min-w-[240px] max-w-[300px] z-10 relative ${cardColorClasses}`}
          >
            <div className="flex items-center justify-between mb-1.5">
              <span className={`text-[10px] font-extrabold uppercase tracking-wider ${headerClasses}`}>{headerText}</span>
              {node.level === 3 && (
                isPub ? (
                  <span className="text-[9px] bg-emerald-100 text-emerald-700 px-2 py-0.5 rounded font-extrabold uppercase tracking-wider">Live</span>
                ) : (
                  <span className="text-[9px] bg-slate-100 text-slate-500 px-2 py-0.5 rounded font-extrabold uppercase tracking-wider">Draft</span>
                )
              )}
            </div>
            <h5 className={`${contentClasses} leading-snug line-clamp-2`} title={node.title}>{node.title}</h5>
            
            <div className="flex items-center justify-between mt-2.5 pt-2 border-t border-slate-100 text-[11px] text-slate-500">
               {node.level === 0 ? (
                 <span className="font-mono truncate">{node.url || 'xaynhatocdo.com'}</span>
               ) : (
                 <span className={`font-mono truncate max-w-[150px] ${node.level === 3 ? 'text-orange-600/80' : node.level === 2 ? 'text-sky-700/80' : 'text-emerald-700/80'}`}>KW: {node.keyword}</span>
               )}
               {node.level === 3 && node.volume && node.volume !== '-' && (
                 <span className="bg-slate-100 px-2 py-0.5 rounded text-slate-600 font-bold">Vol: {node.volume}</span>
               )}
            </div>
          </div>
          
          {/* Expand / Collapse Button */}
          {hasChild && (
            <button 
              onClick={(e) => toggleCollapse(node.id, e)}
              className="absolute -right-3 top-1/2 -translate-y-1/2 w-6 h-6 bg-white border border-slate-300 hover:border-blue-400 hover:text-blue-500 text-slate-500 font-black rounded-full flex items-center justify-center text-[16px] shadow-sm z-20 transition-colors focus:outline-none"
              title={isCollapsed ? "Mở rộng" : "Thu gọn"}
            >
              <span className="leading-none mb-[2px]">{isCollapsed ? '+' : '-'}</span>
            </button>
          )}
        </div>

        {/* Children Container */}
        {!isCollapsed && hasChild && (
          <div className="flex flex-col justify-center gap-6 relative">
            {children.map(child => renderNode(child))}
          </div>
        )}
      </div>
    );
  };

  return (
    <div 
      ref={containerRef} 
      className="relative w-full h-[700px] bg-[#f8f9fa] rounded-2xl overflow-hidden shadow-inner border border-slate-200 select-none"
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseLeave}
      onWheel={handleWheel}
      style={{ cursor: isDragging ? 'grabbing' : 'grab' }}
    >
      {/* Background Dot Grid */}
      <div className="absolute inset-0 bg-[radial-gradient(#e2e8f0_1.5px,transparent_1.5px)] [background-size:24px_24px] pointer-events-none"></div>
      
      {/* Zoom Controls */}
      <div className="absolute bottom-6 right-6 z-50 flex flex-col gap-2 bg-white p-2 rounded-xl border border-slate-200 shadow-md pointer-events-auto">
        <button onClick={zoomIn} className="p-2 hover:bg-slate-100 rounded-lg text-slate-600" title="Phóng to">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6v6m0 0v6m0-6h6m-6 0H6" /></svg>
        </button>
        <button onClick={resetZoom} className="p-1.5 hover:bg-slate-100 rounded-lg text-slate-600 font-bold text-[10px] text-center" title="Mặc định">
          {Math.round(transform.scale * 100)}%
        </button>
        <button onClick={zoomOut} className="p-2 hover:bg-slate-100 rounded-lg text-slate-600" title="Thu nhỏ">
          <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 12H4" /></svg>
        </button>
      </div>

      <div className="absolute top-4 left-4 z-50 bg-white/90 backdrop-blur px-4 py-2 rounded-xl border border-slate-200 text-xs font-semibold text-slate-600 shadow-sm pointer-events-none">
        <span className="mr-2">💡 Gợi ý:</span>
        Kéo thả để di chuyển. Cuộn chuột (hoặc Ctrl+Cuộn) để thu phóng. Bấm nút <strong>+/-</strong> để thu gọn/mở rộng.
      </div>

      {/* Transform Container */}
      <div 
        id="silo-visual-content"
        className="absolute top-0 left-0 origin-top-left transition-transform duration-75 ease-linear pointer-events-none"
        style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})` }}
      >
        {/* Connecting Lines */}
        <svg className="absolute inset-0 z-0" style={{ width: 10000, height: 10000, overflow: 'visible' }}>
          {connections.map((c, idx) => {
            const active = isLinkActive(c.parentId, c.childId);
            const isHoveredLine = hoveredNodeId && (isNodeRelated(c.parentId, hoveredNodeId) && isNodeRelated(c.childId, hoveredNodeId));
            
            let strokeColor = "#cbd5e1"; // slate-300
            let strokeWidth = 2;
            let opacity = 0.5;

            if (c.published) {
              strokeColor = "#10b981"; // emerald-500
              strokeWidth = 2.5;
              opacity = 0.8;
            }
            if (isHoveredLine) {
              strokeColor = "#3b82f6"; // blue-500
              strokeWidth = 3;
              opacity = 1;
            } else if (hoveredNodeId && !active) {
              opacity = 0.1;
            }

            return (
              <path 
                key={idx}
                d={`M ${c.x1} ${c.y1} C ${(c.x1 + c.x2)/2} ${c.y1}, ${(c.x1 + c.x2)/2} ${c.y2}, ${c.x2} ${c.y2}`}
                fill="none"
                stroke={strokeColor}
                strokeWidth={strokeWidth}
                strokeOpacity={opacity}
                className="transition-all duration-300 ease-out"
              />
            );
          })}
        </svg>

        {/* Recursive Tree Layout */}
        <div className="relative z-10 w-max h-max p-16">
          {homeNode && renderNode(homeNode)}
        </div>
      </div>
    </div>
  );
};

export default function Dashboard() {
  // Config states
  const [config, setConfig] = useState<AppConfig>({
    apiProvider: 'aistudio',
    apiKey: '',
    saJson: '',
    region: 'us-central1',
    model: 'gemini-2.5-flash',
    wpUrl: '',
    wpUsername: '',
    wpPassword: ''
  });
  const [showSettings, setShowSettings] = useState(false);
  const [wpTestResult, setWpTestResult] = useState<any>(null);
  const [isTestingWp, setIsTestingWp] = useState(false);

  const handleTestWpConnection = async () => {
    setWpTestResult(null);
    setIsTestingWp(true);
    try {
      const { wpUrl, wpUsername, wpPassword, wpAppPassword } = config;
      const actualPassword = wpAppPassword || wpPassword;
      const res = await fetch('/api/wp/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ wpUrl, wpUsername, wpAppPassword: actualPassword })
      });
      const data = await res.json();
      setWpTestResult(data);
    } catch (e: any) {
      setWpTestResult({ error: e.message });
    } finally {
      setIsTestingWp(false);
    }
  };
  const [availableModels, setAvailableModels] = useState<{ id: string; name: string }[]>([]);
  const [isFetchingModels, setIsFetchingModels] = useState(false);

  // Brand and Strategy states (Stage 1)
  const [brandProfile, setBrandProfile] = useState<BrandProfile>(defaultBrand);
  const [campaignGoal, setCampaignGoal] = useState('Đánh chiếm thị phần từ khóa "Xây nhà trọ", "Xây căn hộ dịch vụ" và "Thủ tục PCCC xây dựng" tại khu vực TP.HCM trong năm 2026.');
  const [dnaKnowledge, setDnaKnowledge] = useState('Đơn vị thi công trọn gói nhà ở chuyên nghiệp. Báo giá: Xây thô từ 3.8 triệu/m2, Trọn gói hoàn thiện từ 6.5 triệu/m2. Cam kết tuyệt đối: Không phát sinh chi phí, Đúng tiến độ bàn giao, Bảo hành kết cấu 5 năm, thấm dột 1 năm. Quy trình làm việc minh bạch 6 bước.');
  const [strategyBrief, setStrategyBrief] = useState('');
  const [isAnalyzingStrategy, setIsAnalyzingStrategy] = useState(false);

  // Sitemap SILO 4 Cấp (Stage 2)
  const [sitemap, setSitemap] = useState<SitemapNode[]>([]);
  const [uploadedCsvText, setUploadedCsvText] = useState<string>('');
  const [isGeneratingPillars, setIsGeneratingPillars] = useState(false);
  const [selectedTopics, setSelectedTopics] = useState<Record<string, boolean>>({});
  const [activeSubTab, setActiveSubTab] = useState<'editor' | 'visual'>('editor');
  const [isOptimizingSilo, setIsOptimizingSilo] = useState(false);
  
  // Bộ nhớ gợi ý tránh trùng bài viết (Cấp 3) và Sub-Silo (Cấp 2)
  const [excludeTopics, setExcludeTopics] = useState<string[]>([]);
  const [excludeKeywords, setExcludeKeywords] = useState<string[]>([]);
  const [generatingPostsSubId, setGeneratingPostsSubId] = useState<string | null>(null);
  const [generatingSubSilosId, setGeneratingSubSilosId] = useState<string | null>(null);
  
  // States cho thêm/sửa node sitemap
  const [editingNode, setEditingNode] = useState<SitemapNode | null>(null);
  const [isEditingNodeOpen, setIsEditingNodeOpen] = useState(false);
  const [addingNodeParentId, setAddingNodeParentId] = useState<string | null>(null);
  const [addingNodeLevel, setAddingNodeLevel] = useState<0 | 1 | 2 | 3>(3);
  const [isAddingNodeOpen, setIsAddingNodeOpen] = useState(false);
  const [newNodeTitle, setNewNodeTitle] = useState('');
  const [newNodeKeyword, setNewNodeKeyword] = useState('');
  const [newNodeSlug, setNewNodeSlug] = useState('');
  const [newNodeFormula, setNewNodeFormula] = useState('5W1H');
  const [newNodeContentType, setNewNodeContentType] = useState('Blog SEO / Bài viết dài');
  const [newNodeIntent, setNewNodeIntent] = useState('Informational');
  const [newNodeAudience, setNewNodeAudience] = useState('');

  // Tasks Queue states (Stage 3)
  const [tasks, setTasks] = useState<ArticleTask[]>([]);
  const [activeTab, setActiveTab] = useState<'strategy' | 'planning' | 'lab'>('strategy');
  
  // Custom manual task input states
  const [manualTopic, setManualTopic] = useState('');
  const [manualKeyword, setManualKeyword] = useState('');
  const [manualAudience, setManualAudience] = useState('');
  const [manualCombinedType, setManualCombinedType] = useState(
    WEB_CONTENT_TYPES[0] ? `${WEB_CONTENT_TYPES[0].category}::${WEB_CONTENT_TYPES[0].formulas[0].id}` : ''
  );

  const [reviewTask, setReviewTask] = useState<ArticleTask | null>(null);
  const [isProcessingAll, setIsProcessingAll] = useState(false);
  const runningTasksRef = useRef<Set<string>>(new Set());
  const isProcessAllRef = useRef<boolean>(false);

  // Loading initial state
  useEffect(() => {
    const savedConfig = localStorage.getItem('vertex_config');
    if (savedConfig) setConfig(JSON.parse(savedConfig));
    
    const savedTasks = localStorage.getItem('article_tasks');
    if (savedTasks) setTasks(JSON.parse(savedTasks));

    const savedBrand = localStorage.getItem('brand_profile');
    if (savedBrand) setBrandProfile(JSON.parse(savedBrand));

    const savedStrategy = localStorage.getItem('seo_strategy_brief');
    if (savedStrategy) setStrategyBrief(savedStrategy);

    const savedExcludeTopics = localStorage.getItem('silo_exclude_topics');
    if (savedExcludeTopics) {
      try { setExcludeTopics(JSON.parse(savedExcludeTopics)); } catch(e) {}
    }
    const savedExcludeKeywords = localStorage.getItem('silo_exclude_keywords');
    if (savedExcludeKeywords) {
      try { setExcludeKeywords(JSON.parse(savedExcludeKeywords)); } catch(e) {}
    }

    const savedSitemap = localStorage.getItem('seo_sitemap_data');
    if (savedSitemap) {
      try {
        const parsed = JSON.parse(savedSitemap);
        setSitemap(parsed);
        
        // Reset selected topics
        const initialSelected: Record<string, boolean> = {};
        parsed.forEach((t: SitemapNode) => {
          if (t.level === 3) {
            initialSelected[t.id] = true;
          }
        });
        setSelectedTopics(initialSelected);
      } catch (e) {
        console.error("Lỗi parse saved sitemap data:", e);
        const initial = getInitialSitemap();
        setSitemap(initial);
        localStorage.setItem('seo_sitemap_data', JSON.stringify(initial));
      }
    } else {
      const initial = getInitialSitemap();
      setSitemap(initial);
      localStorage.setItem('seo_sitemap_data', JSON.stringify(initial));
      
      const initialSelected: Record<string, boolean> = {};
      initial.forEach((t: SitemapNode) => {
        if (t.level === 3) {
          initialSelected[t.id] = true;
        }
      });
      setSelectedTopics(initialSelected);
    }
  }, []);

  // Update models list when provider changes
  useEffect(() => {
    const savedModels = localStorage.getItem(`saved_models_${config.apiProvider}`);
    if (savedModels) {
      setAvailableModels(JSON.parse(savedModels));
    } else {
      if (config.apiProvider === 'aistudio') {
        setAvailableModels([
          { id: 'gemini-2.5-flash', name: '✨ Gemini 2.5 Flash (Khuyến nghị)' },
          { id: 'gemini-2.5-pro', name: 'Gemini 2.5 Pro (Thông minh nhất)' },
          { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash' }
        ]);
      } else {
        setAvailableModels([
          { id: 'gemini-2.5-pro', name: '✨ Gemini 2.5 Pro (Khuyến nghị)' },
          { id: 'gemini-2.5-flash', name: 'Gemini 2.5 Flash' },
          { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' }
        ]);
      }
    }
  }, [config.apiProvider]);

  const saveConfig = (newCfg: AppConfig) => {
    localStorage.setItem('vertex_config', JSON.stringify(newCfg));
    setConfig(newCfg);
    setShowSettings(false);
  };

  const handleUpdateBrand = (field: keyof BrandProfile, value: any) => {
    const updated = { ...brandProfile, [field]: value };
    setBrandProfile(updated);
    localStorage.setItem('brand_profile', JSON.stringify(updated));
  };

  const handleUpdateBrandNested = (parent: 'tone' | 'pronouns' | 'cta', field: string, value: any) => {
    const updated = {
      ...brandProfile,
      [parent]: {
        ...(brandProfile[parent] as any),
        [field]: value
      }
    };
    setBrandProfile(updated);
    localStorage.setItem('brand_profile', JSON.stringify(updated));
  };

  const fetchModels = async () => {
    setIsFetchingModels(true);
    try {
      const res = await fetch('/api/models', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(config)
      });
      const data = await res.json();
      if (!res.ok) {
        alert(`❌ Lỗi kết nối API:\n\n${data.error || 'Lỗi không xác định'}`);
      } else if (data.models && data.models.length > 0) {
        setAvailableModels(data.models);
        localStorage.setItem(`saved_models_${config.apiProvider}`, JSON.stringify(data.models));
        if (!data.models.find((m: any) => m.id === config.model)) {
          setConfig({ ...config, model: data.models[0].id });
        }
        alert(`✅ Đã tải ${data.models.length} model khả dụng.`);
      }
    } catch (e) {
      console.error(e);
      alert("Lỗi khi kết nối lấy danh sách model.");
    }
    setIsFetchingModels(false);
  };

  const callVertexAI = async (
    systemPrompt: string, 
    userPrompt: string, 
    retryCount = 0, 
    enableGoogleSearch = false,
    responseMimeType = 'text/plain'
  ): Promise<string> => {
    try {
      if (config.apiProvider === 'vertex' && !config.saJson) throw new Error("Chưa cấu hình Service Account JSON!");
      if (config.apiProvider === 'aistudio' && !config.apiKey) throw new Error("Chưa cấu hình API Key!");

      const res = await fetch('/api/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          apiProvider: config.apiProvider,
          apiKey: config.apiKey,
          saJson: config.saJson,
          region: config.region,
          model: config.model,
          systemPrompt,
          userPrompt,
          enableGoogleSearch,
          responseMimeType
        }),
      });

      const data = await res.json();
      if (!res.ok) {
        if (res.status === 429 && retryCount < 4) {
          const waitTime = (retryCount + 1) * 15000;
          console.warn(`Lỗi 429 (Rate Limit). Thử lại lần ${retryCount + 1} sau ${waitTime / 1000}s...`);
          await new Promise(resolve => setTimeout(resolve, waitTime));
          return callVertexAI(systemPrompt, userPrompt, retryCount + 1, enableGoogleSearch, responseMimeType);
        }
        throw new Error(data.error || 'Lỗi không xác định từ API');
      }
      return data.text;
    } catch (e: unknown) {
      throw new Error((e as Error).message || "Lỗi khi gọi API");
    }
  };

  // --- STAGE 1: ANALYZE STRATEGY ---
  const handleAnalyzeStrategy = async () => {
    if (!campaignGoal.trim()) {
      alert("Vui lòng nhập Mục tiêu chiến dịch trước!");
      return;
    }
    setIsAnalyzingStrategy(true);
    try {
      const systemInstruction = `Bạn là Giám đốc Chiến lược SEO (SEO Director). Nhiệm vụ của bạn là phân tích thông tin doanh nghiệp, mục tiêu chiến dịch và kiến thức cốt lõi để xây dựng một tài liệu Hướng Dẫn Chiến Lược SEO độc bản bằng Markdown. Hãy dùng công cụ Google Search để tìm kiếm và định vị chính xác vị thế đối thủ cạnh tranh thực tế.`;
      
      const userPrompt = `
LẬP CHIẾN LƯỢC SEO WEBSITE CHO THƯƠNG HIỆU: "${brandProfile.name}"
Website: ${brandProfile.website}
Ngành nghề: ${brandProfile.industry}
Khách hàng mục tiêu: ${brandProfile.targetAudience.join(', ')}
Từ khóa hạt giống: ${brandProfile.industryKeywords.join(', ')}

MỤC TIÊU CHIẾN DỊCH:
"${campaignGoal}"

DNA THƯƠNG HIỆU & KIẾN THỨC CỐT LÕI:
"${dnaKnowledge}"

Hãy phân tích và viết một bản Hướng Dẫn Chiến Lược SEO chi tiết bằng Markdown, bao gồm:
1. Định vị và phân tích đối thủ cạnh tranh thực tế trên Google Search.
2. Xác định các góc tiếp cận nội dung (Content Angles) phù hợp để hiện thực hóa mục tiêu chiến dịch.
3. Thiết lập tiếng nói thương hiệu (Tone of Voice) & Định hướng định vị thương hiệu.
4. Đề xuất cấu trúc phân cấp SILO ảo 4 cấp tối ưu nhất cho website ${brandProfile.website} để củng cố Topical Authority.
`;
      const resultText = await callVertexAI(systemInstruction, userPrompt, 0, true);
      setStrategyBrief(resultText);
      localStorage.setItem('seo_strategy_brief', resultText);
      alert("✅ Đã thiết lập chiến lược SEO thành công!");
    } catch (e: any) {
      console.error(e);
      alert("Lỗi khi lập chiến lược: " + e.message);
    } finally {
      setIsAnalyzingStrategy(false);
    }
  };

  // --- STAGE 2: GENERATE PILLARS & CLUSTERS (SITEMAP 4 CẤP) ---
  const handleGeneratePillars = async () => {
    if (!strategyBrief) {
      alert("Vui lòng hoàn thành Giai đoạn 1 (Lập chiến lược) trước!");
      return;
    }
    setIsGeneratingPillars(true);
    try {
      const systemInstruction = `Bạn là Chuyên gia Cấu trúc Website SEO (Information Architect). Bạn phải phân tích tài liệu chiến lược và thiết kế một cấu trúc SEO SILO ảo 4 cấp tối ưu nhất. Trả về DUY NHẤT mảng dữ liệu JSON phẳng của sitemap.`;

      const userPrompt = `
Dựa vào Tài liệu Chiến lược SEO sau:
"""
${strategyBrief}
"""

Hãy thiết kế một Sitemap cấu trúc SILO 4 cấp cho website ${brandProfile.website}.
Cấu trúc 4 cấp bao gồm:
- Cấp 0 (level 0): Trang chủ (chỉ có 1 node duy nhất, parentId là null, id là "home").
- Cấp 1 (level 1): Các Silo chính (2-3 node, parentId là "home").
- Cấp 2 (level 2): Các Sub-Silo dưới từng Silo chính (parentId trỏ về Silo chính tương ứng).
- Cấp 3 (level 3): Các bài Post chi tiết (chứa từ khóa cụ thể để viết bài, parentId trỏ về Sub-Silo tương ứng).

Yêu cầu đối với mỗi node trong mảng JSON trả về:
- id: Chuỗi id duy nhất (ví dụ: "home", "silo-xaydung", "subsilo-nhatro", "post-thietke-nhatro")
- parentId: id của node cha trực tiếp, hoặc null cho Trang chủ
- level: Số nguyên 0, 1, 2, hoặc 3
- title: Tiêu đề node/tiêu đề bài viết
- keyword: Từ khóa chính tối ưu (đối với cấp 1, 2, 3)
- slug: URL slug không dấu và ký tự đặc biệt (ví dụ: "thiet-ke-nha-tro-dep")
- volume: Ước tính lượng tìm kiếm trung bình hàng tháng tại Việt Nam (mặc định là "-" hoặc số lượng, ví dụ "90", "170")
- difficulty: Điểm độ khó từ khóa KD% ước tính (từ 0 đến 100, hoặc -1 nếu trống)
- intent: Chọn 1 trong: "Informational", "Commercial", "Transactional"
- formula: Công thức viết bài đề xuất (VD: AIDA, FAB, PAS, APP, 5W1H)
- contentType: Chọn 1 trong: "Blog SEO / Bài viết dài", "Trang sản phẩm / Dịch vụ", "Bán hàng, quảng cáo"
- audience: Tệp độc giả chính của bài viết
- status: "planned" (hoặc "published" cho trang chủ/silo lớn)

Trả về chuỗi JSON chính xác theo dạng mảng phẳng:
[
  {
    "id": "...",
    "parentId": "...",
    "level": 3,
    "title": "...",
    "keyword": "...",
    "slug": "...",
    "volume": "...",
    "difficulty": 45,
    "intent": "...",
    "formula": "...",
    "contentType": "...",
    "audience": "...",
    "status": "planned"
  }
]

TUYỆT ĐỐI không xuất văn bản thừa ngoài JSON.`;

      const resultText = await callVertexAI(systemInstruction, userPrompt, 0, true, 'text/plain');
      
      let cleanJson = resultText.trim();
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/^```json/i, '').replace(/```$/g, '').trim();
      }

      const parsedData = JSON.parse(cleanJson);
      if (Array.isArray(parsedData)) {
        setSitemap(parsedData);
        localStorage.setItem('seo_sitemap_data', JSON.stringify(parsedData));
        
        // Reset selected topics
        const initialSelected: Record<string, boolean> = {};
        parsedData.forEach((t: SitemapNode) => {
          if (t.level === 3) {
            initialSelected[t.id] = true;
          }
        });
        setSelectedTopics(initialSelected);
        alert("✅ AI đã đề xuất thành công Sitemap SILO 4 cấp!");
      }
    } catch (e: any) {
      console.error(e);
      alert("Lỗi khi lập kế hoạch SILO: " + e.message);
    } finally {
      setIsGeneratingPillars(false);
    }
  };

  const handleAIOptimizeSilo = async () => {
    if (!sitemap || sitemap.length === 0) {
      alert("Sitemap trống!");
      return;
    }
    setIsOptimizingSilo(true);
    try {
      const systemInstruction = `Bạn là Chuyên gia Cấu trúc Website SEO (Information Architect). Bạn phải phân tích Sitemap 4 cấp hiện tại và dữ liệu từ khóa Google Keyword Planner thực tế (gồm từ khóa, volume, difficulty) để đề xuất một cấu trúc SILO 4 cấp mới tối ưu nhất.`;
      
      const userPrompt = `
SITEMAP 4 CẤP HIỆN TẠI (Dạng JSON):
"""
${JSON.stringify(sitemap, null, 2)}
"""

DỮ LIỆU TỪ KHÓA THỰC TẾ TỪ GOOGLE KEYWORD PLANNER (Dạng CSV):
"""
${uploadedCsvText || '(Chưa nhập dữ liệu CSV, vui lòng tối ưu hóa cấu trúc dựa trên sitemap hiện tại)'}
"""

Yêu cầu tối ưu hóa cấu trúc SILO 4 cấp (Trang chủ Cấp 0 -> Silo chính Cấp 1 -> Sub-Silo Cấp 2 -> Post Cấp 3):
1. Phân tích các từ khóa thực tế từ Google CSV để tìm kiếm các từ khóa có Search Volume cao, độ khó trung bình/thấp mà sitemap hiện tại chưa bao phủ hoặc phủ chưa tốt.
2. Điều chỉnh các từ khóa hạt giống/chủ đề trong sitemap hiện tại cho trùng khớp với từ khóa tìm kiếm thực tế có lượng volume lớn nhất.
3. Loại bỏ hoặc gộp các bài viết/node trùng lặp Intent tìm kiếm (Ví dụ: "chi phí xây nhà trọ 1 trệt 2 lầu" và "giá xây phòng trọ 1 trệt 2 lầu" nên gộp làm một).
4. Đảm bảo cấu trúc phân cấp 4 cấp hoàn hảo:
   - Cấp 0: 1 node duy nhất (parentId: null, id: "home")
   - Cấp 1: Silo chính (parentId: "home")
   - Cấp 2: Sub-Silo (parentId: trỏ về Silo chính)
   - Cấp 3: Post chi tiết (parentId: trỏ về Sub-Silo)
5. Trả về kết quả dưới dạng mảng JSON phẳng chứa tất cả các node. Định dạng mỗi node bắt buộc phải có đầy đủ các trường:
   - id: chuỗi id duy nhất (ví dụ: "home", "silo-xaydung", "subsilo-nhatro", "post-nhatro-chiphi")
   - parentId: id của node cha trực tiếp, hoặc null cho Trang chủ
   - level: 0, 1, 2, hoặc 3
   - title: tiêu đề node/bài viết mới hoặc được cập nhật
   - keyword: từ khóa chính tối ưu
   - slug: url slug không dấu (ví dụ: "chi-phi-xay-nha-tro")
   - url: giữ nguyên url cũ của node tương ứng nếu nó đã có url thật (bắt đầu bằng http)
   - volume: lượng tìm kiếm (ví dụ: "1000", "90", "170", hoặc "-" nếu không có)
   - difficulty: điểm độ khó cạnh tranh (ví dụ: 15, 40, hoặc -1 nếu không có)
   - intent: chọn 1 trong: "Informational", "Commercial", "Transactional"
   - formula: công thức viết bài (chỉ áp dụng cho cấp 3: AIDA, FAB, PAS, APP, 5W1H)
   - contentType: loại nội dung (chỉ áp dụng cho cấp 3)
   - audience: tệp độc giả mục tiêu (chỉ áp dụng cho cấp 3)
   - status: "planned" (hoặc "published" nếu node đó đã có url thật hoặc đã đăng)

TUYỆT ĐỐI không xuất văn bản giải thích nào ngoài mảng JSON.
`;

      const resultText = await callVertexAI(systemInstruction, userPrompt, 0, false, 'text/plain');
      
      let cleanJson = resultText.trim();
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/^```json/i, '').replace(/```$/g, '').trim();
      }

      const parsedSitemap = JSON.parse(cleanJson);
      if (Array.isArray(parsedSitemap)) {
        setSitemap(parsedSitemap);
        localStorage.setItem('seo_sitemap_data', JSON.stringify(parsedSitemap));
        
        const initialSelected: Record<string, boolean> = {};
        parsedSitemap.forEach((t: SitemapNode) => {
          if (t.level === 3) {
            initialSelected[t.id] = true;
          }
        });
        setSelectedTopics(initialSelected);
        alert("✅ AI đã tối ưu hóa cấu trúc SILO 4 cấp dựa trên số liệu Google thực tế!");
      } else {
        throw new Error("Dữ liệu trả về không đúng định dạng mảng node sitemap.");
      }
    } catch (e: any) {
      console.error(e);
      alert("Lỗi khi tối ưu SILO bằng AI: " + e.message);
    } finally {
      setIsOptimizingSilo(false);
    }
  };

  const handleAIGeneratePosts = async (subId: string) => {
    if (!strategyBrief) {
      alert("Vui lòng hoàn thành Giai đoạn 1 (Lập chiến lược) trước!");
      return;
    }
    const subNode = sitemap.find(n => n.id === subId);
    if (!subNode) return;
    
    const parentNode = sitemap.find(n => n.id === subNode.parentId);

    setGeneratingPostsSubId(subId);
    try {
      const systemInstruction = `Bạn là Chuyên gia Cấu trúc Website SEO (Information Architect). Bạn có nhiệm vụ tạo ra 3 đến 5 bài viết chi tiết (Cấp 3) tối ưu chuẩn SEO cho một Sub-Silo được chọn, dựa trên chiến lược thương hiệu. Bạn phải TUYỆT ĐỐI tránh trùng lặp với danh sách từ khóa và tiêu đề đã có trong bộ nhớ.`;

      // Thu thập danh sách loại trừ
      const currentKeywords = sitemap.map(n => n.keyword?.trim().toLowerCase()).filter(Boolean);
      const currentTopics = sitemap.map(n => n.title?.trim().toLowerCase()).filter(Boolean);
      
      const allExcludeKeywords = Array.from(new Set([...currentKeywords, ...excludeKeywords.map(k => k.trim().toLowerCase())]));
      const allExcludeTopics = Array.from(new Set([...currentTopics, ...excludeTopics.map(t => t.trim().toLowerCase())]));

      const excludeKeywordsSection = allExcludeKeywords.length > 0 
        ? `DANH SÁCH TỪ KHÓA ĐÃ CÓ (CẤM TRÙNG LẶP HOẶC TƯƠNG TỰ):
${allExcludeKeywords.map(kw => `- ${kw}`).join('\n')}`
        : 'Chưa có từ khóa nào trong danh sách loại trừ.';

      const excludeTopicsSection = allExcludeTopics.length > 0
        ? `DANH SÁCH TIÊU ĐỀ BÀI VIẾT ĐÃ CÓ (CẤM TRÙNG LẶP HOẶC TƯƠNG TỰ):
${allExcludeTopics.map(t => `- ${t}`).join('\n')}`
        : 'Chưa có tiêu đề bài viết nào trong danh sách loại trừ.';

      const userPrompt = `
Dựa vào Tài liệu Chiến lược SEO sau:
"""
${strategyBrief}
"""

Hãy tạo 3 đến 5 bài viết chi tiết (Cấp 3) cho Sub-Silo sau:
- Tên Sub-Silo: "${subNode.title}"
- Từ khóa chính của Sub-Silo: "${subNode.keyword}"
- Thuộc Silo chính: "${parentNode ? parentNode.title : 'N/A'}" (Từ khóa Silo: "${parentNode ? parentNode.keyword : ''}")

THÔNG TIN BỘ NHỚ LOẠI TRỪ (BẮT BUỘC TUÂN THỦ ĐỂ TRÁNH TRÙNG LẶP):
${excludeKeywordsSection}

${excludeTopicsSection}

Yêu cầu đối với các bài viết Cấp 3 được gợi ý:
- Phải liên quan mật thiết và trực tiếp bổ trợ cho Sub-Silo "${subNode.title}" để tạo cấu trúc SILO khép kín.
- Tiêu đề hấp dẫn, giải quyết đúng Intent của khách hàng mục tiêu.
- Từ khóa chính phải có liên quan, thực tế và KHÔNG được trùng lặp hoặc quá tương tự với các từ khóa đã có ở trên.
- Trả về danh sách dưới dạng mảng JSON phẳng. Mỗi node phải có đầy đủ các thuộc tính sau:
  - title: Tiêu đề bài viết gợi ý
  - keyword: Từ khóa chính tối ưu
  - slug: URL slug không dấu và ký tự đặc biệt (ví dụ: "thiet-ke-nha-tro-dep")
  - volume: Lượng tìm kiếm ước tính hàng tháng (ví dụ: "90", "170", "260" hoặc "-")
  - difficulty: Điểm độ khó từ khóa KD% ước tính (từ 0 đến 100)
  - intent: Chọn 1 trong: "Informational", "Commercial", "Transactional"
  - formula: Công thức viết bài đề xuất (VD: AIDA, FAB, PAS, APP, 5W1H)
  - contentType: Chọn 1 trong: "Blog SEO / Bài viết dài", "Trang sản phẩm / Dịch vụ", "Bán hàng, quảng cáo"
  - audience: Tệp độc giả chính của bài viết

Định dạng trả về duy nhất là mảng JSON phẳng:
[
  {
    "title": "...",
    "keyword": "...",
    "slug": "...",
    "volume": "...",
    "difficulty": 25,
    "intent": "...",
    "formula": "...",
    "contentType": "...",
    "audience": "..."
  }
]

TUYỆT ĐỐI không viết bất kỳ chữ nào ngoài mã JSON.`;

      const resultText = await callVertexAI(systemInstruction, userPrompt, 0, false, 'text/plain');
      
      let cleanJson = resultText.trim();
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/^```json/i, '').replace(/```$/g, '').trim();
      }

      const parsedPosts = JSON.parse(cleanJson);
      if (Array.isArray(parsedPosts) && parsedPosts.length > 0) {
        // Tạo các node sitemap hoàn chỉnh
        const newNodes: SitemapNode[] = parsedPosts.map((post: any) => {
          const newId = 'node-' + Date.now().toString() + Math.random().toString(36).substr(2, 5);
          return {
            id: newId,
            parentId: subId,
            level: 3,
            title: post.title,
            keyword: (post.keyword || '').trim(),
            slug: post.slug || post.title
              .toLowerCase()
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .replace(/[^a-z0-9 -]/g, "")
              .replace(/\s+/g, "-")
              .replace(/-+/g, "-")
              .trim(),
            url: '',
            volume: post.volume || '-',
            difficulty: post.difficulty !== undefined ? post.difficulty : -1,
            intent: post.intent || 'Informational',
            formula: post.formula || '5W1H',
            contentType: post.contentType || 'Blog SEO / Bài viết dài',
            audience: post.audience || 'Độc giả mục tiêu',
            status: 'planned'
          };
        });

        // Cập nhật sitemap
        setSitemap(prev => {
          const updated = [...prev, ...newNodes];
          localStorage.setItem('seo_sitemap_data', JSON.stringify(updated));
          return updated;
        });

        // Tick chọn tự động các bài mới được tạo để đưa vào phòng lab
        setSelectedTopics(prev => {
          const updated = { ...prev };
          newNodes.forEach(node => {
            updated[node.id] = true;
          });
          return updated;
        });

        // Lưu vào bộ nhớ loại trừ
        const newlyAddedKeywords = newNodes.map(n => n.keyword).filter(Boolean);
        const newlyAddedTopics = newNodes.map(n => n.title).filter(Boolean);

        const updatedExcludeKeywords = [...excludeKeywords, ...newlyAddedKeywords];
        const updatedExcludeTopics = [...excludeTopics, ...newlyAddedTopics];

        setExcludeKeywords(updatedExcludeKeywords);
        setExcludeTopics(updatedExcludeTopics);

        localStorage.setItem('silo_exclude_keywords', JSON.stringify(updatedExcludeKeywords));
        localStorage.setItem('silo_exclude_topics', JSON.stringify(updatedExcludeTopics));

        alert(`✅ Thành công! AI đã tạo ${newNodes.length} bài viết mới cho Sub-Silo và lưu chúng vào bộ nhớ tránh trùng.`);
      } else {
        throw new Error("Dữ liệu JSON trả về trống hoặc không phải mảng.");
      }
    } catch (e: any) {
      console.error(e);
      alert("Lỗi khi dùng AI tạo bài viết: " + e.message);
    } finally {
      setGeneratingPostsSubId(null);
    }
  };

  const handleAIGenerateSubSilos = async (siloId: string) => {
    if (!strategyBrief) {
      alert("Vui lòng hoàn thành Giai đoạn 1 (Lập chiến lược) trước!");
      return;
    }
    const siloNode = sitemap.find(n => n.id === siloId);
    if (!siloNode) return;

    setGeneratingSubSilosId(siloId);
    try {
      const systemInstruction = `Bạn là Chuyên gia Cấu trúc Website SEO (Information Architect). Bạn có nhiệm vụ tạo ra 2 đến 4 Sub-Silo (Cấp 2) tối ưu chuẩn SEO cho một Silo chính được chọn, dựa trên chiến lược thương hiệu. Bạn phải TUYỆT ĐỐI tránh trùng lặp với danh sách từ khóa và tiêu đề đã có trong bộ nhớ.`;

      // Thu thập danh sách loại trừ
      const currentKeywords = sitemap.map(n => n.keyword?.trim().toLowerCase()).filter(Boolean);
      const currentTopics = sitemap.map(n => n.title?.trim().toLowerCase()).filter(Boolean);
      
      const allExcludeKeywords = Array.from(new Set([...currentKeywords, ...excludeKeywords.map(k => k.trim().toLowerCase())]));
      const allExcludeTopics = Array.from(new Set([...currentTopics, ...excludeTopics.map(t => t.trim().toLowerCase())]));

      const excludeKeywordsSection = allExcludeKeywords.length > 0 
        ? `DANH SÁCH TỪ KHÓA ĐÃ CÓ (CẤM TRÙNG LẶP HOẶC TƯƠNG TỰ):
${allExcludeKeywords.map(kw => `- ${kw}`).join('\n')}`
        : 'Chưa có từ khóa nào trong danh sách loại trừ.';

      const excludeTopicsSection = allExcludeTopics.length > 0
        ? `DANH SÁCH TIÊU ĐỀ/CHỦ ĐỀ ĐÃ CÓ (CẤM TRÙNG LẶP HOẶC TƯƠNG TỰ):
${allExcludeTopics.map(t => `- ${t}`).join('\n')}`
        : 'Chưa có tiêu đề/chủ đề nào trong danh sách loại trừ.';

      const userPrompt = `
Dựa vào Tài liệu Chiến lược SEO sau:
"""
${strategyBrief}
"""

Hãy tạo 2 đến 4 Sub-Silo (Cấp 2) cho Silo chính sau:
- Tên Silo chính: "${siloNode.title}"
- Từ khóa chính của Silo chính: "${siloNode.keyword}"
- Slug Silo chính: "${siloNode.slug}"

THÔNG TIN BỘ NHỚ LOẠI TRỪ (BẮT BUỘC TUÂN THỦ ĐỂ TRÁNH TRÙNG LẶP):
${excludeKeywordsSection}

${excludeTopicsSection}

Yêu cầu đối với các Sub-Silo Cấp 2 được gợi ý:
- Phải liên quan mật thiết và trực tiếp bổ trợ cho Silo chính "${siloNode.title}" để tạo cấu trúc SILO vững chắc.
- Tiêu đề ngắn gọn, rõ ràng, đại diện cho một nhóm chủ đề con (Topic Cluster).
- Từ khóa chính phải có liên quan, thực tế và KHÔNG được trùng lặp hoặc quá tương tự với các từ khóa đã có ở trên.
- Trả về danh sách dưới dạng mảng JSON phẳng. Mỗi node phải có đầy đủ các thuộc tính sau:
  - title: Tiêu đề Sub-Silo gợi ý
  - keyword: Từ khóa chính tối ưu cho Sub-Silo
  - slug: URL slug không dấu và ký tự đặc biệt (ví dụ: "thiet-ke-nha-tro")

Định dạng trả về duy nhất là mảng JSON phẳng:
[
  {
    "title": "...",
    "keyword": "...",
    "slug": "..."
  }
]

TUYỆT ĐỐI không viết bất kỳ chữ nào ngoài mã JSON.`;

      const resultText = await callVertexAI(systemInstruction, userPrompt, 0, false, 'text/plain');
      
      let cleanJson = resultText.trim();
      if (cleanJson.startsWith('```')) {
        cleanJson = cleanJson.replace(/^```json/i, '').replace(/```$/g, '').trim();
      }

      const parsedSubSilos = JSON.parse(cleanJson);
      if (Array.isArray(parsedSubSilos) && parsedSubSilos.length > 0) {
        // Tạo các node sitemap hoàn chỉnh
        const newNodes: SitemapNode[] = parsedSubSilos.map((sub: any) => {
          const newId = 'node-' + Date.now().toString() + Math.random().toString(36).substr(2, 5);
          return {
            id: newId,
            parentId: siloId,
            level: 2,
            title: sub.title,
            keyword: (sub.keyword || '').trim(),
            slug: sub.slug || sub.title
              .toLowerCase()
              .normalize("NFD")
              .replace(/[\u0300-\u036f]/g, "")
              .replace(/[^a-z0-9 -]/g, "")
              .replace(/\s+/g, "-")
              .replace(/-+/g, "-")
              .trim(),
            url: '',
            status: 'planned'
          };
        });

        // Cập nhật sitemap
        setSitemap(prev => {
          const updated = [...prev, ...newNodes];
          localStorage.setItem('seo_sitemap_data', JSON.stringify(updated));
          return updated;
        });

        // Lưu vào bộ nhớ loại trừ
        const newlyAddedKeywords = newNodes.map(n => n.keyword).filter(Boolean);
        const newlyAddedTopics = newNodes.map(n => n.title).filter(Boolean);

        const updatedExcludeKeywords = [...excludeKeywords, ...newlyAddedKeywords];
        const updatedExcludeTopics = [...excludeTopics, ...newlyAddedTopics];

        setExcludeKeywords(updatedExcludeKeywords);
        setExcludeTopics(updatedExcludeTopics);

        localStorage.setItem('silo_exclude_keywords', JSON.stringify(updatedExcludeKeywords));
        localStorage.setItem('silo_exclude_topics', JSON.stringify(updatedExcludeTopics));

        alert(`✅ Thành công! AI đã tạo ${newNodes.length} Sub-Silo mới và lưu chúng vào bộ nhớ tránh trùng.`);
      } else {
        throw new Error("Dữ liệu JSON trả về trống hoặc không phải mảng.");
      }
    } catch (e: any) {
      console.error(e);
      alert("Lỗi khi dùng AI tạo Sub-Silo: " + e.message);
    } finally {
      setGeneratingSubSilosId(null);
    }
  };

  const exportKeywordsToTxt = () => {
    if (sitemap.length === 0) {
      alert("Không có từ khóa nào để xuất!");
      return;
    }
    const keywords: string[] = [];
    sitemap.forEach(node => {
      if (node.level === 3 && node.keyword) {
        keywords.push(node.keyword.trim());
      }
    });

    const fileContent = keywords.join('\n');
    const blob = new Blob([fileContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `danh_sach_tu_khoa_${brandProfile.name.replace(/\s+/g, '_')}.txt`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleImportGoogleCSV = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const arrayBuffer = event.target?.result as ArrayBuffer;
        if (!arrayBuffer) {
          throw new Error("Không đọc được dữ liệu file.");
        }
        
        const uint8Array = new Uint8Array(arrayBuffer);
        
        let encoding = 'utf-8';
        if (uint8Array.length >= 2) {
          if (uint8Array[0] === 0xFF && uint8Array[1] === 0xFE) {
            encoding = 'utf-16le';
          } else if (uint8Array[0] === 0xFE && uint8Array[1] === 0xFF) {
            encoding = 'utf-16be';
          }
        }
        if (uint8Array.length >= 3 && uint8Array[0] === 0xEF && uint8Array[1] === 0xBB && uint8Array[2] === 0xBF) {
          encoding = 'utf-8';
        }

        const decoder = new TextDecoder(encoding);
        const text = decoder.decode(uint8Array);
        setUploadedCsvText(text); // Lưu trữ text CSV để AI phân tích
        processCSVText(text);
      } catch (err: any) {
        alert("Lỗi khi đọc file CSV: " + err.message);
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const processCSVText = (text: string) => {
    try {
      const lines = text.split(/\r?\n/);
      if (lines.length < 3) {
        throw new Error("File CSV không đúng định dạng của Google Keyword Planner (quá ngắn).");
      }

      let headerIndex = -1;
      let delimiter = '\t';
      
      for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const lowerLine = line.toLowerCase();
        const hasKeywordCol = lowerLine.includes('keyword') || lowerLine.includes('từ khóa') || lowerLine.includes('từ khoá');
        const hasVolumeCol = lowerLine.includes('avg. monthly searches') || lowerLine.includes('số lần tìm kiếm') || lowerLine.includes('monthly searches');
        
        if (hasKeywordCol && hasVolumeCol) {
          headerIndex = i;
          delimiter = line.includes('\t') ? '\t' : ',';
          break;
        }
      }

      if (headerIndex === -1) {
        throw new Error("Không tìm thấy dòng tiêu đề (Header) chứa cột 'Keyword' hoặc cột 'Avg. monthly searches' trong file CSV.");
      }

      const headers = lines[headerIndex].split(delimiter).map(h => h.trim().replace(/^"|"$/g, ''));
      
      const keyColIdx = headers.findIndex(h => h.toLowerCase() === 'keyword' || h.toLowerCase() === 'từ khóa');
      const volColIdx = headers.findIndex(h => h.toLowerCase().includes('avg. monthly searches') || h.toLowerCase().includes('số lần tìm kiếm tr.bình hàng tháng') || h.toLowerCase().includes('số lần tìm kiếm'));
      const compColIdx = headers.findIndex(h => h.toLowerCase() === 'competition (indexed value)' || h.toLowerCase() === 'cạnh tranh (giá trị được lập chỉ mục)' || h.toLowerCase().includes('indexed value'));

      if (keyColIdx === -1 || volColIdx === -1) {
        throw new Error("Không tìm thấy cột 'Keyword' hoặc cột 'Avg. monthly searches' trong file.");
      }

      const googleStats: Record<string, { volume: string; difficulty: number }> = {};

      const normalizeKWD = (str: string) => {
        if (!str) return '';
        return str
          .toLowerCase()
          .replace(/đ/g, 'd')
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .replace(/[^a-z0-9]/g, ' ')
          .replace(/\s+/g, ' ')
          .trim();
      };

      for (let i = headerIndex + 1; i < lines.length; i++) {
        const line = lines[i].trim();
        if (!line) continue;

        const cells = line.split(delimiter).map(c => c.trim().replace(/^"|"$/g, ''));
        if (cells.length <= keyColIdx) continue;

        const rawKeyword = cells[keyColIdx];
        const rawVolume = volColIdx !== -1 && cells.length > volColIdx ? cells[volColIdx] : '';
        const rawComp = compColIdx !== -1 && cells.length > compColIdx ? cells[compColIdx] : '';

        if (!rawKeyword) continue;

        const normalized = normalizeKWD(rawKeyword);
        let cleanVolume = rawVolume;
        if (!cleanVolume || cleanVolume === '-' || cleanVolume === '—') {
          cleanVolume = '-';
        } else {
          const numVol = parseFloat(cleanVolume);
          if (!isNaN(numVol)) {
            cleanVolume = Math.round(numVol).toString();
          }
        }

        let difficultyVal = -1;
        if (rawComp) {
          const parsedComp = parseInt(rawComp, 10);
          if (!isNaN(parsedComp)) {
            difficultyVal = parsedComp;
          }
        }

        googleStats[normalized] = {
          volume: cleanVolume,
          difficulty: difficultyVal
        };
      }

      let matchCount = 0;
      const updatedSitemap = sitemap.map(node => {
        if (node.level === 3) {
          const normKwd = normalizeKWD(node.keyword || node.title);
          const stats = googleStats[normKwd];
          if (stats) {
            matchCount++;
            return {
              ...node,
              volume: stats.volume,
              difficulty: stats.difficulty
            };
          }
        }
        return node;
      });

      if (matchCount === 0) {
        alert("⚠️ Không khớp được từ khóa nào từ file CSV của Google. Hãy kiểm tra xem từ khóa có khớp nội dung không.");
      } else {
        setSitemap(updatedSitemap);
        localStorage.setItem('seo_sitemap_data', JSON.stringify(updatedSitemap));
        alert(`✅ Thành công! Đã cập nhật số liệu tìm kiếm thực tế cho ${matchCount} từ khóa từ Google Keyword Planner.`);
      }

    } catch (err: any) {
      alert("Lỗi phân tích file CSV: " + err.message);
    }
  };

  const handleToggleTopic = (id: string) => {
    setSelectedTopics(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  const handleImportToLab = () => {
    const importTasks: ArticleTask[] = [];
    sitemap.forEach(node => {
      if (node.level === 3 && selectedTopics[node.id]) {
        importTasks.push({
          id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
          topic: node.title,
          keyword: node.keyword,
          contentType: node.contentType || 'Blog SEO / Bài viết dài',
          formula: node.formula || '5W1H',
          audience: node.audience || 'Độc giả mục tiêu',
          knowledgeBase: dnaKnowledge,
          status: 'idle',
          currentStep: 0
        });
      }
    });

    if (importTasks.length === 0) {
      alert("Không có bài viết nào được chọn để đưa vào Phòng Lab!");
      return;
    }

    const updated = [...tasks, ...importTasks];
    setTasks(updated);
    localStorage.setItem('article_tasks', JSON.stringify(updated));
    alert(`✅ Đã đưa thành công ${importTasks.length} bài viết vào Phòng Lab!`);
    setActiveTab('lab');
  };

  // Các hàm quản lý node sitemap
  const handleEditNode = (id: string) => {
    const node = sitemap.find(n => n.id === id);
    if (node) {
      setEditingNode({ ...node });
      setIsEditingNodeOpen(true);
    }
  };

  const handleSaveNode = () => {
    if (!editingNode) return;
    setSitemap(prev => {
      const updated = prev.map(n => n.id === editingNode.id ? editingNode : n);
      localStorage.setItem('seo_sitemap_data', JSON.stringify(updated));
      return updated;
    });
    setIsEditingNodeOpen(false);
    setEditingNode(null);
  };

  const handleAddChildNode = (parentId: string, childLevel: 0 | 1 | 2 | 3) => {
    setAddingNodeParentId(parentId);
    setAddingNodeLevel(childLevel);
    setNewNodeTitle('');
    setNewNodeKeyword('');
    setNewNodeSlug('');
    setNewNodeFormula('5W1H');
    setNewNodeContentType('Blog SEO / Bài viết dài');
    setNewNodeIntent('Informational');
    setNewNodeAudience('');
    setIsAddingNodeOpen(true);
  };

  const handleSaveNewChildNode = () => {
    if (!newNodeTitle.trim()) {
      alert("Vui lòng điền Tiêu đề!");
      return;
    }
    const newId = 'node-' + Date.now().toString() + Math.random().toString(36).substr(2, 5);
    const slug = newNodeSlug.trim() || newNodeTitle
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9 -]/g, "")
      .replace(/\s+/g, "-")
      .replace(/-+/g, "-")
      .trim();

    const newNode: SitemapNode = {
      id: newId,
      parentId: addingNodeParentId,
      level: addingNodeLevel,
      title: newNodeTitle,
      keyword: newNodeKeyword.trim(),
      slug: slug,
      url: '',
      status: 'planned',
      formula: addingNodeLevel === 3 ? newNodeFormula : undefined,
      contentType: addingNodeLevel === 3 ? newNodeContentType : undefined,
      intent: addingNodeLevel === 3 ? newNodeIntent : undefined,
      audience: addingNodeLevel === 3 ? newNodeAudience : undefined,
      volume: addingNodeLevel === 3 ? '-' : undefined,
      difficulty: addingNodeLevel === 3 ? -1 : undefined
    };

    setSitemap(prev => {
      const updated = [...prev, newNode];
      localStorage.setItem('seo_sitemap_data', JSON.stringify(updated));
      return updated;
    });

    if (addingNodeLevel === 3) {
      setSelectedTopics(prev => ({ ...prev, [newId]: true }));
    }

    setIsAddingNodeOpen(false);
  };

  const handleDeleteNode = (id: string) => {
    if (id === 'home') {
      alert("Không thể xóa node Trang chủ gốc!");
      return;
    }
    if (!confirm("Bạn có chắc chắn muốn xóa node này và TẤT CẢ các node con thuộc nhánh của nó không?")) {
      return;
    }

    const getDescendantIds = (nodeId: string): string[] => {
      const children = sitemap.filter(n => n.parentId === nodeId);
      let ids = children.map(c => c.id);
      children.forEach(c => {
        ids = [...ids, ...getDescendantIds(c.id)];
      });
      return ids;
    };

    const toDeleteIds = [id, ...getDescendantIds(id)];
    
    setSitemap(prev => {
      const updated = prev.filter(n => !toDeleteIds.includes(n.id));
      localStorage.setItem('seo_sitemap_data', JSON.stringify(updated));
      return updated;
    });

    setSelectedTopics(prev => {
      const updated = { ...prev };
      toDeleteIds.forEach(delId => {
        delete updated[delId];
      });
      return updated;
    });
  };

  const handleUpdateSitemapNodeUrl = (keyword: string, liveUrl: string) => {
    setSitemap(prev => {
      const updated = prev.map(node => {
        if (node.keyword === keyword || node.title === keyword) {
          return {
            ...node,
            url: liveUrl,
            status: 'published' as const
          };
        }
        return node;
      });
      localStorage.setItem('seo_sitemap_data', JSON.stringify(updated));
      return updated;
    });
  };

  // --- STAGE 3: WRITE & DRAFT POSTS ---
  const handleAddManualTask = () => {
    if (!manualTopic.trim()) {
      alert("Vui lòng nhập Chủ đề bài viết!");
      return;
    }
    const [cType, formulaId] = manualCombinedType.split('::');
    const newTask: ArticleTask = {
      id: Date.now().toString(),
      topic: manualTopic,
      keyword: manualKeyword.trim() || undefined,
      contentType: cType,
      formula: formulaId,
      audience: manualAudience || 'Khách hàng có nhu cầu xây dựng',
      knowledgeBase: dnaKnowledge,
      status: 'idle',
      currentStep: 0
    };
    const updated = [...tasks, newTask];
    setTasks(updated);
    localStorage.setItem('article_tasks', JSON.stringify(updated));
    setManualTopic('');
    setManualKeyword('');
    setManualAudience('');
  };

  const handleRemoveTask = (id: string) => {
    const updated = tasks.filter(t => t.id !== id);
    setTasks(updated);
    localStorage.setItem('article_tasks', JSON.stringify(updated));
  };

  const updateTaskState = (id: string, updates: Partial<ArticleTask>) => {
    setTasks(prev => {
      const updated = prev.map(t => t.id === id ? { ...t, ...updates } : t);
      localStorage.setItem('article_tasks', JSON.stringify(updated));
      return updated;
    });
  };

  const runTask = async (id: string) => {
    if (runningTasksRef.current.has(id)) return;
    runningTasksRef.current.add(id);

    const currentTasks = JSON.parse(localStorage.getItem('article_tasks') || '[]') as ArticleTask[];
    const task = currentTasks.find(t => t.id === id);
    if (!task || task.status === 'running') {
      runningTasksRef.current.delete(id);
      return;
    }

    updateTaskState(id, { status: 'running', errorMsg: '' });

    try {
      // Tự động tìm kiếm node tương ứng trong sitemap để lấy luật liên kết nội bộ (SILO 4 cấp)
      const matchedNode = sitemap.find(n => n.keyword === task.keyword || n.title === task.topic);
      let internalLinkingRule = '';

      if (matchedNode) {
        const homeNode = sitemap.find(n => n.level === 0);
        const homeUrl = homeNode?.url || 'https://xaynhatocdo.com';
        const homeTitle = homeNode?.title || 'Xây Nhà Tốc Độ';

        const buildUrl = (node: SitemapNode) => node.url || `/${node.slug}`;

        // Helper: lấy toàn bộ tổ tiên (parent chain)
        const getAncestors = (nodeId: string): SitemapNode[] => {
          const ancestors: SitemapNode[] = [];
          let current = sitemap.find(n => n.id === nodeId);
          while (current && current.parentId) {
            const p = sitemap.find(n => n.id === current!.parentId);
            if (p) { ancestors.unshift(p); current = p; }
            else break;
          }
          return ancestors;
        };

        const level = matchedNode.level;
        const parentNode = sitemap.find(n => n.id === matchedNode.parentId);
        const ancestors = getAncestors(matchedNode.id);

        // Lấy node Level 1 (Silo chính) của chuỗi tổ tiên
        const siloNode = ancestors.find(n => n.level === 1);
        // Lấy node Level 2 (Sub-Silo) của chuỗi tổ tiên  
        const subSiloNode = ancestors.find(n => n.level === 2);

        const lines: string[] = [];
        lines.push(`[QUY TẮC CHÈN LIÊN KẾT NỘI BỘ - VIRTUAL SILO ${level} CẤP - BẮT BUỘC]`);
        lines.push(`Bài viết này thuộc: ${ancestors.map(a => a.title).join(' → ')} → ${matchedNode.title}`);
        lines.push(`Bạn PHẢI đan cài các liên kết nội bộ sau vào bài bằng thẻ <a href="...">anchor</a> một cách tự nhiên (tổng 3-5 liên kết):`);
        lines.push(``);

        let linkIndex = 1;

        // Luật 1: LUÔN link về Trang chủ (cấp 0) - áp dụng mọi cấp
        lines.push(`${linkIndex++}. [BẮT BUỘC] Link về Trang chủ: <a href="${homeUrl}">${homeTitle}</a>`);
        lines.push(`   → Anchor text gợi ý: "${homeTitle}", "trang chủ ${homeTitle}", "dịch vụ xây nhà tốc độ"`);

        // Luật 2: Link về Silo chính (Cấp 1) - áp dụng cho cấp 2, 3, 4
        if (level >= 2 && siloNode) {
          lines.push(`${linkIndex++}. [BẮT BUỘC] Link về Silo chính "${siloNode.title}" (Cấp 1): <a href="${buildUrl(siloNode)}">[anchor]</a>`);
          lines.push(`   → Anchor text PHẢI chứa từ khóa Silo: "${siloNode.keyword}". Ví dụ: "tìm hiểu thêm về ${siloNode.keyword}"`);
        }

        // Luật 3: Link về Sub-Silo cha (Cấp 2) - áp dụng cho cấp 3, 4
        if (level >= 3 && subSiloNode) {
          lines.push(`${linkIndex++}. [BẮT BUỘC] Link về Sub-Silo cha "${subSiloNode.title}" (Cấp 2): <a href="${buildUrl(subSiloNode)}">[anchor]</a>`);
          lines.push(`   → Anchor text PHẢI chứa từ khóa Sub-Silo: "${subSiloNode.keyword}". Ví dụ: "xem chi tiết tại ${subSiloNode.keyword}"`);
        }

        // Luật 4: Link chéo sang các node anh em cùng cấp (sibling posts cùng Sub-Silo)
        if (parentNode) {
          const siblings = sitemap.filter(n =>
            n.parentId === matchedNode.parentId &&
            n.id !== matchedNode.id &&
            n.level === level
          ).slice(0, 3); // Giới hạn 3 bài anh em để không spam link

          if (siblings.length > 0) {
            lines.push(`${linkIndex++}. [KHUYẾN KHÍCH] Link sang bài cùng cấp trong nhánh "${parentNode.title}":`);
            siblings.forEach(s => {
              const sUrl = buildUrl(s);
              // Anchor text KHÔNG dùng exact match từ khóa chính của bài hiện tại để tránh cannibalization
              const anchorHint = s.title.split(' ').slice(0, 5).join(' ');
              lines.push(`   - <a href="${sUrl}">${anchorHint}...</a> (từ khóa target của bài đó: "${s.keyword}")`);
            });
          }
        }

        // Luật 5: Link xuống Post con (nếu bài này là Silo hoặc Sub-Silo) - để truyền link juice xuống
        if (level <= 2) {
          const children = sitemap.filter(n => n.parentId === matchedNode.id).slice(0, 3);
          if (children.length > 0) {
            lines.push(`${linkIndex++}. [PILLAR PAGE] Link xuống bài con để truyền Link Juice (vì bài này là trang danh mục):`);
            children.forEach(c => {
              const cUrl = buildUrl(c);
              lines.push(`   - <a href="${cUrl}">${c.title}</a> (từ khóa: "${c.keyword}")`);
            });
          }
        }

        lines.push(``);
        lines.push(`NGUYÊN TẮC BẮT BUỘC:`);
        lines.push(`- TUYỆT ĐỐI không link sang nhánh Silo/Sub-Silo khác (giữ Link Juice trong SILO kín)`);
        lines.push(`- KHÔNG để links thành danh sách khô khan ở cuối bài - phải lồng ghép tự nhiên vào câu văn`);
        lines.push(`- Anchor text PHẢI ĐA DẠNG, không lặp đúng từ khóa target của bài hiện tại để tránh keyword cannibalization`);
        lines.push(`- Link phải có ngữ cảnh (context) rõ ràng trước/sau, ví dụ: "...theo kinh nghiệm của <a href="...">chuyên gia Xây Nhà Tốc Độ</a>, việc..."`);

        internalLinkingRule = lines.join('\n');
      }

      const baseSysPrompt = getSystemPromptWeb(brandProfile, task.knowledgeBase);
      const sysPrompt = internalLinkingRule ? `${baseSysPrompt}\n\n${internalLinkingRule}` : baseSysPrompt;

      // Bước 1: Phác thảo
      updateTaskState(id, { currentStep: 1 });
      const step1Text = await callVertexAI(
        sysPrompt, 
        buildPrompt1(task.topic, task.keyword || task.topic, task.contentType || '', task.audience, brandProfile, task.formula || '')
      );
      updateTaskState(id, { output1: step1Text });
      await new Promise(r => setTimeout(r, 4000));

      // Bước 2: Mở rộng nháp
      updateTaskState(id, { currentStep: 2 });
      const step2Text = await callVertexAI(sysPrompt, buildPrompt2(task.topic, step1Text, brandProfile, task.formula));
      updateTaskState(id, { output2: step2Text });
      await new Promise(r => setTimeout(r, 4000));

      // Bước 3: Tối ưu Yoast & Humanize
      updateTaskState(id, { currentStep: 3 });
      const step3Text = await callVertexAI(sysPrompt, buildPrompt3(task.topic, step2Text, brandProfile));
      updateTaskState(id, { output3: step3Text });
      await new Promise(r => setTimeout(r, 4000));

      // Bước 4: HTML Formatting
      updateTaskState(id, { currentStep: 4 });
      const step4Text = await callVertexAI(sysPrompt, buildPrompt4(task.topic, step3Text, brandProfile));
      updateTaskState(id, { output4: step4Text });
      await new Promise(r => setTimeout(r, 4000));

      // Bước 5: Media Brief
      updateTaskState(id, { currentStep: 5 });
      const step5Text = await callVertexAI(sysPrompt, buildPrompt5(task.topic, step4Text, brandProfile));
      updateTaskState(id, { output5: step5Text, status: 'completed' });

    } catch (error: any) {
      updateTaskState(id, { status: 'error', errorMsg: error.message });
    } finally {
      runningTasksRef.current.delete(id);
    }
  };

  const runAllPending = async () => {
    if (isProcessAllRef.current) return;
    isProcessAllRef.current = true;
    setIsProcessingAll(true);
    try {
      const currentTasks = JSON.parse(localStorage.getItem('article_tasks') || '[]') as ArticleTask[];
      const pendingTasks = currentTasks.filter(t => t.status === 'idle' || t.status === 'error');
      
      for (const t of pendingTasks) {
        if (!runningTasksRef.current.has(t.id)) {
          await runTask(t.id);
          await new Promise(r => setTimeout(r, 10000)); // Cool down
        }
      }
    } finally {
      setIsProcessingAll(false);
      isProcessAllRef.current = false;
    }
  };

  const exportToExcel = () => {
    const rawTasks = JSON.parse(localStorage.getItem('article_tasks') || '[]') as ArticleTask[];
    if (rawTasks.length === 0) {
      alert("Không có tác vụ viết bài nào để xuất Excel!");
      return;
    }

    const data = rawTasks.map(t => ({
      "Chủ đề bài viết": t.topic,
      "Từ khóa Yoast": t.keyword || '',
      "Độc giả": t.audience,
      "Loại / Công thức": `${t.contentType || ''} (${t.formula || ''})`,
      "Bước 1: Phác thảo": t.output1 || '',
      "Bước 2: Viết nháp": t.output2 || '',
      "Bước 3: Tối ưu Yoast": t.output3 || '',
      "Bước 4: HTML": t.output4 || '',
      "Bước 5: Media Brief": t.output5 || ''
    }));

    const worksheet = XLSX.utils.json_to_sheet(data);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, "SEO_Articles");
    XLSX.writeFile(workbook, `SEO_Plan_Writing_Lab.xlsx`);
  };

  const renderSitemapTree = () => {
    const homeNode = sitemap.find(n => n.level === 0);
    if (!homeNode) return <p className="text-gray-400 italic">Không tìm thấy Trang chủ (Cấp 0) trong sitemap.</p>;

    const silos = sitemap.filter(n => n.parentId === homeNode.id && n.level === 1);

    return (
      <div className="space-y-4">
        {/* Node Trang chủ Cấp 0 */}
        <div className="border border-slate-200 rounded-xl bg-slate-50/50 p-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase bg-slate-200 text-slate-800 rounded">Cấp 0 (Trang chủ)</span>
              <span className="font-extrabold text-[#306277]">{homeNode.title}</span>
              <span className="text-xs text-slate-500 font-mono">({homeNode.url || `/${homeNode.slug}`})</span>
            </div>
            <div className="flex items-center gap-1">
              <button 
                onClick={() => handleEditNode(homeNode.id)}
                className="p-1.5 hover:bg-slate-200 rounded text-slate-600"
                title="Chỉnh sửa Trang chủ"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
              <button 
                onClick={() => handleAddChildNode(homeNode.id, 1)}
                className="flex items-center gap-1 px-2.5 py-1 bg-[#306277] text-white rounded-lg text-xs font-bold hover:bg-[#4a7b91]"
              >
                <Plus className="w-3.5 h-3.5" /> Thêm Silo chính (Cấp 1)
              </button>
            </div>
          </div>

          {/* Silos Cấp 1 */}
          <div className="pl-6 mt-4 space-y-4 border-l-2 border-dashed border-slate-200">
            {silos.length === 0 ? (
              <p className="text-xs text-slate-400 italic">Chưa có Silo chính. Bấm nút "Thêm Silo chính" ở trên để tạo.</p>
            ) : (
              silos.map(silo => {
                const subsilos = sitemap.filter(n => n.parentId === silo.id && n.level === 2);
                return (
                  <div key={silo.id} className="border border-[#e0e2ec] rounded-xl bg-white p-3 shadow-sm">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase bg-[#c8e6c9] text-[#1b5e20] rounded">Cấp 1 (Silo chính)</span>
                        <span className="font-bold text-slate-800">{silo.title}</span>
                        <span className="text-xs text-slate-500 font-mono">({silo.url || `/${silo.slug}`})</span>
                        {silo.keyword && (
                          <span className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono font-semibold">KW: {silo.keyword}</span>
                        )}
                      </div>
                      <div className="flex items-center gap-1">
                        <button 
                          onClick={() => handleEditNode(silo.id)}
                          className="p-1 hover:bg-slate-100 rounded text-slate-600"
                          title="Sửa"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button 
                          onClick={() => handleDeleteNode(silo.id)}
                          className="p-1 hover:bg-red-50 rounded text-red-600"
                          title="Xóa"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button 
                          onClick={() => handleAddChildNode(silo.id, 2)}
                          className="flex items-center gap-0.5 px-2 py-0.5 bg-[#306277] text-white rounded text-[11px] font-bold hover:bg-[#4a7b91]"
                        >
                          <Plus className="w-3 h-3" /> Thêm Sub-Silo (Cấp 2)
                        </button>
                        <button 
                          onClick={() => handleAIGenerateSubSilos(silo.id)}
                          disabled={generatingSubSilosId === silo.id}
                          className="flex items-center gap-1 px-2.5 py-0.5 bg-emerald-600 text-white rounded text-[11px] font-bold hover:bg-emerald-700 disabled:opacity-50 transition-all ml-1.5"
                          title="AI tự động đề xuất 2-4 Sub-Silo mới cho Silo này tránh trùng lặp"
                        >
                          {generatingSubSilosId === silo.id ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <span className="text-xs">🤖</span>
                          )}
                          AI Gợi Ý Sub-Silo
                        </button>
                      </div>
                    </div>

                    {/* Sub-silos Cấp 2 */}
                    <div className="pl-6 mt-3 space-y-3 border-l-2 border-dashed border-[#e0e2ec]">
                      {subsilos.length === 0 ? (
                        <p className="text-[11px] text-slate-400 italic">Chưa có Sub-Silo. Bấm "Thêm Sub-Silo" để tạo.</p>
                      ) : (
                        subsilos.map(sub => {
                          const posts = sitemap.filter(n => n.parentId === sub.id && n.level === 3);
                          return (
                            <div key={sub.id} className="border border-sky-100 rounded-lg bg-sky-50/20 p-3">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 text-[10px] font-extrabold uppercase bg-[#bbdefb] text-[#0d47a1] rounded">Cấp 2 (Sub-Silo)</span>
                                  <span className="font-semibold text-slate-800">{sub.title}</span>
                                  <span className="text-xs text-slate-500 font-mono">({sub.url || `/${sub.slug}`})</span>
                                  {sub.keyword && (
                                    <span className="text-xs bg-slate-100 text-slate-600 px-1.5 py-0.5 rounded font-mono font-semibold">KW: {sub.keyword}</span>
                                  )}
                                </div>
                                <div className="flex items-center gap-1">
                                  <button 
                                    onClick={() => handleEditNode(sub.id)}
                                    className="p-1 hover:bg-slate-100 rounded text-slate-600"
                                    title="Sửa"
                                  >
                                    <Edit3 className="w-3.5 h-3.5" />
                                  </button>
                                  <button 
                                    onClick={() => handleDeleteNode(sub.id)}
                                    className="p-1 hover:bg-red-50 rounded text-red-600"
                                    title="Xóa"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                  <button 
                                    onClick={() => handleAddChildNode(sub.id, 3)}
                                    className="flex items-center gap-0.5 px-2 py-0.5 bg-[#306277] text-white rounded text-[11px] font-bold hover:bg-[#4a7b91]"
                                  >
                                    <Plus className="w-3 h-3" /> Thêm Post Cluster (Cấp 3)
                                  </button>
                                  <button 
                                    onClick={() => handleAIGeneratePosts(sub.id)}
                                    disabled={generatingPostsSubId === sub.id}
                                    className="flex items-center gap-1 px-2 py-0.5 bg-sky-600 text-white rounded text-[11px] font-bold hover:bg-sky-700 disabled:opacity-50 transition-all"
                                    title="AI tự động đề xuất 3-5 bài viết mới cho Sub-Silo này tránh trùng lặp"
                                  >
                                    {generatingPostsSubId === sub.id ? (
                                      <Loader2 className="w-3 h-3 animate-spin" />
                                    ) : (
                                      <span className="text-xs">🤖</span>
                                    )}
                                    AI Gợi Ý Posts
                                  </button>
                                </div>
                              </div>

                              {/* Posts Cấp 3 */}
                              <div className="pl-6 mt-3 space-y-2 border-l-2 border-dashed border-sky-200">
                                {posts.length === 0 ? (
                                  <p className="text-[11px] text-slate-400 italic">Chưa có bài viết nào dưới Sub-Silo này.</p>
                                ) : (
                                  posts.map(post => {
                                    const isSelected = !!selectedTopics[post.id];
                                    
                                    const displayVolume = post.volume === '0' || !post.volume || post.volume === '-' ? '-' : post.volume;
                                    const displayDifficulty = post.difficulty === undefined || post.difficulty < 0 ? '-' : `${post.difficulty}%`;

                                    const kdColorClass = post.difficulty === undefined || post.difficulty < 0
                                      ? 'bg-slate-50 text-slate-500 border-slate-200'
                                      : post.difficulty < 35 
                                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200' 
                                        : post.difficulty < 65 
                                          ? 'bg-amber-50 text-amber-700 border-amber-200' 
                                          : 'bg-red-50 text-red-700 border-red-200';
                                    
                                    const intentColorClass = post.intent === 'Transactional'
                                      ? 'bg-indigo-50 text-indigo-700'
                                      : post.intent === 'Commercial'
                                        ? 'bg-cyan-50 text-cyan-700'
                                        : 'bg-slate-100 text-slate-700';

                                    return (
                                      <div key={post.id} className={`flex items-center justify-between border border-slate-100 rounded bg-white p-2.5 shadow-sm hover:border-[#306277]/30 transition-all ${isSelected ? 'border-emerald-200 bg-emerald-50/5' : ''}`}>
                                        <div className="flex items-center gap-3">
                                          <input 
                                            type="checkbox" 
                                            checked={isSelected}
                                            onChange={() => handleToggleTopic(post.id)}
                                            className="w-4 h-4 accent-[#306277] cursor-pointer"
                                          />
                                          <div className="flex flex-col gap-0.5">
                                            <div className="flex items-center gap-2 flex-wrap">
                                              <span className="px-1.5 py-0.2 text-[9px] font-extrabold uppercase bg-[#ffe0b2] text-[#e65100] rounded">Cấp 3 (Post)</span>
                                              <span className="font-bold text-slate-800 text-[13px]">{post.title}</span>
                                              {post.url ? (
                                                <span className="text-[10px] bg-emerald-100 text-emerald-800 px-1.5 py-0.2 rounded font-semibold flex items-center gap-0.5">
                                                  ✓ Đã đăng: <a href={post.url} target="_blank" rel="noreferrer" className="underline hover:text-emerald-900">{post.url}</a>
                                                </span>
                                              ) : (
                                                <span className="text-[10px] bg-amber-50 text-amber-700 px-1.5 py-0.2 rounded font-semibold">
                                                  Slug dự kiến: /{post.slug}
                                                </span>
                                              )}
                                            </div>
                                            <div className="flex items-center gap-3 text-[11px] text-slate-500 font-medium">
                                              <span>Từ khóa: <code className="font-mono text-[#306277] font-bold">{post.keyword}</code></span>
                                              <span>&bull;</span>
                                              <span>Volume: <strong className="text-slate-700">{displayVolume}</strong></span>
                                              <span>&bull;</span>
                                              <span>KD%: <span className={`px-1.5 py-0.1 border rounded-full font-bold ${kdColorClass}`}>{displayDifficulty}</span></span>
                                              <span>&bull;</span>
                                              <span>Intent: <span className={`px-1.5 py-0.1 rounded font-bold ${intentColorClass}`}>{post.intent}</span></span>
                                              <span>&bull;</span>
                                              <span>Công thức: <code className="text-purple-700">{post.formula}</code></span>
                                            </div>
                                          </div>
                                        </div>
                                        <div className="flex items-center gap-1">
                                          <button 
                                            onClick={() => handleEditNode(post.id)}
                                            className="p-1 hover:bg-slate-100 rounded text-slate-600"
                                            title="Sửa"
                                          >
                                            <Edit3 className="w-3.5 h-3.5" />
                                          </button>
                                          <button 
                                            onClick={() => handleDeleteNode(post.id)}
                                            className="p-1 hover:bg-red-50 rounded text-red-600"
                                            title="Xóa"
                                          >
                                            <Trash2 className="w-3.5 h-3.5" />
                                          </button>
                                        </div>
                                      </div>
                                    );
                                  })
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className="flex-1 bg-[#f9f9ff] px-6 py-8">
      <div className="max-w-7xl mx-auto flex flex-col gap-6">
        
        {/* Banner Title */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-[#e0e2ec] pb-6">
          <div>
            <h2 className="text-2xl font-black text-[#306277] tracking-tight">
              Website SEO Publishing Center
            </h2>
            <p className="text-sm text-[#414753] mt-1">
              Phần mềm lập kế hoạch từ khóa, thiết kế Topic Cluster và tự động hóa viết bài chuyên sâu theo 3 giai đoạn.
            </p>
          </div>
          <button 
            onClick={() => setShowSettings(true)}
            className="flex items-center justify-center gap-2 py-2.5 px-4 bg-white border border-[#c1c6d5] text-[#306277] rounded-xl font-bold text-sm hover:bg-[#f2f3fd] transition-all shadow-sm self-start sm:self-center"
          >
            <Settings className="w-4 h-4" />
            Cấu Hình API & Web
          </button>
        </div>

        {/* 3-Stage Progress Nav */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2 bg-[#ecedf7] p-1.5 rounded-2xl border border-[#c1c6d5]">
          <button 
            onClick={() => setActiveTab('strategy')}
            className={`flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl font-bold text-sm transition-all ${activeTab === 'strategy' ? 'bg-white text-[#306277] shadow-sm' : 'text-[#414753] hover:text-[#306277]'}`}
          >
            <Target className="w-5 h-5" />
            Giai Đoạn 1: Hoạch Định Chiến Lược
          </button>
          <button 
            onClick={() => setActiveTab('planning')}
            className={`flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl font-bold text-sm transition-all ${activeTab === 'planning' ? 'bg-white text-[#306277] shadow-sm' : 'text-[#414753] hover:text-[#306277]'}`}
          >
            <Layers className="w-5 h-5" />
            Giai Đoạn 2: Đề Xuất & Đánh Giá Từ Khóa
          </button>
          <button 
            onClick={() => setActiveTab('lab')}
            className={`flex items-center justify-center gap-2 py-3.5 px-4 rounded-xl font-bold text-sm transition-all ${activeTab === 'lab' ? 'bg-white text-[#306277] shadow-sm' : 'text-[#414753] hover:text-[#306277]'}`}
          >
            <Compass className="w-5 h-5" />
            Giai Đoạn 3: Phòng Lab Viết Bài ({tasks.length})
          </button>
        </div>

        {/* --- STAGE 1 CONTENT --- */}
        {activeTab === 'strategy' && (
          <div className="grid grid-cols-1 lg:grid-cols-5 gap-6 animate-fade-in-up">
            {/* Brand Settings Inputs */}
            <div className="lg:col-span-3 flex flex-col gap-6">
              <div className="bg-white p-6 rounded-2xl border border-[#e0e2ec] shadow-sm">
                <h3 className="text-base font-extrabold text-[#306277] uppercase tracking-wider mb-4 flex items-center gap-2">
                  <Sliders className="w-4 h-4" />
                  Cấu Hình Thương Hiệu (Brand profile)
                </h3>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">Tên Thương Hiệu</label>
                    <input 
                      value={brandProfile.name} 
                      onChange={e => handleUpdateBrand('name', e.target.value)}
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">Website</label>
                    <input 
                      value={brandProfile.website} 
                      onChange={e => handleUpdateBrand('website', e.target.value)}
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">Hotline</label>
                    <input 
                      value={brandProfile.hotline} 
                      onChange={e => handleUpdateBrand('hotline', e.target.value)}
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">Ngành Nghề</label>
                    <input 
                      value={brandProfile.industry} 
                      onChange={e => handleUpdateBrand('industry', e.target.value)}
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                </div>

                <div className="mt-4">
                  <label className="block text-xs font-bold text-[#414753] mb-1">Mô Tả Thương Hiệu</label>
                  <textarea 
                    value={brandProfile.description} 
                    onChange={e => handleUpdateBrand('description', e.target.value)}
                    rows={2}
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4">
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">Xưng Hô Công Ty (Ta)</label>
                    <input 
                      value={brandProfile.pronouns.company} 
                      onChange={e => handleUpdateBrandNested('pronouns', 'company', e.target.value)}
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">Gọi Khách Hàng (Họ)</label>
                    <input 
                      value={brandProfile.pronouns.customer} 
                      onChange={e => handleUpdateBrandNested('pronouns', 'customer', e.target.value)}
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                </div>
              </div>

              {/* Goal Input & Core DNA */}
              <div className="bg-white p-6 rounded-2xl border border-[#e0e2ec] shadow-sm flex flex-col gap-4">
                <h3 className="text-base font-extrabold text-[#306277] uppercase tracking-wider flex items-center gap-2">
                  <Target className="w-4 h-4" />
                  Mục tiêu Chiến dịch & DNA Thương hiệu
                </h3>

                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Mục Tiêu Chiến Dịch Content SEO</label>
                  <input 
                    value={campaignGoal} 
                    onChange={e => setCampaignGoal(e.target.value)}
                    placeholder="Vd: Tăng Topical Authority về xây dựng CHDV phòng trọ tại Gò Vấp..."
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Tài Liệu DNA Doanh Nghiệp (Tóm tắt từ NotebookLM)</label>
                  <textarea 
                    value={dnaKnowledge} 
                    onChange={e => setDnaKnowledge(e.target.value)}
                    rows={4}
                    placeholder="Nhập thông tin cốt lõi, quy chuẩn kỹ thuật thầu thi công, cam kết bảo hành để đan cài..."
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277] font-sans"
                  />
                </div>

                <button 
                  onClick={handleAnalyzeStrategy}
                  disabled={isAnalyzingStrategy}
                  className="w-full py-3 bg-gradient-to-r from-[#306277] to-[#4a7b91] text-white font-extrabold rounded-xl shadow-md shadow-[#306277]/20 hover:from-[#4a7b91] hover:to-[#306277] transition-all flex items-center justify-center gap-2 disabled:opacity-50 text-sm"
                >
                  {isAnalyzingStrategy ? <Loader2 className="w-5 h-5 animate-spin" /> : <Play className="w-5 h-5" />}
                  {isAnalyzingStrategy ? 'Đang phân tích & lập chiến lược...' : 'AI Phân Tích & Thiết Lập Chiến Lược'}
                </button>
              </div>
            </div>

            {/* Strategic Brief Output */}
            <div className="lg:col-span-2 flex flex-col h-full min-h-[450px]">
              <div className="bg-white p-6 rounded-2xl border border-[#e0e2ec] shadow-sm flex flex-col h-full">
                <h3 className="text-base font-extrabold text-[#306277] uppercase tracking-wider mb-4 flex items-center gap-2 border-b border-[#e0e2ec] pb-3">
                  <FileText className="w-4 h-4" />
                  Bản Hướng Dẫn Chiến Lược (SEO Strategy Brief)
                </h3>
                <div className="flex-1 overflow-y-auto bg-[#f9f9ff] p-4 rounded-xl border border-[#ecedf7] prose prose-sm max-h-[500px] shadow-inner text-sm whitespace-pre-wrap font-sans text-[#414753]">
                  {strategyBrief ? (
                    strategyBrief
                  ) : (
                    <div className="flex flex-col items-center justify-center text-center h-full text-gray-400 gap-2">
                      <HelpCircle className="w-8 h-8 opacity-40" />
                      <p className="italic">Chưa có tài liệu chiến lược. Hãy điền thông tin bên trái và bấm thiết lập chiến lược.</p>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* --- STAGE 2 CONTENT --- */}
        {activeTab === 'planning' && (
          <div className="bg-white p-6 rounded-2xl border border-[#e0e2ec] shadow-sm animate-fade-in-up flex flex-col gap-6">
            
            {/* Stage 2 Controls Bar */}
            <div className="flex flex-col xl:flex-row xl:items-center xl:justify-between gap-4 border-b border-[#e0e2ec] pb-5">
              <div>
                <h3 className="text-base font-extrabold text-[#306277] uppercase tracking-wider flex items-center gap-2">
                  <Layers className="w-5 h-5" />
                  Bản Đồ Kế Hoạch & Sơ Đồ Cấu Trúc SILO (4 Cấp)
                </h3>
                <p className="text-xs text-[#414753] mt-1">
                  Xây dựng dòng chảy liên kết nội bộ 2 chiều nghiêm ngặt (Trang chủ Cấp 0 &rarr; Silo Cấp 1 &rarr; Sub-Silo Cấp 2 &rarr; Post Cấp 3).
                </p>
              </div>

              {/* Sub-tab Toggle & Action buttons */}
              <div className="flex flex-wrap items-center gap-2">
                <div className="flex bg-[#ecedf7] rounded-xl p-1 border border-[#c1c6d5] mr-2">
                  <button 
                    onClick={() => setActiveSubTab('editor')}
                    className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all ${activeSubTab === 'editor' ? 'bg-white text-[#306277] shadow-sm' : 'text-[#414753] hover:text-[#306277]'}`}
                  >
                    Trình Biên Tập SILO
                  </button>
                  <button 
                    onClick={() => {
                      setActiveSubTab('visual');
                    }}
                    className={`py-1.5 px-3 rounded-lg text-xs font-bold transition-all ${activeSubTab === 'visual' ? 'bg-white text-[#306277] shadow-sm' : 'text-[#414753] hover:text-[#306277]'}`}
                  >
                    Biểu Đồ Trực Quan
                  </button>
                </div>

                <button 
                  onClick={() => {
                    if (confirm("Hành động này sẽ ghi đè sitemap hiện tại bằng cấu trúc 4 cấp mẫu của Xây Nhà Tốc Độ. Bạn có chắc chắn không?")) {
                      const initial = getInitialSitemap();
                      setSitemap(initial);
                      localStorage.setItem('seo_sitemap_data', JSON.stringify(initial));
                      
                      const selected: Record<string, boolean> = {};
                      initial.forEach(n => { if(n.level === 3) selected[n.id] = true; });
                      setSelectedTopics(selected);
                      alert("✅ Đã khôi phục sitemap mẫu Xây Nhà Tốc Độ!");
                    }
                  }}
                  className="py-2 px-3.5 bg-white border border-[#c1c6d5] text-slate-600 font-bold text-xs uppercase rounded-xl hover:bg-slate-50 transition-all shadow-sm"
                  title="Khôi phục Sitemap mẫu của Xây Nhà Tốc Độ"
                >
                  Khởi Tạo Mẫu XNTD
                </button>

                {sitemap.length > 0 && (
                  <button 
                    onClick={exportKeywordsToTxt}
                    className="py-2 px-3.5 bg-white border border-[#c1c6d5] text-[#306277] font-bold text-xs uppercase rounded-xl hover:bg-[#f2f3fd] transition-all flex items-center gap-1.5 shadow-sm"
                  >
                    <Download className="w-4 h-4" />
                    Xuất Từ Khóa (.txt)
                  </button>
                )}

                {sitemap.length > 0 && (
                  <label className="py-2 px-3.5 bg-white border border-[#c1c6d5] text-[#306277] font-bold text-xs uppercase rounded-xl hover:bg-[#f2f3fd] transition-all flex items-center gap-1.5 shadow-sm cursor-pointer">
                    <span className="material-symbols-outlined text-sm" style={{ fontSize: 16 }}>upload_file</span>
                    Nhập Số Liệu Google (.csv)
                    <input 
                      type="file" 
                      accept=".csv"
                      onChange={handleImportGoogleCSV}
                      className="hidden"
                    />
                  </label>
                )}

                <button 
                  onClick={handleAIOptimizeSilo}
                  disabled={isOptimizingSilo || sitemap.length === 0}
                  className="py-2 px-3.5 bg-gradient-to-r from-amber-600 to-orange-600 text-white font-extrabold text-xs uppercase rounded-xl shadow-md hover:from-orange-600 hover:to-amber-600 transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                  title="AI phân tích sitemap hiện tại + CSV Google để tối ưu và cấu trúc lại SILO"
                >
                  {isOptimizingSilo ? <Loader2 className="w-4 h-4 animate-spin" /> : <span>⚡</span>}
                  AI Tối Ưu Lại SILO
                </button>

                <button 
                  onClick={handleGeneratePillars}
                  disabled={isGeneratingPillars || !strategyBrief}
                  className="py-2 px-4 bg-gradient-to-r from-[#306277] to-[#4a7b91] text-white font-extrabold text-xs uppercase rounded-xl shadow-md hover:from-[#4a7b91] hover:to-[#306277] transition-all flex items-center justify-center gap-1.5 disabled:opacity-50"
                >
                  {isGeneratingPillars ? <Loader2 className="w-4 h-4 animate-spin" /> : <Play className="w-4 h-4" />}
                  AI Đề Xuất Sitemap Mới
                </button>

                {(excludeTopics.length > 0 || excludeKeywords.length > 0) && (
                  <button 
                    onClick={() => {
                      if (confirm(`Bạn có chắc chắn muốn xóa bộ nhớ AI tránh trùng lặp (${excludeTopics.length + excludeKeywords.length} từ khóa/chủ đề đã lưu)?`)) {
                        setExcludeTopics([]);
                        setExcludeKeywords([]);
                        localStorage.removeItem('silo_exclude_topics');
                        localStorage.removeItem('silo_exclude_keywords');
                        alert("✅ Đã xóa sạch bộ nhớ chủ đề và từ khóa AI!");
                      }
                    }}
                    className="py-2 px-3.5 bg-red-50 border border-red-200 text-red-600 font-bold text-xs uppercase rounded-xl hover:bg-red-100 transition-all flex items-center gap-1.5 shadow-sm"
                    title="Xóa bộ nhớ chủ đề và từ khóa AI đã gợi ý để tránh trùng lặp khi tạo sitemap mới"
                  >
                    <Trash2 className="w-4 h-4 text-red-600" />
                    Xóa Bộ Nhớ AI ({excludeTopics.length + excludeKeywords.length})
                  </button>
                )}
              </div>
            </div>

            {!strategyBrief && sitemap.length === 0 && (
              <div className="p-8 text-center bg-[#fffbfa] rounded-xl border border-[#ffdad6] text-[#93000a] text-sm font-semibold flex items-center justify-center gap-2">
                ⚠️ Bạn cần hoàn thành Giai đoạn 1 (Lập chiến lược SEO) trước khi yêu cầu AI đề xuất Sitemap!
              </div>
            )}

            {isGeneratingPillars && (
              <div className="py-16 flex flex-col items-center justify-center text-center gap-3">
                <Loader2 className="w-8 h-8 text-[#306277] animate-spin" />
                <p className="text-sm font-bold text-[#306277] animate-pulse">
                  AI đang phân tích chiến lược, lập bản đồ SILO 4 cấp và từ khóa... Vui lòng đợi trong giây lát.
                </p>
              </div>
            )}

            {!isGeneratingPillars && sitemap.length > 0 && (
              <div className="space-y-6">
                
                {/* Conditionally render Sub-Tab content */}
                {activeSubTab === 'editor' ? (
                  <div className="bg-[#f9f9ff] p-4 rounded-2xl border border-[#ecedf7] shadow-inner">
                    {renderSitemapTree()}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <SiloVisualChart sitemap={sitemap} />
                  </div>
                )}

                {/* Import Selected Topics to lab block */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-5 border-t border-[#e0e2ec]">
                  <p className="text-xs text-slate-500 font-medium">
                    Hãy tick chọn các hộp checkbox của các bài viết Cấp 3 ở trên, sau đó bấm nút để chuyển chúng vào Phòng Lab viết bài.
                  </p>
                  <button 
                    onClick={handleImportToLab}
                    className="py-3 px-6 bg-gradient-to-r from-emerald-600 to-teal-600 text-white font-extrabold text-sm rounded-xl shadow-md hover:from-teal-600 hover:to-emerald-600 transition-all flex items-center gap-2 self-end sm:self-center"
                  >
                    <Plus className="w-5 h-5" />
                    Đưa {Object.values(selectedTopics).filter(Boolean).length} bài viết đã chọn vào Phòng Lab Viết Bài
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* --- STAGE 3 CONTENT --- */}
        {activeTab === 'lab' && (
          <div className="space-y-6 animate-fade-in-up">
            
            {/* Manual Task Add */}
            <div className="bg-white p-6 rounded-2xl border border-[#e0e2ec] shadow-sm">
              <h3 className="text-sm font-extrabold text-[#306277] uppercase tracking-wider mb-4 flex items-center gap-2">
                <Plus className="w-4 h-4" />
                Thêm Tác Vụ Viết Bài Thủ Công
              </h3>
              
              <div className="grid grid-cols-1 md:grid-cols-5 gap-4 items-end">
                <div className="md:col-span-2">
                  <label className="block text-xs font-bold text-[#414753] mb-1">Chủ đề bài viết</label>
                  <input 
                    value={manualTopic} 
                    onChange={e => setManualTopic(e.target.value)}
                    placeholder="Vd: Kinh nghiệm xây căn hộ dịch vụ cho thuê gò vấp"
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Từ khóa Yoast</label>
                  <input 
                    value={manualKeyword} 
                    onChange={e => setManualKeyword(e.target.value)}
                    placeholder="Vd: xây căn hộ dịch vụ"
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Loại & Công Thức</label>
                  <select
                    value={manualCombinedType}
                    onChange={e => setManualCombinedType(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                  >
                    {WEB_CONTENT_TYPES.map(cat => (
                      <optgroup key={cat.category} label={cat.category}>
                        {cat.formulas.map((f: any) => (
                          <option key={`${cat.category}::${f.id}`} value={`${cat.category}::${f.id}`}>
                            {cat.category.substring(0, 15)}... - {f.id}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </div>
                <button 
                  onClick={handleAddManualTask}
                  disabled={!manualTopic}
                  className="py-2.5 px-4 bg-[#306277] text-white font-extrabold rounded-xl shadow-md hover:bg-[#4a7b91] transition-all flex items-center justify-center gap-2 disabled:opacity-50 text-sm"
                >
                  <Plus className="w-5 h-5" /> Thêm bài
                </button>
              </div>
            </div>

            {/* Queue header & actions */}
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
              <h3 className="text-lg font-extrabold text-[#181c22] flex items-center gap-2">
                Phòng Lab Viết Bài SEO
                <span className="text-xs bg-[#306277]/10 text-[#306277] py-0.5 px-2.5 rounded-full font-extrabold">
                  {tasks.length} Hàng đợi
                </span>
              </h3>
              <div className="flex gap-2">
                {tasks.length > 0 && (
                  <button 
                    onClick={exportToExcel}
                    className="flex items-center justify-center gap-1.5 py-2 px-4 bg-emerald-600 text-white rounded-lg font-bold text-xs uppercase tracking-wider hover:bg-emerald-700 shadow-sm transition-all"
                  >
                    <Download className="w-4 h-4" />
                    Tải Excel
                  </button>
                )}
                {tasks.length > 0 && (
                  <button 
                    onClick={runAllPending}
                    disabled={isProcessingAll || !tasks.some(t => t.status === 'idle' || t.status === 'error')}
                    className="flex items-center justify-center gap-1.5 py-2 px-4 bg-indigo-600 text-white rounded-lg font-bold text-xs uppercase tracking-wider hover:bg-indigo-700 shadow-sm transition-all disabled:opacity-50"
                  >
                    {isProcessingAll ? <Loader2 className="w-4 h-4 animate-spin" /> : <PlaySquare className="w-4 h-4" />}
                    {isProcessingAll ? 'Đang chạy tự động...' : 'Chạy toàn bộ Lab'}
                  </button>
                )}
              </div>
            </div>

            {/* Queue Tasks list */}
            {tasks.length === 0 ? (
              <div className="text-center py-16 bg-white rounded-2xl border border-[#e0e2ec] text-[#414753] shadow-sm flex flex-col items-center gap-2">
                <Compass className="w-10 h-10 opacity-30 text-[#306277]" />
                <p className="font-bold text-base">Hàng đợi viết bài trống.</p>
                <p className="text-xs max-w-sm">Anh có thể thêm bài ở phần Thêm thủ công ở trên hoặc sang Giai đoạn 2 để AI đề xuất danh sách bài viết từ chiến lược.</p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4">
                {tasks.map(task => (
                  <div key={task.id} className="bg-white p-5 rounded-2xl border border-[#e0e2ec] shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4 hover:shadow-md transition-all">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2.5 py-0.5 text-[10px] font-black uppercase tracking-wider bg-sky-50 text-[#306277] rounded border border-sky-200">
                          WEBSITE
                        </span>
                        <h4 className="font-bold text-base text-[#181c22] truncate" title={task.topic}>
                          {task.topic}
                        </h4>
                      </div>
                      <div className="flex items-center gap-2 text-xs text-[#414753] mt-1.5 font-medium flex-wrap">
                        <span className="font-bold">Từ khóa:</span> <code className="font-mono bg-[#f2f3fd] px-1 rounded text-[#306277]">{task.keyword || 'trùng tiêu đề'}</code>
                        <span>&bull;</span>
                        <span>Loại: {task.contentType} ({task.formula})</span>
                        <span>&bull;</span>
                        <span>Độc giả: {task.audience}</span>
                      </div>
                    </div>

                    {/* Progress details */}
                    <div className="flex items-center justify-center min-w-[180px]">
                      {task.status === 'idle' && (
                        <span className="text-xs bg-[#f2f3fd] text-[#414753] py-1 px-3.5 rounded-full font-bold">
                          Sẵn sàng chạy
                        </span>
                      )}
                      {task.status === 'running' && (
                        <span className="text-xs bg-sky-50 text-[#306277] py-1 px-3.5 rounded-full font-bold flex items-center gap-1.5 border border-sky-100">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          Bước {task.currentStep}/5...
                        </span>
                      )}
                      {task.status === 'completed' && (
                        <span className="text-xs bg-emerald-50 text-emerald-700 py-1 px-3.5 rounded-full font-bold flex items-center gap-1 border border-emerald-100">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Hoàn thành
                        </span>
                      )}
                      {task.status === 'error' && (
                        <span className="text-[11px] bg-red-50 text-red-600 py-1 px-3.5 rounded-full font-medium border border-red-100 max-w-[200px] truncate" title={task.errorMsg}>
                          Lỗi: {task.errorMsg}
                        </span>
                      )}
                    </div>

                    {/* Action buttons */}
                    <div className="flex items-center gap-2 self-end md:self-center">
                      <button 
                        onClick={() => runTask(task.id)}
                        disabled={task.status === 'running'}
                        className="p-2 bg-emerald-50 text-emerald-700 border border-emerald-200 rounded-xl hover:bg-emerald-100 disabled:opacity-50"
                        title="Chạy viết bài"
                      >
                        <Play className="w-4 h-4" />
                      </button>
                      <button 
                        disabled={task.status !== 'completed'}
                        onClick={() => setReviewTask(task)}
                        className="p-2 bg-sky-50 text-[#306277] border border-sky-200 rounded-xl hover:bg-sky-100 disabled:opacity-50"
                        title="Biên tập & Đăng web"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button 
                        onClick={() => handleRemoveTask(task.id)}
                        className="p-2 bg-red-50 text-red-600 border border-red-200 rounded-xl hover:bg-red-100"
                        title="Xóa tác vụ"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Cấu Hình API Settings Modal */}
        {showSettings && (
          <div className="fixed inset-0 bg-[#181c22]/60 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-md border border-[#e0e2ec]">
              <div className="flex items-center gap-2 border-b border-[#e0e2ec] pb-4 mb-4 text-[#306277]">
                <Settings className="w-5 h-5" />
                <h3 className="text-lg font-black uppercase tracking-tight">Cấu hình API & WordPress</h3>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Nền tảng AI</label>
                  <div className="flex bg-[#ecedf7] rounded-xl p-1 border border-[#c1c6d5]">
                    <button 
                      onClick={() => setConfig({ ...config, apiProvider: 'aistudio' })}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${config.apiProvider === 'aistudio' ? 'bg-white text-[#306277] shadow-sm' : 'text-[#414753]'}`}
                    >
                      Google AI Studio
                    </button>
                    <button 
                      onClick={() => setConfig({ ...config, apiProvider: 'vertex' })}
                      className={`flex-1 py-1.5 rounded-lg text-xs font-bold transition-all ${config.apiProvider === 'vertex' ? 'bg-white text-[#306277] shadow-sm' : 'text-[#414753]'}`}
                    >
                      Vertex AI (GCP)
                    </button>
                  </div>
                </div>

                {config.apiProvider === 'aistudio' ? (
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">API Key (Google AI Studio)</label>
                    <input 
                      type="password"
                      value={config.apiKey || ''}
                      onChange={e => setConfig({ ...config, apiKey: e.target.value })}
                      placeholder="AIzaSy..."
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                ) : (
                  <div>
                    <label className="block text-xs font-bold text-[#414753] mb-1">Service Account JSON (Vertex AI)</label>
                    <textarea 
                      value={config.saJson}
                      onChange={e => setConfig({ ...config, saJson: e.target.value })}
                      rows={4}
                      placeholder='{"type":"service_account",...}'
                      className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-xs font-mono focus:outline-none focus:ring-1 focus:ring-[#306277]"
                    />
                  </div>
                )}

                <div className="grid grid-cols-2 gap-3">
                  {config.apiProvider === 'vertex' && (
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">Region</label>
                      <input 
                        value={config.region}
                        onChange={e => setConfig({ ...config, region: e.target.value })}
                        className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      />
                    </div>
                  )}
                  <div className={config.apiProvider === 'vertex' ? 'col-span-1' : 'col-span-2'}>
                    <div className="flex justify-between items-center mb-1">
                      <label className="block text-xs font-bold text-[#414753]">Model</label>
                      <button 
                        onClick={fetchModels}
                        disabled={isFetchingModels}
                        className="text-[10px] text-[#306277] hover:underline font-bold"
                      >
                        {isFetchingModels ? 'Đang tải...' : 'Lấy models'}
                      </button>
                    </div>
                    <select
                      value={config.model}
                      onChange={e => setConfig({ ...config, model: e.target.value })}
                      className="w-full px-3 py-2 bg-white border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                    >
                      {availableModels.map(m => (
                        <option key={m.id} value={m.id}>{m.name}</option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="border-t border-[#e0e2ec] pt-4 mt-2">
                  <h4 className="text-xs font-black uppercase tracking-wider text-[#306277] mb-2">Đăng bài tự động (WordPress)</h4>
                  
                  <div className="space-y-3">
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">URL Website</label>
                      <input 
                        value={config.wpUrl || ''}
                        onChange={e => setConfig({ ...config, wpUrl: e.target.value })}
                        placeholder="https://xaynhatocdo.com"
                        className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-bold text-[#414753] mb-1">Username</label>
                        <input 
                          value={config.wpUsername || ''}
                          onChange={e => setConfig({ ...config, wpUsername: e.target.value })}
                          placeholder="admin"
                          className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-[#414753] mb-1">App Password</label>
                        <input 
                          type="password"
                          value={config.wpPassword || ''}
                          onChange={e => setConfig({ ...config, wpPassword: e.target.value })}
                          placeholder="xxxx xxxx xxxx"
                          className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Test Connection Button */}
                  <button
                    onClick={handleTestWpConnection}
                    disabled={isTestingWp || !config.wpUrl}
                    className={`w-full py-2 rounded-xl text-xs font-bold transition-all border-2 ${
                      isTestingWp
                        ? 'border-amber-300 bg-amber-50 text-amber-700 cursor-not-allowed'
                        : 'border-[#306277] text-[#306277] hover:bg-[#306277] hover:text-white'
                    }`}
                  >
                    {isTestingWp ? '⌛ Đang kiểm tra kết nối...' : '🔍 Test Kết Nối WordPress'}
                  </button>

                  {/* Test Results Panel */}
                  {wpTestResult && (
                    <div className="rounded-xl border border-[#c1c6d5] bg-[#f8f9ff] p-3 space-y-2 text-xs">
                      {wpTestResult.error && (
                        <p className="text-red-700 font-bold">❌ {wpTestResult.error}</p>
                      )}
                      {wpTestResult.results && Object.entries(wpTestResult.results).map(([key, val]: [string, any]) => (
                        <div key={key} className={`p-2.5 rounded-lg border ${
                          val.ok ? 'bg-emerald-50 border-emerald-200' : 'bg-red-50 border-red-200'
                        }`}>
                          <p className={`font-extrabold mb-1 ${ val.ok ? 'text-emerald-800' : 'text-red-800' }`}>
                            {val.message}
                          </p>
                          {val.diagnosis && <p className="text-amber-800 font-semibold">{val.diagnosis}</p>}
                          {val.htaccess_fix && (
                            <div className="mt-2 bg-gray-900 rounded-lg p-3">
                              <div className="flex items-center justify-between mb-1.5">
                                <p className="text-amber-300 font-extrabold text-[10px] uppercase tracking-wider">📋 Copy đoạn này → dán vào .htaccess WordPress (trước # BEGIN WordPress)</p>
                                <button
                                  onClick={() => { navigator.clipboard.writeText(val.htaccess_fix); alert('✅ Đã copy code .htaccess!'); }}
                                  className="px-2 py-0.5 bg-amber-500 hover:bg-amber-400 text-white text-[10px] font-extrabold rounded transition-all"
                                >
                                  Copy
                                </button>
                              </div>
                              <pre className="text-green-400 text-[10px] font-mono whitespace-pre leading-relaxed overflow-x-auto">{val.htaccess_fix}</pre>
                            </div>
                          )}
                          {val.ok && val.username && (
                            <div className="mt-1 space-y-0.5 text-emerald-900">
                              <p>👤 User: <strong>{val.display_name}</strong> ({val.username})</p>
                              <p>🎭 Vai trò: <strong>{(val.roles || []).join(', ') || 'Không rõ'}</strong></p>
                              <p>{val.can_publish_posts ? '✅ Có quyền đăng bài' : '❌ THIẾU quyền đăng bài'}</p>
                              {val.publish_warning && <p className="text-amber-700 font-bold">{val.publish_warning}</p>}
                            </div>
                          )}
                          {val.post_id && (
                            <div className="mt-1 text-emerald-900">
                              <p>📝 Post test ID: {val.post_id}</p>
                              <a href={val.edit_url} target="_blank" rel="noreferrer" className="underline text-[#306277] font-bold">
                                → Mở WP Admin để xóa bài test này
                              </a>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-2 justify-end mt-6 border-t border-[#e0e2ec] pt-4">
                <button 
                  onClick={() => setShowSettings(false)}
                  className="px-4 py-2 border border-[#c1c6d5] bg-white text-[#414753] rounded-xl font-bold text-xs uppercase"
                >
                  Hủy
                </button>
                <button 
                  onClick={() => saveConfig(config)}
                  className="px-4 py-2 bg-[#306277] text-white rounded-xl font-bold text-xs uppercase hover:bg-[#4a7b91]"
                >
                  Lưu cấu hình
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Review & Edit Modal */}
        {reviewTask && (
          <ArticleReviewModal 
            task={reviewTask} 
            onClose={() => setReviewTask(null)} 
            onPublishSuccess={handleUpdateSitemapNodeUrl} 
          />
        )}

        {/* Edit Node Modal */}
        {isEditingNodeOpen && editingNode && (
          <div className="fixed inset-0 bg-[#181c22]/60 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-lg border border-[#e0e2ec]">
              <div className="flex items-center justify-between border-b border-[#e0e2ec] pb-3 mb-4">
                <h3 className="text-base font-black text-[#306277] uppercase tracking-wide">Chỉnh sửa Node Sitemap</h3>
                <button onClick={() => setIsEditingNodeOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Tiêu đề</label>
                  <input 
                    value={editingNode.title} 
                    onChange={e => setEditingNode({ ...editingNode, title: e.target.value })}
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Từ khóa chính</label>
                  <input 
                    value={editingNode.keyword || ''} 
                    onChange={e => setEditingNode({ ...editingNode, keyword: e.target.value })}
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">URL Slug</label>
                  <input 
                    value={editingNode.slug} 
                    onChange={e => setEditingNode({ ...editingNode, slug: e.target.value })}
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">URL thật (nếu đã đăng)</label>
                  <input 
                    value={editingNode.url || ''} 
                    onChange={e => setEditingNode({ ...editingNode, url: e.target.value, status: e.target.value ? 'published' : editingNode.status })}
                    placeholder="https://..."
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                  />
                </div>

                {editingNode.level === 3 && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">Search Intent</label>
                      <select
                        value={editingNode.intent || 'Informational'}
                        onChange={e => setEditingNode({ ...editingNode, intent: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      >
                        <option value="Informational">Informational</option>
                        <option value="Commercial">Commercial</option>
                        <option value="Transactional">Transactional</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">Công thức bài viết</label>
                      <select
                        value={editingNode.formula || '5W1H'}
                        onChange={e => setEditingNode({ ...editingNode, formula: e.target.value })}
                        className="w-full px-3 py-2 bg-white border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      >
                        <option value="5W1H">5W1H</option>
                        <option value="AIDA">AIDA</option>
                        <option value="PAS">PAS</option>
                        <option value="APP">APP</option>
                        <option value="FAB">FAB</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">Search Volume</label>
                      <input 
                        value={editingNode.volume || ''} 
                        onChange={e => setEditingNode({ ...editingNode, volume: e.target.value })}
                        className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">Độ khó KD%</label>
                      <input 
                        type="number"
                        value={editingNode.difficulty !== undefined ? editingNode.difficulty : -1} 
                        onChange={e => setEditingNode({ ...editingNode, difficulty: parseInt(e.target.value, 10) })}
                        className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2 justify-end mt-6 border-t border-[#e0e2ec] pt-4">
                <button 
                  onClick={() => setIsEditingNodeOpen(false)}
                  className="px-4 py-2 border border-[#c1c6d5] bg-white text-[#414753] rounded-xl font-bold text-xs uppercase"
                >
                  Hủy
                </button>
                <button 
                  onClick={handleSaveNode}
                  className="px-4 py-2 bg-[#306277] text-white rounded-xl font-bold text-xs uppercase hover:bg-[#4a7b91]"
                >
                  Lưu thay đổi
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Add Node Modal */}
        {isAddingNodeOpen && (
          <div className="fixed inset-0 bg-[#181c22]/60 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
            <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-lg border border-[#e0e2ec]">
              <div className="flex items-center justify-between border-b border-[#e0e2ec] pb-3 mb-4">
                <h3 className="text-base font-black text-[#306277] uppercase tracking-wide">
                  Thêm Node mới dưới Cấp {addingNodeLevel - 1}
                </h3>
                <button onClick={() => setIsAddingNodeOpen(false)} className="text-slate-400 hover:text-slate-600">
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Tiêu đề</label>
                  <input 
                    value={newNodeTitle} 
                    onChange={e => setNewNodeTitle(e.target.value)}
                    placeholder="Nhập tiêu đề hoặc chủ đề..."
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#306277]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">Từ khóa chính</label>
                  <input 
                    value={newNodeKeyword} 
                    onChange={e => setNewNodeKeyword(e.target.value)}
                    placeholder="Vd: xây nhà trọ giá rẻ"
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-bold text-[#414753] mb-1">URL Slug</label>
                  <input 
                    value={newNodeSlug} 
                    onChange={e => setNewNodeSlug(e.target.value)}
                    placeholder="Mặc định sinh tự động nếu bỏ trống"
                    className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                  />
                </div>

                {addingNodeLevel === 3 && (
                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">Search Intent</label>
                      <select
                        value={newNodeIntent}
                        onChange={e => setNewNodeIntent(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      >
                        <option value="Informational">Informational</option>
                        <option value="Commercial">Commercial</option>
                        <option value="Transactional">Transactional</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-[#414753] mb-1">Công thức bài viết</label>
                      <select
                        value={newNodeFormula}
                        onChange={e => setNewNodeFormula(e.target.value)}
                        className="w-full px-3 py-2 bg-white border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      >
                        <option value="5W1H">5W1H</option>
                        <option value="AIDA">AIDA</option>
                        <option value="PAS">PAS</option>
                        <option value="APP">APP</option>
                        <option value="FAB">FAB</option>
                      </select>
                    </div>
                    <div className="col-span-2">
                      <label className="block text-xs font-bold text-[#414753] mb-1">Độc giả mục tiêu</label>
                      <input 
                        value={newNodeAudience} 
                        onChange={e => setNewNodeAudience(e.target.value)}
                        placeholder="Mô tả tệp độc giả..."
                        className="w-full px-3 py-2 bg-[#f2f3fd]/40 border border-[#c1c6d5] rounded-xl text-sm focus:outline-none"
                      />
                    </div>
                  </div>
                )}
              </div>

              <div className="flex gap-2 justify-end mt-6 border-t border-[#e0e2ec] pt-4">
                <button 
                  onClick={() => setIsAddingNodeOpen(false)}
                  className="px-4 py-2 border border-[#c1c6d5] bg-white text-[#414753] rounded-xl font-bold text-xs uppercase"
                >
                  Hủy
                </button>
                <button 
                  onClick={handleSaveNewChildNode}
                  className="px-4 py-2 bg-[#306277] text-white rounded-xl font-bold text-xs uppercase hover:bg-[#4a7b91]"
                >
                  Thêm mới
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
