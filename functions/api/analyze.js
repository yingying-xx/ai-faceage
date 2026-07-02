export async function onRequestPost(context) {
  const { request, env } = context;

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  try {
    const body = await request.json();
    const { imageBase64, realAge } = body;

    if (!imageBase64) {
      return new Response(JSON.stringify({ success: false, error: "缺少图片" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // 生成图片 hash 作为缓存 key
    const imgHash = await hashImage(imageBase64);
    const cacheKey = `analyze_${imgHash}_${realAge || 0}`;

    // 查缓存
    if (env.USER_DATA) {
      const cached = await env.USER_DATA.get(cacheKey);
      if (cached) {
        return new Response(cached, {
          status: 200,
          headers: { "Content-Type": "application/json", ...corsHeaders },
        });
      }
    }

    const prompt = `你是一位专业但说话风格亲切俏皮的肌肤分析师。请仔细观察这张人脸照片，完成以下分析。

用户真实年龄：${realAge || "未知"}岁

请严格按以下 JSON 格式回复，不要输出其他内容：
{
  "skinAge": 数字,
  "totalScore": 数字(0-100分),
  "summary": "一句话总结，俏皮风格",
  "dimensions": [
    {"name": "年轻度", "score": 0-10, "detail": "一句话"},
    {"name": "光滑度", "score": 0-10, "detail": "一句话"},
    {"name": "紧致度", "score": 0-10, "detail": "一句话"},
    {"name": "匀净度", "score": 0-10, "detail": "一句话"},
    {"name": "健康度", "score": 0-10, "detail": "一句话"}
  ],
  "areas": [
    {"name": "眼周", "status": "good/warn/bad", "level": "无/轻度/中度/重度", "detail": "两句话详细分析+护理建议"},
    {"name": "毛孔", "status": "good/warn/bad", "level": "无/轻度/中度/重度", "detail": "两句话详细分析+护理建议"},
    {"name": "法令纹", "status": "good/warn/bad", "level": "无/轻度/中度/重度", "detail": "两句话详细分析+护理建议"},
    {"name": "肤色", "status": "good/warn/bad", "level": "无/轻度/中度/重度", "detail": "两句话详细分析+护理建议"},
    {"name": "出油", "status": "good/warn/bad", "level": "无/轻度/中度/重度", "detail": "两句话详细分析+护理建议"}
  ]
}

点评要求：
- 语气亲切可爱，像闺蜜聊天，可以用emoji和颜文字
- 但要有专业依据，不能乱说
- detail里除了分析还要给出具体护理/改善建议
- 如果用户年轻且状态好，多夸；如果有问题，委婉但诚实地指出`;

    const arkResponse = await fetch("https://ark.cn-beijing.volces.com/api/v3/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer ark-e45906df-09d6-4194-97fd-09ccc4bcce07-f9897",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "doubao-1-5-vision-pro-32k-250115",
        messages: [
          {
            role: "user",
            content: [
              {
                type: "image_url",
                image_url: {
                  url: imageBase64.startsWith("data:") ? imageBase64 : `data:image/jpeg;base64,${imageBase64}`,
                },
              },
              {
                type: "text",
                text: prompt,
              },
            ],
          },
        ],
        temperature: 0.7,
        max_tokens: 1000,
      }),
    });

    if (!arkResponse.ok) {
      const errText = await arkResponse.text();
      console.error("ARK Vision API error:", arkResponse.status, errText);
      return new Response(JSON.stringify({
        success: false,
        error: `API请求失败: ${arkResponse.status}`,
        detail: errText,
      }), {
        status: 502,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const result = await arkResponse.json();
    const content = result.choices?.[0]?.message?.content || "";

    // 尝试解析 JSON
    let analysis = null;
    try {
      // 去除可能的 markdown 包裹
      const jsonStr = content.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
      analysis = JSON.parse(jsonStr);
    } catch {
      // 如果解析失败，尝试提取 JSON 部分
      const match = content.match(/\{[\s\S]*\}/);
      if (match) {
        try { analysis = JSON.parse(match[0]); } catch {}
      }
    }

    if (!analysis) {
      return new Response(JSON.stringify({
        success: false,
        error: "分析结果解析失败",
        raw: content,
      }), {
        status: 500,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    const responseBody = JSON.stringify({ success: true, ...analysis });

    // 写缓存
    if (env.USER_DATA) {
      await env.USER_DATA.put(cacheKey, responseBody, { expirationTtl: 86400 * 7 });
    }

    return new Response(responseBody, {
      status: 200,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });

  } catch (err) {
    console.error("Analyze error:", err);
    return new Response(JSON.stringify({ success: false, error: err.message }), {
      status: 500,
      headers: { "Content-Type": "application/json", ...corsHeaders },
    });
  }
}

export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}

async function hashImage(base64Str) {
  // 取 base64 前 2000 字符 + 长度生成稳定 hash
  const sample = base64Str.slice(0, 2000) + "_" + base64Str.length;
  const data = new TextEncoder().encode(sample);
  const buf = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, "0")).join("").slice(0, 16);
}
