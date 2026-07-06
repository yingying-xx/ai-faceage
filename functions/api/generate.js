const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const API_BASE = "https://TokenFy.net/v1";
const API_KEY = "sk-lWZAUuJThLNdiSgoHDMXpCiNYusOTbD2i9vmpWaAtjEmGozy";

export async function onRequestPost(context) {
  const { request } = context;
  const body = await request.json();
  const { imageBase64, realAge, detectedAge } = body;

  if (!imageBase64) {
    return jsonRes({ success: false, error: "缺少图片" }, 400);
  }

  const ageDiff = (detectedAge || 30) - (realAge || 25);
  const years = Math.min(ageDiff + 2, 10);

  // 短 prompt，加速生成
  const prompt = `Before-after beauty comparison. Left: face with red skin issue annotations. Right: same face ${years} years younger, glowing skin. Realistic photo, side by side.`;

  const controller = new AbortController();
  // 95s：略短于 TokenFy Cloudflare 边缘 100s 超时，让服务端有机会先返回真实结果
  const tid = setTimeout(() => controller.abort(), 95000);

  try {
    const res = await fetch(`${API_BASE}/images/generations`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "gpt-image-1",
        prompt,
        n: 1,
        size: "512x512",   // 更小尺寸，显著加速
        quality: "low",
      }),
      signal: controller.signal,
    });

    clearTimeout(tid);

    if (!res.ok) {
      const t = await res.text();
      return jsonRes({ success: false, error: `API:${res.status}`, detail: t.slice(0, 200) }, 502);
    }

    const data = await res.json();
    const item = data.data?.[0];
    if (item?.url) return jsonRes({ success: true, image: item.url });
    if (item?.b64_json) return jsonRes({ success: true, image: `data:image/png;base64,${item.b64_json}` });
    return jsonRes({ success: false, error: "empty", raw: JSON.stringify(data).slice(0, 200) }, 502);
  } catch (e) {
    clearTimeout(tid);
    if (e.name === "AbortError") {
      return jsonRes({ success: false, error: "timeout_95s" }, 504);
    }
    return jsonRes({ success: false, error: e.message }, 500);
  }
}

// 调试端点：GET /api/generate 直接快速探测 TokenFy 是否可达
export async function onRequestGet() {
  const t0 = Date.now();
  try {
    const controller = new AbortController();
    const tid = setTimeout(() => controller.abort(), 95000);
    const res = await fetch(`${API_BASE}/images/generations`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ model: "gpt-image-1", prompt: "sunset", n: 1, size: "512x512", quality: "low" }),
      signal: controller.signal,
    });
    clearTimeout(tid);
    const elapsed = Date.now() - t0;
    const text = await res.text();
    return jsonRes({ status: res.status, elapsed_ms: elapsed, body_preview: text.slice(0, 200) });
  } catch (e) {
    return jsonRes({ error: e.name === "AbortError" ? "timeout_95s" : e.message, elapsed_ms: Date.now() - t0 });
  }
}

export async function onRequestOptions() {
  return new Response(null, { headers: corsHeaders });
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json", ...corsHeaders },
  });
}
