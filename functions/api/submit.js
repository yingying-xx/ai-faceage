// Cloudflare Pages Function - 存储用户手机号
export async function onRequestPost(context) {
  const { request, env } = context;
  
  try {
    const body = await request.json();
    const { phone, realAge, detectedAge, timestamp } = body;

    if (!phone || phone.length !== 11) {
      return new Response(JSON.stringify({ error: "无效手机号" }), {
        status: 400,
        headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
      });
    }

    // 存储到 KV（需在 Cloudflare Dashboard 绑定 KV namespace: USER_DATA）
    const record = {
      phone,
      realAge: realAge || 0,
      detectedAge: detectedAge || 0,
      timestamp: timestamp || new Date().toISOString(),
    };

    if (env.USER_DATA) {
      const key = `user_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
      await env.USER_DATA.put(key, JSON.stringify(record));
      
      // 同时维护一个手机号索引列表
      const phoneList = JSON.parse(await env.USER_DATA.get("_phone_list") || "[]");
      phoneList.push({ key, phone, timestamp: record.timestamp });
      await env.USER_DATA.put("_phone_list", JSON.stringify(phoneList));
    }

    return new Response(JSON.stringify({ success: true, message: "已记录" }), {
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: "服务器错误" }), {
      status: 500,
      headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" },
    });
  }
}

// 处理 CORS preflight
export async function onRequestOptions() {
  return new Response(null, {
    headers: {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "POST, OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    },
  });
}
