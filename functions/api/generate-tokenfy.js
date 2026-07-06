const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

const API_KEY = "sk-lWZAUuJThLNdiSgoHDMXpCiNYusOTbD2i9vmpWaAtjEmGozy";
const API_BASE = "https://TokenFy.net/v1";

export async function onRequestPost(context) {
  const { request } = context;
  const body = await request.json();
  const { imageBase64, realAge, detectedAge } = body;

  if (!imageBase64) {
    return jsonRes({ success: false, error: "缺少图片" }, 400);
  }

  const ageDiff = (detectedAge || 30) - (realAge || 25);
  const years = Math.min(ageDiff + 2, 10);

  const prompt = `基于这张人脸照片，生成一张高清医美术前术后对比图。左右双栏并排布局：

左侧「术前分析」：保留原照片面部特征，用红色标注线标注问题区域（鼻梁低、轮廓钝、眼袋、法令纹、肤色暗沉等），标注文字用中文。

右侧「术后效果」：同一人物同一角度，但呈现医美优化后效果——鼻梁更挺、轮廓更清晰、皮肤更透亮、眼周更年轻、法令纹淡化，整体年轻${years}岁。

要求：真实高清摄影风格，不要漫画/插画风，不要过度磨皮，保留自然皮肤纹理，前后差异明显但真实可信。背景简洁干净。`;

  try {
    const imgData = imageBase64.startsWith("data:") ? imageBase64 : `data:image/jpeg;base64,${imageBase64}`;
    const models = ["gpt-4o-all", "gpt-4o-image", "dall-e-3", "gpt-4o"];
    let resultImage = null;
    let lastError = "";

    for (const model of models) {
      const res = await tryGen(imgData, prompt, model);
      if (res.image) { resultImage = res.image; break; }
      if (res.error) lastError = res.error;
    }

    if (!resultImage) {
      return jsonRes({ success: false, error: "no_image", detail: lastError }, 502);
    }
    return jsonRes({ success: true, image: resultImage });
  } catch (err) {
    return jsonRes({ success: false, error: err.message }, 500);
  }
}

async function tryGen(imgData, prompt, model) {
  try {
    const res = await fetch(`${API_BASE}/chat/completions`, {
      method: "POST",
      headers: { "Authorization": `Bearer ${API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model,
        messages: [{ role: "user", content: [
          { type: "image_url", image_url: { url: imgData } },
          { type: "text", text: prompt }
        ]}],
        max_tokens: 4096,
      }),
    });
    if (!res.ok) {
      const err = await res.text();
      return { image: null, error: `${model}:${res.status} ${err.slice(0, 80)}` };
    }
    const data = await res.json();
    const img = extractImg(data);
    return { image: img, error: img ? null : `${model}:no_img` };
  } catch (e) {
    return { image: null, error: `${model}:${e.message}` };
  }
}

function extractImg(data) {
  const msg = data.choices?.[0]?.message;
  if (!msg) return null;
  const c = msg.content;
  if (Array.isArray(c)) {
    for (const b of c) {
      if (b.type === "image_url" && b.image_url?.url) return b.image_url.url;
      if (b.type === "image" && b.image?.url) return b.image.url;
      if (b.type === "image" && b.url) return b.url;
      if (b.type === "image" && b.b64_json) return `data:image/png;base64,${b.b64_json}`;
    }
    for (const b of c) {
      if (b.type === "text" && b.text) { const r = fromText(b.text); if (r) return r; }
    }
  }
  if (typeof c === "string") return fromText(c);
  if (msg.image) return msg.image;
  return null;
}

function fromText(t) {
  if (!t) return null;
  const m = t.match(/!\[.*?\]\((https?:\/\/[^)]+)\)/) || t.match(/(https?:\/\/[^\s"'<>]+\.(?:png|jpg|jpeg|webp)[^\s"'<>]*)/i);
  if (m) return m[1];
  if (t.includes("data:image")) { const b = t.match(/(data:image\/[^;]+;base64,[A-Za-z0-9+/=]+)/); if (b) return b[1]; }
  return null;
}

export async function onRequestOptions() {
  return new Response(null, { headers: corsHeaders });
}

function jsonRes(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...corsHeaders } });
}
