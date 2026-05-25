import React, { useState } from 'react';
import { X, Download, Copy, Check, FileText } from 'lucide-react';
import JSZip from 'jszip';

import { ArticleTask } from '../app/page';

type ModalArticleTask = Omit<ArticleTask, 'platform'> & { platform?: 'website' | 'facebook' | 'phanhoang', keyword?: string };

const compressImage = (file: File, maxWidth = 1200, quality = 0.8): Promise<File> => {
  return new Promise((resolve) => {
    if (!file.type.startsWith('image/')) return resolve(file);
    
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new Image();
      img.src = event.target?.result as string;
      img.onload = () => {
        const canvas = document.createElement('canvas');
        let width = img.width;
        let height = img.height;

        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(file);
        
        ctx.drawImage(img, 0, 0, width, height);
        
        canvas.toBlob(
          (blob) => {
            if (!blob) return resolve(file);
            const newName = file.name.replace(/\.[^/.]+$/, "") + ".jpg";
            const compressedFile = new File([blob], newName, {
              type: 'image/jpeg',
              lastModified: Date.now(),
            });
            resolve(compressedFile);
          },
          'image/jpeg',
          quality
        );
      };
      img.onerror = () => resolve(file);
    };
    reader.onerror = () => resolve(file);
  });
};

interface ArticleReviewModalProps {
  task: ModalArticleTask;
  onClose: () => void;
  onPublishSuccess?: (nodeId: string, url: string) => void;
}

