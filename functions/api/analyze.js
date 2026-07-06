export async function onRequestPost(context) {
  const { request, env } = context;

  const corsHeaders = {
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
  };

  try {
    const body = await request.json();
    const { imageBase64 } = body;
    const mode = body.mode || "full"; // "age" | "detail" | "full"

    if (!imageBase64) {
      return new Response(JSON.stringify({ success: false, error: "缺少图片" }), {
        status: 400,
        headers: { "Content-Type": "application/json", ...corsHeaders },
      });
    }

    // 生成图片 hash 作为缓存 key（不同 mode 分开缓存）
    const imgHash = await hashImage(imageBase64);
    const cacheKey = `analyze_${mode}_${imgHash}`;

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

    let prompt;
    let maxTokens;
    if (mode === "age") {
      // 极短 prompt，快速返回颜龄
      prompt = `基于照片面部特征客观判断颜龄（不知道真实年龄，不向任何方向偏斜，16-70 岁范围）。仅输出 JSON：
{"skinAge":数字,"totalScore":0-100,"summary":"一句话总结，俴皮风格，不提真实年龄"}`;
      maxTokens = 200;
    } else if (mode === "detail") {
      // 仅详细分析，不输出颜龄与推荐
      prompt = `基于照片给出肌肤五维评分和 5 部位问题分析。仅输出 JSON：
{"dimensions":[
{"name":"年轻度","score":0-10,"detail":"一句话"},
{"name":"光滑度","score":0-10,"detail":"一句话"},
{"name":"紧致度","score":0-10,"detail":"一句话"},
{"name":"匀净度","score":0-10,"detail":"一句话"},
{"name":"健康度","score":0-10,"detail":"一句话"}
],"areas":[
{"name":"眼周","status":"good/warn/bad","level":"无/轻度/中度/重度","detail":"一句分析加一句建议"},
{"name":"毛孔","status":"good/warn/bad","level":"无/轻度/中度/重度","detail":"一句分析加一句建议"},
{"name":"法令纹","status":"good/warn/bad","level":"无/轻度/中度/重度","detail":"一句分析加一句建议"},
{"name":"肤色","status":"good/warn/bad","level":"无/轻度/中度/重度","detail":"一句分析加一句建议"},
{"name":"出油","status":"good/warn/bad","level":"无/轻度/中度/重度","detail":"一句分析加一句建议"}
]}`;
      maxTokens = 900;
    } else if (mode === "recommend") {
      // 仅推荐项目，快速返回
      prompt = `基于照片面部肤情，推荐 3-4 个医美/皮肤项目（不是固定模板，要根据真实肤情挖出最需要的）。仅输出 JSON：
{"recommendations":[
{"name":"项目名","target":"针对的具体问题（如眼周细纹中度/毛孔粗大 T 区明显）","effect":"预期改善效果，一句话","price":"价格区间如 ¥1,500-4,000"}
]}
target 必须写具体肤情、不能写固定套话；effect 也要具体。若未看到明显问题，推荐 1-2 个日常维养项目即可。`;
      maxTokens = 500;
    } else {
      // 兼容：完整输出
      prompt = `基于照片面部特征客观判断颜龄（16-70 岁）并给出肌肤五维评分与 5 部位问题分析。仅输出 JSON：
{"skinAge":数字,"totalScore":0-100,"summary":"一句话俴皮风格","dimensions":[5个维度],"areas":[5个部位]}`;
      maxTokens = 1200;
    }

    const arkResponse = await fetch("https://ark.cn-beijing.volces.com/api/v3/chat/completions", {
      method: "POST",
      headers: {
        "Authorization": "Bearer ark-e45906df-09d6-4194-97fd-09ccc4bcce07-f9897",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "doubao-seed-2-0-pro-260215",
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
        temperature: 0.3,
        max_tokens: maxTokens,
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
      const notFace = /人脸|面部|人像|正面|不是人|没有人|无法|看不到/.test(content);
      return new Response(JSON.stringify({
        success: false,
        error: notFace ? "图片中没有识别到人脸，请上传清晰的正面照" : "分析结果解析失败",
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
