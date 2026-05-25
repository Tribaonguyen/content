import { NextResponse } from 'next/server';
import { JWT } from 'google-auth-library';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { apiProvider, apiKey, saJson, region } = body;

    let availableModels: { id: string, name: string }[] = [];

    if (apiProvider === 'aistudio') {
      if (!apiKey) {
        return NextResponse.json({ error: 'Missing AI Studio API Key' }, { status: 400 });
      }
      const apiUrl = `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`;
      const response = await fetch(apiUrl);
      if (!response.ok) {
        return NextResponse.json({ error: 'Failed to fetch models from AI Studio' }, { status: response.status });
      }
      const data = await response.json();
      
      if (data.models) {
        availableModels = data.models
          .filter((m: any) => m.supportedGenerationMethods?.includes('generateContent'))
          .map((m: any) => ({
            id: m.name.replace('models/', ''),
            name: m.displayName || m.name.replace('models/', '')
          }));
      }
    } else {
      // Vertex AI: Lấy danh sách các model từ Google Publisher
      if (!saJson || !region) {
        return NextResponse.json({ error: 'Missing Service Account JSON or Region' }, { status: 400 });
      }

      let sa;
      try {
        let saJsonStr = saJson;
        if (typeof saJsonStr === 'string') {
          saJsonStr = saJsonStr.replace(/```json/gi, '').replace(/```/g, '').trim();
          sa = JSON.parse(saJsonStr);
        } else {
          sa = saJson;
        }
      } catch (e) {
        return NextResponse.json({ error: 'Invalid Service Account JSON format. Please ensure it is a valid JSON string without extra text.' }, { status: 400 });
      }
      
      const { client_email, private_key, project_id } = sa;

      const formattedPrivateKey = private_key ? private_key.replace(/\\n/g, '\n') : '';

      const client = new JWT({
        email: client_email,
        key: formattedPrivateKey,
        scopes: ['https://www.googleapis.com/auth/cloud-platform'],
      });

      let tokenResponse;
      try {
        tokenResponse = await client.getAccessToken();
      } catch (tokenErr: any) {
        return NextResponse.json({ error: `Không thể xác thực Service Account: ${tokenErr.message}. Vui lòng kiểm tra lại JSON và đảm bảo tài khoản có quyền Vertex AI.` }, { status: 401 });
      }
      
      const token = tokenResponse.token;

      if (!token) {
        return NextResponse.json({ error: 'Không lấy được Access Token từ Service Account. Kiểm tra lại file JSON và quyền hạn của tài khoản.' }, { status: 500 });
      }

      // Xác thực token bằng cách kiểm tra project
      const testUrl = `https://${region}-aiplatform.googleapis.com/v1/projects/${project_id}/locations/${region}/publishers/google/models/gemini-1.5-flash-002`;
      const testRes = await fetch(testUrl, {
        headers: { 'Authorization': `Bearer ${token}` }
      });

      if (!testRes.ok && testRes.status === 403) {
        return NextResponse.json({ error: 'Tài khoản Service Account không có quyền truy cập Vertex AI. Vui lòng cấp role "Vertex AI User" trong Google Cloud IAM.' }, { status: 403 });
      }

      // Trả về danh sách model Vertex AI với tên ID chính xác
      availableModels = [
        { id: 'gemini-2.5-pro', name: '✨ Gemini 2.5 Pro (Khuyến nghị)' },
        { id: 'gemini-2.5-flash', name: '✨ Gemini 2.5 Flash (Nhanh & Rẻ)' },
        { id: 'gemini-2.5-flash-lite', name: 'Gemini 2.5 Flash Lite (Siêu nhanh)' },
        { id: 'gemini-2.0-flash', name: 'Gemini 2.0 Flash' },
        { id: 'gemini-2.0-flash-lite', name: 'Gemini 2.0 Flash Lite' },
        { id: 'gemini-1.5-pro', name: 'Gemini 1.5 Pro' },
        { id: 'gemini-1.5-flash', name: 'Gemini 1.5 Flash' },
      ];
    }

    return NextResponse.json({ models: availableModels });
  } catch (error: unknown) {
    console.error('Fetch Models Error:', error);
    return NextResponse.json({ error: (error as Error).message || 'Internal Server Error' }, { status: 500 });
  }
}
