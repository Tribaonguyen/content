import { NextResponse } from 'next/server';

export async function POST(req: Request) {
  try {
    const { wpUrl, wpUsername, wpAppPassword } = await req.json();

    if (!wpUrl || !wpUsername || !wpAppPassword) {
      return NextResponse.json({ error: 'Thiếu thông tin' }, { status: 400 });
    }

    let baseUrl = wpUrl.trim().replace(/\/$/, '');
    if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
      baseUrl = `https://${baseUrl}`;
    }

    const credentials = Buffer.from(`${wpUsername}:${wpAppPassword}`).toString('base64');
    const authHeader = `Basic ${credentials}`;

    const results: Record<string, any> = {};

    // BƯỚC 1: Kiểm tra REST API có hoạt động không (không cần auth)
    try {
      const pingRes = await fetch(`${baseUrl}/wp-json/wp/v2`, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
        redirect: 'manual', // Để bắt lỗi sai URL (dẫn đến redirect)
        signal: AbortSignal.timeout(8000)
      });
      
      if (pingRes.status >= 300 && pingRes.status < 400) {
        const location = pingRes.headers.get('location');
        results.step1_rest_reachable = {
          ok: false,
          status: pingRes.status,
          message: `❌ Bị chuyển hướng (Redirect ${pingRes.status})`,
          diagnosis: `URL của bạn bị chuyển hướng đến: ${location}. \nKhi bị chuyển hướng, header xác thực sẽ bị xóa mất! Vui lòng copy chính xác URL MỚI này dán vào ô WP URL trong Cấu hình.`
        };
        return NextResponse.json({ results }); // Dừng luôn nếu bị redirect
      }

      results.step1_rest_reachable = {
        ok: pingRes.ok,
        status: pingRes.status,
        message: pingRes.ok ? '✅ REST API hoạt động bình thường' : `❌ REST API lỗi ${pingRes.status}`
      };
    } catch (e: any) {
      results.step1_rest_reachable = {
        ok: false,
        message: `❌ Không thể kết nối: ${e.message}`
      };
      return NextResponse.json({ results });
    }

    // BƯỚC 2: Kiểm tra xác thực - gọi /wp-json/wp/v2/users/me
    try {
      const meRes = await fetch(`${baseUrl}/wp-json/wp/v2/users/me?context=edit`, {
        method: 'GET',
        headers: {
          'Authorization': authHeader,
          'Content-Type': 'application/json'
        },
        signal: AbortSignal.timeout(8000)
      });

      const meData = await meRes.json();

      if (!meRes.ok) {
        const isApacheIssue = meRes.status === 401;
        results.step2_auth = {
          ok: false,
          status: meRes.status,
          message: `❌ Xác thực thất bại (${meRes.status}): ${meData.message || meRes.statusText}`,
          raw_error: meData,
          diagnosis: meRes.status === 401
            ? '→ Apache/hosting đang XÓA Authorization header trước khi WordPress nhận được. Đây là nguyên nhân gần như chắc chắn.'
            : meRes.status === 403
            ? '→ Tài khoản không có quyền, hoặc Application Passwords bị tắt, hoặc có plugin chặn'
            : '→ Lỗi khác từ server',
          htaccess_fix: isApacheIssue ? `# Thêm đoạn này lên đầu file .htaccess WordPress (trước dòng # BEGIN WordPress)\n# Fix Apache/LiteSpeed stripping Authorization header\n<IfModule mod_rewrite.c>\nRewriteEngine On\nRewriteCond %{HTTP:Authorization} ^(.*)\nRewriteRule ^(.*) - [E=HTTP_AUTHORIZATION:%1]\nSetEnvIf Authorization "(.*)" HTTP_AUTHORIZATION=$1\n</IfModule>\nCGIPassAuth On` : null
        };
      } else {
        const caps = meData.capabilities || {};
        const canPublish = !!(caps['publish_posts'] || caps['administrator'] || caps['editor']);
        const userRoles = meData.roles || [];

        results.step2_auth = {
          ok: true,
          message: `✅ Xác thực THÀNH CÔNG`,
          user_id: meData.id,
          username: meData.slug,
          display_name: meData.name,
          email: meData.email,
          roles: userRoles,
          can_publish_posts: canPublish,
          publish_warning: !canPublish
            ? `⚠️ User "${meData.slug}" không có quyền "publish_posts". Vai trò hiện tại: ${userRoles.join(', ')}. Cần nâng lên Author, Editor hoặc Administrator.`
            : null
        };
      }
    } catch (e: any) {
      results.step2_auth = {
        ok: false,
        message: `❌ Lỗi khi gọi /users/me: ${e.message}`
      };
    }

    // BƯỚC 3: Nếu auth OK, thử tạo post test (title chỉ để kiểm tra quyền, sẽ xóa ngay)
    if (results.step2_auth?.ok) {
      try {
        const testRes = await fetch(`${baseUrl}/wp-json/wp/v2/posts`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': authHeader
          },
          body: JSON.stringify({
            title: '[TEST - XÓA NGAY] SEO Tool Connection Test',
            content: 'Test post - please delete',
            status: 'draft'
          }),
          signal: AbortSignal.timeout(10000)
        });

        const testData = await testRes.json();

        if (testRes.ok) {
          results.step3_create_post = {
            ok: true,
            message: `✅ Tạo bài viết THÀNH CÔNG! Post ID: ${testData.id}`,
            post_id: testData.id,
            edit_url: `${baseUrl}/wp-admin/post.php?post=${testData.id}&action=edit`,
            note: '⚠️ Một bài nháp test đã được tạo - vui lòng vào WP Admin xóa nó đi'
          };
        } else {
          results.step3_create_post = {
            ok: false,
            status: testRes.status,
            message: `❌ Tạo bài thất bại (${testRes.status}): ${testData.message || testRes.statusText}`,
            raw_error: testData
          };
        }
      } catch (e: any) {
        results.step3_create_post = {
          ok: false,
          message: `❌ Lỗi khi tạo bài test: ${e.message}`
        };
      }
    }

    return NextResponse.json({ results, baseUrl });
  } catch (error: unknown) {
    return NextResponse.json({ error: (error as Error).message }, { status: 500 });
  }
}
