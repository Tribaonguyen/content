import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const formData = await req.formData();
    const wpUrl = formData.get('wpUrl') as string;
    const wpUsername = formData.get('wpUsername') as string;
    // Chấp nhận cả wpAppPassword và wpPassword cho tính tương thích cao nhất
    const wpAppPassword = (formData.get('wpAppPassword') || formData.get('wpPassword')) as string;
    const title = formData.get('title') as string;
    let content = formData.get('content') as string;
    const focus_keyphrase = (formData.get('focus_keyphrase') || formData.get('seoKeyword') || '') as string;

    if (!wpUrl || !wpUsername || !wpAppPassword) {
      return NextResponse.json({ error: 'Missing WordPress configuration (URL, Username or Password)' }, { status: 400 });
    }

    // Xử lý URL (bỏ trailing slash, thêm https:// nếu thiếu)
    let baseUrl = wpUrl.trim().replace(/\/$/, '');
    if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
      baseUrl = `https://${baseUrl}`;
    }

    const postsApiUrl = `${baseUrl}/wp-json/wp/v2/posts`;
    const mediaApiUrl = `${baseUrl}/wp-json/wp/v2/media`;

    // Trích xuất meta description từ phần mô tả của bài viết (bước 4) nếu có
    let metaDescription = '';
    const descMatch = content.match(/Meta Description.*?:\s*(.*)/i) || content.match(/- Meta Description: (.*)/i) || content.match(/📝 Meta Description \([^)]+\):\s*(.*)/i);
    if (descMatch && descMatch[1]) {
      metaDescription = descMatch[1].trim();
    } else {
      // Fallback: Lấy 150 ký tự đầu tiên của nội dung bài viết
      const plainText = content.replace(/<[^>]*>/g, '').trim();
      metaDescription = plainText.substring(0, 150) + '...';
    }

    let cleanContent = content;

    // Thông tin xác thực Basic Auth cho WordPress REST API
    const credentials = Buffer.from(`${wpUsername}:${wpAppPassword}`).toString('base64');
    const authHeader = `Basic ${credentials}`;

    // Lấy danh sách tệp ảnh từ formData gửi lên
    const images: File[] = [];
    for (const [key, value] of formData.entries()) {
      if (key === 'images' && value instanceof File) {
        images.push(value);
      }
    }

    // 1. TẢI ẢNH LÊN WORDPRESS VÀ THAY THẾ TRONG NỘI DUNG HTML
    if (images.length > 0) {
      for (const file of images) {
        const mediaFormData = new FormData();
        mediaFormData.append('file', file);
        
        // Trích xuất Alt text và Caption từ HTML để gán cho ảnh (tìm trong block ảnh tương ứng)
        let altText = focus_keyphrase || title;
        let captionText = '';
        
        const parts = cleanContent.split('<div ');
        for (let i = 0; i < parts.length; i++) {
          if (parts[i].includes('class="ai-image-placeholder"') && parts[i].toLowerCase().includes(`src="${file.name.toLowerCase()}"`)) {
            const altMatch = parts[i].match(/alt="([^"]+)"/i);
            if (altMatch) altText = altMatch[1];
            
            const capMatch = parts[i].match(/<figcaption>([\s\S]*?)<\/figcaption>/i);
            if (capMatch) captionText = capMatch[1].replace(/<\/?i>/g, '').trim();
            break;
          }
        }

        const uploadRes = await fetch(mediaApiUrl, {
          method: 'POST',
          headers: {
            'Authorization': authHeader,
          },
          body: mediaFormData
        });

        if (uploadRes.ok) {
          const mediaData = await uploadRes.json();
          const uploadedUrl = mediaData.source_url;

          // Cập nhật Alt text, Title, Caption cho Media item vừa upload để chuẩn SEO trên WP
          await fetch(`${mediaApiUrl}/${mediaData.id}`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': authHeader,
            },
            body: JSON.stringify({
              alt_text: altText,
              title: altText,
              caption: captionText,
              description: captionText
            })
          });

          // Thay thế khung placeholder ảnh trong nội dung HTML bằng thẻ figure và img thực tế
          let replaced = false;
          for (let i = 0; i < parts.length; i++) {
            if (parts[i].match(/class=['"]?ai-image-placeholder['"]?/i) && parts[i].toLowerCase().includes(file.name.toLowerCase())) {
              const closingIndex = parts[i].toLowerCase().indexOf('</div>');
              if (closingIndex !== -1) {
                const remainder = parts[i].substring(closingIndex + 6); // +6 cho '</div>'
                parts[i] = `class="ai-image-replaced" style="display:none;"></div>\n<figure style="margin: 20px 0; text-align: center;"><img src="${uploadedUrl}" alt="${altText}" style="max-width: 100%; height: auto; border-radius: 8px;" />${captionText ? `<figcaption style="font-style: italic; color: #666; margin-top: 8px;">${captionText}</figcaption>` : ''}</figure>` + remainder;
                replaced = true;
              }
            }
          }
          cleanContent = parts.join('<div ');

          // Phương án dự phòng (Fallback): Nếu không tìm thấy div placeholder chuẩn, ghi đè trực tiếp thẻ <img> chứa file name
          if (!replaced) {
             cleanContent = cleanContent.replace(
              new RegExp(`<img[^>]*src=["']?${file.name.replace(/\./g, '\\.')}["']?[^>]*>`, 'gi'), 
              `<figure style="margin: 20px 0; text-align: center;"><img src="${uploadedUrl}" alt="${altText}" style="max-width: 100%; height: auto; border-radius: 8px;" />${captionText ? `<figcaption style="font-style: italic; color: #666; margin-top: 8px;">${captionText}</figcaption>` : ''}</figure>`
            );
          }
        } else {
          console.error(`Tải ảnh thất bại ${file.name}:`, await uploadRes.text());
        }
      }
    }

    // 2. ĐĂNG BÀI VIẾT LÊN WORDPRESS
    const wpPayload: any = {
      title: title,
      content: cleanContent,
      status: 'draft', // Lưu ở dạng nháp
    };

    // Thiết lập siêu dữ liệu cho Rank Math SEO Pro (và Yoast SEO để tương thích tối đa)
    wpPayload.meta = {
      rank_math_title: title,
      rank_math_description: metaDescription,
      rank_math_focus_keyword: focus_keyphrase,
      rank_math_robots: ["index", "follow"],
      _yoast_wpseo_focuskw: focus_keyphrase,
      _yoast_wpseo_metadesc: metaDescription
    };

    const response = await fetch(postsApiUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': authHeader
      },
      body: JSON.stringify(wpPayload)
    });

    const data = await response.json();

    if (!response.ok) {
      return NextResponse.json({ 
        error: `WordPress API Error: ${data.message || response.statusText}` 
      }, { status: response.status });
    }

    // Đường dẫn trực tiếp đến trang soạn thảo bài viết trong Admin WordPress
    const editUrl = `${baseUrl}/wp-admin/post.php?post=${data.id}&action=edit`;
    const liveUrl = data.link; // Permalink thật của bài viết nháp

    return NextResponse.json({ success: true, id: data.id, editUrl, url: liveUrl });
  } catch (error: unknown) {
    console.error('WP API Error:', error);
    return NextResponse.json({ error: (error as Error).message || 'Internal Server Error' }, { status: 500 });
  }
}
