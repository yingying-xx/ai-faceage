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

    // 尝试方案1: gpt-4o-all (多数中转支持图像生成)
    let resultImage = await tryGenerateChat(imgData, prompt, "gpt-4o-all");
    
    // 尝试方案2: gpt-4o-image
    if (!resultImage) {
      resultImage = await tryGenerateChat(imgData, prompt, "gpt-4o-image");
    }

    // 尝试方案3: gpt-4o + modalities
    if (!resultImage) {
      resultImage = await tryGenerateChat(imgData, prompt, "gpt-4o", true);
    }

    if (!resultImage) {
      return jsonRes({ success: false, error: "no_image", detail: "所有模型均未返回图片" }, 502);
    }

    return jsonRes({ success: true, image: resultImage });

  } catch (err) {
    return jsonRes({ success: false, error: err.message }, 500);
  }
}

async function tryGenerateChat(imgData, prompt, model, useModalities = false) {
  try {
    const reqBody = {
      model,
      messages: [
        {
          role: "user",
          content: [
            { type: "image_url", image_url: { url: imgData } },
            { type: "text", text: prompt }
          ]
        }
      ],
      max_tokens: 4096,
    };
    if (useModalities) {
      reqBody.modalities = ["text", "image"];
    }

    const res = await fetch(`${API_BASE}/chat/completions`, {
      method: "POST",
      headers: {
        "Authorization": `Bearer ${API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify(reqBody),
    });

    if (!res.ok) return null;

    const data = await res.json();
    return extractImage(data);
  } catch {
    return null;
  }
}

function extractImage(data) {
  const msg = data.choices?.[0]?.message;
  if (!msg) return null;

  const content = msg.content;

  // 情况1: content 是数组 (GPT-4o 图像生成新格式)
  if (Array.isArray(content)) {
    for (const block of content) {
      // {type: "image_url", image_url: {url: "data:image/png;base64,..."}}
      if (block.type === "image_url" && block.image_url?.url) {
        return block.image_url.url;
      }
      // {type: "image", image: {url: "..."}}
      if (block.type === "image" && block.image?.url) {
        return block.image.url;
      }
      // {type: "image", url: "..."}
      if (block.type === "image" && block.url) {
        return block.url;
      }
      // {type: "image_url", url: "..."}
      if (block.type === "image_url" && block.url) {
        return block.url;
      }
      // base64 直接在 block 上
      if (block.type === "image" && block.b64_json) {
        return `data:image/png;base64,${block.b64_json}`;
      }
    }
    // 从数组的 text 块中提取 URL
    for (const block of content) {
      if (block.type === "text" && block.text) {
        const img = extractFromText(block.text);
        if (img) return img;
      }
    }
    return null;
  }

  // 情况2: content 是字符串
  if (typeof content === "string") {
    return extractFromText(content);
  }

  // 情况3: message 上直接有 image 字段
  if (msg.image) return msg.image;

  return null;
}

function extractFromText(text) {
  if (!text) return null;
  // markdown 图片 URL
  const urlMatch = text.match(/!\[.*?\]\((https?:\/\/[^)]+)\)/) || text.match(/(https?:\/\/[^\s"'<>]+\.(?:png|jpg|jpeg|webp)[^\s"'<>]*)/i);
  if (urlMatch) return urlMatch[1];
  // base64
  if (text.includes("data:image")) {
    const b64Match = text.match(/(data:image\/[^;]+;base64,[A-Za-z0-9+/=]+)/);
    if (b64Match) return b64Match[1];
  }
  return null;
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