export default function ArticleReviewModal({ task, onClose, onPublishSuccess }: ArticleReviewModalProps) {
  const [copied3, setCopied3] = useState(false);
  const [copied4, setCopied4] = useState(false);
  const [copied5, setCopied5] = useState(false);
  const [isPushingWp, setIsPushingWp] = useState(false);
  const [isCompressing, setIsCompressing] = useState(false);
  const [uploadedImages, setUploadedImages] = useState<File[]>([]);
  const [wpError, setWpError] = useState<{ title: string; detail: string; isAuth: boolean } | null>(null);

  if (!task) return null;


  const handlePushToWordPress = async () => {
    setWpError(null);
    try {
      const savedConfig = localStorage.getItem('vertex_config');
      if (!savedConfig) throw new Error('Chưa cấu hình WordPress trong Settings');
      
      const config = JSON.parse(savedConfig);
      const { wpUrl, wpUsername, wpPassword, wpAppPassword } = config;
      const actualPassword = wpAppPassword || wpPassword;
      
      if (!wpUrl || !wpUsername || !actualPassword) {
        setWpError({
          title: 'Thiếu thông tin kết nối WordPress',
          detail: 'Vui lòng vào mục ⚙️ Cấu hình API và điền đầy đủ:\n• URL trang WordPress (VD: https://xaynhatocdo.com)\n• Username WordPress\n• Application Password (KHÔNG phải mật khẩu đăng nhập thường)',
          isAuth: true
        });
        return;
      }

      // Kiểm tra nhanh: Application Password không có dấu cách = có thể là mật khẩu thường
      const cleanPwd = actualPassword.replace(/\s/g, '');
      if (cleanPwd.length < 20 && !actualPassword.includes(' ')) {
        const confirmed = window.confirm(
          '⚠️ CẢNH BÁO: Có vẻ bạn đang dùng MẬT KHẨU THƯỜNG thay vì APPLICATION PASSWORD.\n\n' +
          'WordPress REST API yêu cầu Application Password (dạng: xxxx xxxx xxxx xxxx xxxx xxxx).\n\n' +
          'Cách tạo: WP Admin → Users → Your Profile → Application Passwords → nhập tên và bấm Add New.\n\n' +
          'Bấm OK để thử tiếp, Cancel để quay lại sửa mật khẩu.'
        );
        if (!confirmed) return;
      }

      setIsPushingWp(true);
      
      const formData = new FormData();
      formData.append('wpUrl', wpUrl);
      formData.append('wpUsername', wpUsername);
      formData.append('wpAppPassword', actualPassword);
      formData.append('title', task.topic);
      formData.append('content', task.output4 || '');
      formData.append('focus_keyphrase', task.keyword || task.topic);
      
      uploadedImages.forEach((file) => {
        formData.append('images', file);
      });

      const res = await fetch('/api/wp/publish', {
        method: 'POST',
        body: formData
      });

      const data = await res.json();

      if (!res.ok) {
        const isAuthError = res.status === 401 || res.status === 403;
        const errorMsg = data.error || `HTTP ${res.status}: ${res.statusText}`;

        setWpError({
          title: isAuthError ? '🔐 Lỗi Xác Thực WordPress (401/403)' : `❌ Lỗi WordPress (${res.status})`,
          detail: isAuthError
            ? `Chi tiết lỗi: ${errorMsg}\n\n` +
              `─── NGUYÊN NHÂN PHỔ BIẾN ───\n` +
              `1. Đang dùng mật khẩu thường → Phải dùng Application Password\n` +
              `2. Username sai (phải là tên đăng nhập, KHÔNG phải email)\n` +
              `3. REST API bị chặn bởi plugin bảo mật (Wordfence, iThemes...)\n` +
              `4. Tài khoản không có quyền Author/Editor/Admin\n\n` +
              `─── CÁCH TẠO APPLICATION PASSWORD ───\n` +
              `WP Admin → Users → Your Profile\n` +
              `→ Kéo xuống mục "Application Passwords"\n` +
              `→ Nhập tên (VD: "SEO Tool") → Click "Add New Application Password"\n` +
              `→ Copy chuỗi xxxx xxxx xxxx xxxx xxxx xxxx vừa sinh ra\n` +
              `→ Dán vào ô "WP App Password" trong Settings của công cụ này`
            : `Chi tiết lỗi từ WordPress:\n${errorMsg}`,
          isAuth: isAuthError
        });
        return;
      }

      alert(`🎉 Đã đẩy thành công lên WordPress dưới dạng BẢN NHÁP (Draft)!\n\nLink chỉnh sửa: ${data.editUrl}`);
      
      if (onPublishSuccess && task.keyword && data.url) {
        onPublishSuccess(task.keyword, data.url);
      }
    } catch (e: any) {
      setWpError({
        title: '❌ Lỗi kết nối',
        detail: e.message,
        isAuth: false
      });
    } finally {
      setIsPushingWp(false);
    }
  };

  const handleCopy = (text: string, step: number) => {
    navigator.clipboard.writeText(text || '');
    if (step === 3) {
      setCopied3(true); setTimeout(() => setCopied3(false), 2000);
    } else if (step === 4) {
      setCopied4(true); setTimeout(() => setCopied4(false), 2000);
    } else {
      setCopied5(true); setTimeout(() => setCopied5(false), 2000);
    }
  };

  const handleExport = () => {
    const zip = new JSZip();
    
    const mdContent = `# ${task.topic}\n\n${task.output4 || 'Chưa có nội dung bài viết'}\n\n## Media Brief (Tham khảo)\n\n${task.output5 || ''}`;
    
    zip.file("bai-viet.md", mdContent);
    zip.file("media-brief.txt", task.output5 || '');

    zip.generateAsync({ type: "blob" })
    .then(function(content) {
      const safeTopic = task.topic ? task.topic.toString() : 'baiviet';
      const safeName = safeTopic
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-zA-Z0-9 \-]/g, "")
        .trim()
        .replace(/\s+/g, "-")
        .replace(/-+/g, "-")
        .replace(/^-|-$/g, "")
        .toLowerCase();
        
      const fileName = `SEO-${safeName || 'baiviet'}.zip`;
      
      const url = window.URL.createObjectURL(content);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      
      document.body.appendChild(link);
      link.click();
      
      setTimeout(() => {
        document.body.removeChild(link);
        window.URL.revokeObjectURL(url);
      }, 2000);
    });
  };

  return (
    <div className="fixed inset-0 bg-[#181c22]/60 flex items-center justify-center p-4 z-50 backdrop-blur-sm">
      <div className="bg-white rounded-2xl shadow-2xl p-6 w-full max-w-5xl h-[85vh] flex flex-col border border-[#e0e2ec]">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e0e2ec] pb-4 mb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-[#306277]/10 flex items-center justify-center text-[#306277]">
              <FileText className="w-6 h-6" />
            </div>
            <div>
              <h2 className="text-xl font-extrabold text-[#181c22]">Chi Tiết: {task.topic}</h2>
              <p className="text-xs font-semibold text-[#414753] mt-0.5">Đối tượng: {task.audience || 'Mặc định'}</p>
            </div>
          </div>
          
          <div className="flex flex-col gap-2 items-end">
            <div className="flex items-center gap-2">
              <span className="text-xs text-[#414753] font-bold">Tải ảnh lên (1.jpg, 2.jpg...):</span>
              <input 
                type="file" 
                multiple 
                accept="image/*"
                disabled={isCompressing}
                onChange={async (e) => {
                  const files = Array.from(e.target.files || []);
                  if (files.length === 0) return;
                  
                  setIsCompressing(true);
                  try {
                    const compressedFiles = await Promise.all(
                      files.map(f => compressImage(f))
                    );
                    setUploadedImages(compressedFiles);
                  } catch (error) {
                    console.error('Lỗi nén ảnh:', error);
                    alert('Đã xảy ra lỗi trong quá trình nén ảnh!');
                  } finally {
                    setIsCompressing(false);
                  }
                }}
                className={`text-xs block w-48 text-[#414753] file:mr-2 file:py-1 file:px-2 file:rounded-md file:border-0 file:text-xs file:font-semibold file:bg-[#306277]/10 file:text-[#306277] ${isCompressing ? 'opacity-50 cursor-not-allowed' : 'hover:file:bg-[#306277]/20 cursor-pointer'}`}
              />
              {isCompressing && <span className="text-xs text-[#934700] animate-pulse font-medium">Đang nén tự động...</span>}
              {!isCompressing && uploadedImages.length > 0 && <span className="text-xs text-emerald-600 font-bold">Đã sẵn sàng ({uploadedImages.length} ảnh)</span>}
            </div>
            <div className="flex gap-2">
              <button 
                onClick={handlePushToWordPress}
                disabled={isPushingWp || isCompressing || !task.output4}
                className={`flex items-center gap-2 px-4 py-2 rounded-lg font-bold text-sm transition-all ${isPushingWp || isCompressing ? 'bg-gray-300 text-gray-500 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700 text-white shadow-md shadow-emerald-600/20'}`}
              >
                {isPushingWp ? <span className="animate-spin inline-block">⌛</span> : <span>🚀</span>} 
                {isPushingWp ? 'Đang đẩy lên WP...' : 'Đẩy Lên WordPress'}
              </button>
              <button 
                onClick={handleExport}
                className="flex items-center gap-2 px-4 py-2 bg-[#306277] text-white rounded-lg font-bold text-sm hover:bg-[#4a7b91] transition-all shadow-md shadow-[#306277]/20"
              >
                <Download className="w-4 h-4" /> Export ZIP
              </button>
              <button onClick={onClose} className="p-2 bg-[#f2f3fd] text-[#414753] rounded-lg hover:bg-[#e0e2ec] transition-all">
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>
        </div>

        {/* WordPress Error Panel */}
        {wpError && (
          <div className={`mx-0 mb-3 rounded-xl border-2 p-4 ${wpError.isAuth ? 'bg-amber-50 border-amber-300' : 'bg-red-50 border-red-300'}`}>
            <div className="flex items-start justify-between gap-3">
              <div className="flex-1">
                <p className={`font-extrabold text-sm mb-2 ${wpError.isAuth ? 'text-amber-800' : 'text-red-800'}`}>{wpError.title}</p>
                <pre className={`text-xs whitespace-pre-wrap font-mono leading-relaxed ${wpError.isAuth ? 'text-amber-900' : 'text-red-900'}`}>{wpError.detail}</pre>
                {wpError.isAuth && (
                  <a
                    href={(() => { try { return new URL(JSON.parse(localStorage.getItem('vertex_config') || '{}').wpUrl || '').origin + '/wp-admin/profile.php#application-passwords-section'; } catch { return '#'; } })()}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white text-xs font-bold rounded-lg transition-all"
                  >
                    🔑 Mở trang tạo Application Password →
                  </a>
                )}
              </div>
              <button onClick={() => setWpError(null)} className="text-gray-400 hover:text-gray-700 text-lg leading-none">✕</button>
            </div>
          </div>
        )}

        {/* Content Tabs/Scrollable Sections */}
        <div className="flex-1 overflow-y-auto space-y-8 pr-2">
          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#306277] bg-[#306277]/10 px-3 py-1.5 rounded-lg inline-block">
                Bước 3: Văn bản đã tối ưu Yoast
              </h3>
              <button onClick={() => handleCopy(task.output3 || '', 3)} className="flex items-center gap-1.5 text-xs bg-white hover:bg-[#f2f3fd] px-3 py-1.5 rounded-lg text-[#306277] font-bold border border-[#c1c6d5] transition-all shadow-sm">
                {copied3 ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />} {copied3 ? 'Đã Copy' : 'Copy Text'}
              </button>
            </div>
            <div className="bg-[#fffcf9] p-5 rounded-xl border border-[#ffdcc7] whitespace-pre-wrap font-serif text-[#181c22] leading-relaxed max-h-80 overflow-y-auto shadow-inner text-base">
              {task.output3 || <span className="text-gray-400 italic">Đang chờ xử lý...</span>}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#306277] bg-[#306277]/10 px-3 py-1.5 rounded-lg inline-block">
                Bước 4: HTML Hoàn Chỉnh (Đăng Web)
              </h3>
              <button onClick={() => handleCopy(task.output4 || '', 4)} className="flex items-center gap-1.5 text-xs bg-white hover:bg-[#f2f3fd] px-3 py-1.5 rounded-lg text-[#306277] font-bold border border-[#c1c6d5] transition-all shadow-sm">
                {copied4 ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />} {copied4 ? 'Đã Copy' : 'Copy Nội Dung HTML'}
              </button>
            </div>
            <div className="bg-[#f2f3fd] p-5 rounded-xl border border-[#c1c6d5] whitespace-pre-wrap font-mono text-[#181c22] leading-relaxed max-h-80 overflow-y-auto shadow-inner text-sm">
              {task.output4 || <span className="text-gray-400 italic">Đang chờ xử lý...</span>}
            </div>
          </section>

          <section>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-sm font-black uppercase tracking-wider text-[#306277] bg-[#306277]/10 px-3 py-1.5 rounded-lg inline-block">
                Bước 5: Media Brief (Kịch Bản Ảnh)
              </h3>
              <button onClick={() => handleCopy(task.output5 || '', 5)} className="flex items-center gap-1.5 text-xs bg-white hover:bg-[#f2f3fd] px-3 py-1.5 rounded-lg text-[#306277] font-bold border border-[#c1c6d5] transition-all shadow-sm">
                {copied5 ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4" />} {copied5 ? 'Đã Copy' : 'Copy Prompt'}
              </button>
            </div>
            <div className="bg-[#fffbfa] p-5 rounded-xl border border-[#ffdad6] whitespace-pre-wrap font-mono text-sm text-[#93000a] leading-relaxed shadow-inner">
              {task.output5 || <span className="text-gray-400 italic">Đang chờ xử lý...</span>}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
