import { NextResponse } from 'next/server';
import { JWT } from 'google-auth-library';

async function fetchWithRetry(url: string, options: any, maxRetries = 3, delay = 2000) {
  for (let i = 0; i < maxRetries; i++) {
    try {
      const response = await fetch(url, options);
      
      // Nếu là lỗi 503 (Overloaded) hoặc 429 (Rate Limit), hãy thử lại sau một khoảng thời gian
      if (response.status === 503 || response.status === 429) {
        if (i < maxRetries - 1) {
          console.warn(`API Busy (${response.status}). Retrying in ${delay}ms... (Attempt ${i + 1}/${maxRetries})`);
          await new Promise(resolve => setTimeout(resolve, delay));
          continue;
        }
      }
      return response;
    } catch (err) {
      if (i < maxRetries - 1) {
        await new Promise(resolve => setTimeout(resolve, delay));
        continue;
      }
      throw err;
    }
  }
  return fetch(url, options); // Trả về kết quả cuối cùng
}

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { apiProvider, saJson, apiKey, region, model, systemPrompt, userPrompt, enableGoogleSearch, responseMimeType } = body;

    const payload = {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
      generationConfig: { 
        temperature: 0.7, 
        responseMimeType: responseMimeType || 'text/plain' 
      },
    };

    let apiUrl = '';
    let headers: Record<string, string> = { 'Content-Type': 'application/json' };

    if (apiProvider === 'aistudio') {
      if (!apiKey) {
        return NextResponse.json({ error: 'Missing AI Studio API Key' }, { status: 400 });
      }
      apiUrl = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${apiKey}`;
      if (enableGoogleSearch) {
        (payload as any).tools = [{ googleSearch: {} }];
      }
    } else {
      // Vertex AI
      if (!saJson) {
        return NextResponse.json({ error: 'Missing Service Account JSON' }, { status: 400 });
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

      const tokenResponse = await client.getAccessToken();
      const token = tokenResponse.token;

      if (!token) {
        return NextResponse.json({ error: 'Failed to generate access token' }, { status: 500 });
      }

      apiUrl = `https://${region}-aiplatform.googleapis.com/v1/projects/${project_id}/locations/${region}/publishers/google/models/${model}:generateContent`;
      headers['Authorization'] = `Bearer ${token}`;

      if (enableGoogleSearch) {
        (payload as any).tools = [{ googleSearch: {} }];
      }
    }

    const response = await fetchWithRetry(apiUrl, {
      method: 'POST',
      headers,
      body: JSON.stringify(payload)
    });

    if (!response.ok) {
      const errText = await response.text();
      return NextResponse.json({ error: `API Error: ${response.status} - ${errText}` }, { status: response.status });
    }

    const data = await response.json();
    if (!data.candidates || !data.candidates[0].content) {
      return NextResponse.json({ error: 'Invalid response from API' }, { status: 500 });
    }

    const generatedText = data.candidates[0].content.parts[0].text;

    return NextResponse.json({ text: generatedText });
  } catch (error: unknown) {
    console.error('API Error:', error);
    return NextResponse.json({ error: (error as Error).message || 'Internal Server Error' }, { status: 500 });
  }
}
