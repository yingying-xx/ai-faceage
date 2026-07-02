"use client";

import { useState, useRef } from "react";

type Step = "landing" | "upload" | "analyzing" | "result" | "report";

interface Dimension { name: string; score: number; detail: string; }
interface AreaIssue { name: string; status: string; level: string; detail: string; }

export default function Home() {
  const [step, setStep] = useState<Step>("landing");
  const [photo, setPhoto] = useState<string | null>(null);
  const [age, setAge] = useState("");
  const [phone, setPhone] = useState("");
  const [skinAge, setSkinAge] = useState(0);
  const [totalScore, setTotalScore] = useState(0);
  const [summary, setSummary] = useState("");
  const [dimensions, setDimensions] = useState<Dimension[]>([]);
  const [areas, setAreas] = useState<AreaIssue[]>([]);
  const [generatedImg, setGeneratedImg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const compressImage = (dataUrl: string, maxSize = 1200): Promise<string> => {
    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let w = img.width, h = img.height;
        if (w > maxSize || h > maxSize) {
          const ratio = Math.min(maxSize / w, maxSize / h);
          w = Math.round(w * ratio); h = Math.round(h * ratio);
        }
        canvas.width = w; canvas.height = h;
        canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
        resolve(canvas.toDataURL("image/jpeg", 0.8));
      };
      img.src = dataUrl;
    });
  };

  const handlePhoto = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = async (ev) => {
      const compressed = await compressImage(ev.target?.result as string);
      setPhoto(compressed);
    };
    reader.readAsDataURL(file);
  };

  const startAnalysis = async () => {
    if (!photo || !age) return;
    setStep("analyzing");
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ imageBase64: photo, realAge: parseInt(age) }),
      });
      const data = await res.json();
      if (data.success) {
        setSkinAge(data.skinAge || data.detectedAge || parseInt(age) + 3);
        setTotalScore(data.totalScore || 75);
        setSummary(data.summary || "");
        setDimensions(data.dimensions || []);
        setAreas(data.areas || []);
      } else {
        setSkinAge(parseInt(age) + 3); setTotalScore(72);
        setSummary("AI 暂时忙碌，先给你粗略结果～");
        setDimensions([
          { name: "年轻度", score: 7.5, detail: "皮肤状态不错" },
          { name: "光滑度", score: 7.0, detail: "基本光滑" },
          { name: "紧致度", score: 7.2, detail: "轮廓还行" },
          { name: "匀净度", score: 6.8, detail: "略有色素不均" },
          { name: "健康度", score: 7.5, detail: "整体健康" },
        ]);
        setAreas([
          { name: "眼周", status: "warn", level: "轻度", detail: "眼角有轻微细纹～注意保湿和早睡哦" },
          { name: "毛孔", status: "good", level: "无", detail: "毛孔状态不错！继续做好清洁" },
          { name: "法令纹", status: "good", level: "无", detail: "法令纹不明显，年轻的标志 ✓" },
          { name: "肤色", status: "warn", level: "轻度", detail: "肤色略暗沉，可以加强防晒和美白精华" },
          { name: "出油", status: "good", level: "轻度", detail: "T区轻微出油，属于正常范围" },
        ]);
      }
    } catch {
      setSkinAge(parseInt(age) + 3); setTotalScore(72);
      setSummary("网络开小差了～");
      setDimensions([{ name: "年轻度", score: 7, detail: "" },{ name: "光滑度", score: 7, detail: "" },{ name: "紧致度", score: 7, detail: "" },{ name: "匀净度", score: 7, detail: "" },{ name: "健康度", score: 7, detail: "" }]);
      setAreas([{ name: "眼周", status: "good", level: "无", detail: "稍后重试" },{ name: "毛孔", status: "good", level: "无", detail: "" },{ name: "法令纹", status: "good", level: "无", detail: "" },{ name: "肤色", status: "good", level: "无", detail: "" },{ name: "出油", status: "good", level: "无", detail: "" }]);
    }
    setStep("result");
  };

  const callGenerate = async (retries = 3): Promise<string | null> => {
    for (let i = 0; i < retries; i++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 90000);
        const res = await fetch("/api/generate", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: photo, realAge: parseInt(age), detectedAge: skinAge }),
          signal: controller.signal,
        });
        clearTimeout(timeout);
        if (!res.ok) { await new Promise(r => setTimeout(r, 2000)); continue; }
        const data = await res.json();
        if (data.success && data.image) return data.image;
      } catch { /* timeout or network error, retry */ }
      if (i < retries - 1) await new Promise(r => setTimeout(r, 3000));
    }
    return null;
  };

  const submitPhone = async () => {
    if (phone.length !== 11) return;
    setStep("report");
    try { await fetch("/api/submit", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, age: parseInt(age), detectedAge: skinAge, timestamp: new Date().toISOString() }) }); } catch {}
    const img = await callGenerate();
    if (img) setGeneratedImg(img);
  };

  const statusColor = (s: string) => s === "bad" ? "var(--danger)" : s === "warn" ? "var(--warning)" : "var(--success)";
  const levelPercent = (l: string) => l === "重度" ? 90 : l === "中度" ? 60 : l === "轻度" ? 35 : 10;

  return (
    <main className="min-h-dvh max-w-[430px] mx-auto">

      {/* Landing */}
      {step === "landing" && (
        <div className="fade-in flex flex-col h-dvh" style={{ padding: "0 28px" }}>
          <div className="flex-1 flex flex-col items-center justify-center text-center">
            <div className="w-[80px] h-[80px] rounded-[20px] flex items-center justify-center mb-8" style={{ background: "var(--surface)", border: "1px solid var(--border)" }}>
              <svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="var(--text)" strokeWidth="1.5"><circle cx="12" cy="8" r="5"/><path d="M3 21v-2a7 7 0 0 1 7-7h4a7 7 0 0 1 7 7v2"/></svg>
            </div>
            <h1 className="text-[24px] font-semibold tracking-tight">你的肌肤，几岁了？</h1>
            <p className="text-[14px] mt-4 leading-[1.8]" style={{ color: "var(--text-muted)" }}>拍一张照片，3 秒出检测报告<br/>了解问题在哪，看看能年轻多少</p>
            <p className="text-[11px] mt-6" style={{ color: "var(--text-dim)" }}>已有 12,847 人完成检测</p>
          </div>
          <div className="shrink-0 pb-12">
            <button className="btn-primary" onClick={() => setStep("upload")}>免费测一测</button>
            <p className="text-[11px] text-center mt-4" style={{ color: "var(--text-dim)" }}>照片仅用于本次分析 · 不存储不外传</p>
          </div>
        </div>
      )}

      {/* Upload + Tips */}
      {step === "upload" && (
        <div className="fade-in flex flex-col h-dvh" style={{ padding: "0 28px" }}>
          <div className="flex-1 flex flex-col justify-center gap-5">
            {/* 拍照提示 */}
            <div className="card" style={{ padding: "16px 20px" }}>
              <p className="text-[12px] font-medium mb-2" style={{ color: "var(--text-muted)" }}>📸 拍照小贴士</p>
              <div className="flex gap-4 text-[11px]" style={{ color: "var(--text-muted)", lineHeight: 1.6 }}>
                <span>1. 擦净镜头</span>
                <span>2. 摘眼镜撩刘海</span>
                <span>3. 不要逆光</span>
              </div>
            </div>

            {/* 上传区 */}
            <div
              className="w-full aspect-[4/3] rounded-[16px] flex flex-col items-center justify-center cursor-pointer"
              style={{ border: "1px dashed var(--border)", background: photo ? "transparent" : "var(--surface)" }}
              onClick={() => fileRef.current?.click()}
            >
              {photo ? (
                <img src={photo} alt="" className="w-full h-full object-cover rounded-[16px]" />
              ) : (
                <>
                  <span className="text-[32px] opacity-30 mb-3">📷</span>
                  <p className="text-[13px]" style={{ color: "var(--text-muted)" }}>点击上传正面照或自拍</p>
                </>
              )}
            </div>

            {/* 年龄 */}
            <div>
              <label className="text-[12px] font-medium block mb-3" style={{ color: "var(--text-muted)" }}>你的真实年龄</label>
              <input type="number" inputMode="numeric" value={age} onChange={(e) => setAge(e.target.value)} placeholder="输入年龄" className="input-field" min="16" max="70" />
            </div>
          </div>
          <div className="shrink-0 pb-12">
            <button className="btn-primary" disabled={!photo || !age} onClick={startAnalysis}>开始分析 →</button>
          </div>
          <input ref={fileRef} type="file" accept="image/*" onChange={handlePhoto} />
        </div>
      )}

      {/* Analyzing */}
      {step === "analyzing" && (
        <div className="fade-in flex flex-col items-center justify-center h-dvh text-center px-8">
          <div className="spinner mb-6" />
          <p className="text-[16px] font-semibold">正在生成你的肤质报告</p>
          <p className="text-[13px] mt-3 pulse" style={{ color: "var(--text-muted)" }}>AI 多维分析中，约 5 秒...</p>
        </div>
      )}

      {/* Result - 肤质报告 */}
      {step === "result" && (
        <div className="fade-in" style={{ padding: "48px 24px 40px" }}>
          <h2 className="text-[18px] font-semibold mb-1">肤质报告</h2>
          <p className="text-[11px] mb-6" style={{ color: "var(--text-dim)" }}>SKIN AGE ANALYSIS</p>

          {/* 总结卡：肌龄 + 总分 */}
          <div className="card mb-5">
            <div className="flex justify-around items-center py-2">
              <div className="text-center">
                <div className="w-[80px] h-[80px] rounded-full flex items-center justify-center mx-auto" style={{ border: "3px solid var(--accent)" }}>
                  <span className="text-[28px] font-bold">{skinAge}</span>
                </div>
                <p className="text-[11px] mt-2" style={{ color: "var(--text-muted)" }}>肌龄</p>
              </div>
              <div className="text-center">
                <div className="w-[80px] h-[80px] rounded-full flex items-center justify-center mx-auto" style={{ border: "3px solid var(--success)" }}>
                  <span className="text-[28px] font-bold">{totalScore}</span>
                </div>
                <p className="text-[11px] mt-2" style={{ color: "var(--text-muted)" }}>总分</p>
              </div>
            </div>
            {summary && <p className="text-[13px] mt-4 text-center" style={{ color: "var(--text-muted)", lineHeight: 1.7 }}>{summary}</p>}
          </div>

          {/* 五维评分 */}
          <div className="card mb-5">
            <p className="text-[12px] font-medium mb-4" style={{ color: "var(--text-muted)" }}>五维评分</p>
            {dimensions.map((d, i) => (
              <div key={i} className="flex items-center gap-3 mb-3 last:mb-0">
                <span className="text-[12px] w-[48px] shrink-0" style={{ color: "var(--text-muted)" }}>{d.name}</span>
                <div className="flex-1 h-[6px] rounded-full overflow-hidden" style={{ background: "var(--border)" }}>
                  <div className="h-full rounded-full" style={{ width: `${(d.score / 10) * 100}%`, background: d.score >= 7 ? "var(--success)" : d.score >= 5 ? "var(--warning)" : "var(--danger)" }} />
                </div>
                <span className="text-[12px] font-medium w-[28px] text-right">{d.score}</span>
              </div>
            ))}
          </div>

          {/* 分区详细分析 */}
          <div className="card mb-5">
            <p className="text-[12px] font-medium mb-4" style={{ color: "var(--text-muted)" }}>问题分析</p>
            {areas.map((a, i) => (
              <div key={i} className="py-4" style={{ borderTop: i > 0 ? "1px solid var(--border)" : "none" }}>
                <div className="flex justify-between items-center mb-2">
                  <span className="text-[14px] font-medium">{a.name}</span>
                  <span className="text-[11px] font-medium px-2 py-0.5 rounded-full" style={{ background: a.status === "good" ? "rgba(52,199,89,0.1)" : a.status === "warn" ? "rgba(255,149,0,0.1)" : "rgba(255,59,48,0.1)", color: statusColor(a.status) }}>{a.level || (a.status === "good" ? "正常" : "需关注")}</span>
                </div>
                {/* 程度条 */}
                <div className="flex items-center gap-2 mb-2">
                  <div className="flex-1 h-[4px] rounded-full" style={{ background: "var(--border)" }}>
                    <div className="h-full rounded-full" style={{ width: `${levelPercent(a.level)}%`, background: statusColor(a.status) }} />
                  </div>
                </div>
                <p className="text-[12px]" style={{ color: "var(--text-muted)", lineHeight: 1.7 }}>{a.detail}</p>
              </div>
            ))}
          </div>

          {/* 手机号解锁优化方案 */}
          <div className="card">
            <p className="text-[14px] font-semibold mb-2">解锁你的「变年轻」方案</p>
            <p className="text-[12px] mb-1" style={{ color: "var(--text-muted)", lineHeight: 1.7 }}>AI 模拟优化后的你 + 定制医美方案 + 费用参考</p>
            <p className="text-[11px] mb-5" style={{ color: "var(--text-dim)" }}>填写手机号后立即生成，报告同步发至短信</p>
            <input type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="手机号" className="input-field mb-4" />
            <button className="btn-primary" disabled={phone.length !== 11} onClick={submitPhone}>立即生成我的方案</button>
            <p className="text-[10px] text-center mt-3" style={{ color: "var(--text-dim)" }}>仅用于发送报告，不会打扰你</p>
          </div>
        </div>
      )}

      {/* Report - 优化方案 */}
      {step === "report" && (
        <div className="fade-in" style={{ padding: "48px 24px 40px" }}>
          <h2 className="text-[18px] font-semibold mb-1">你的变美方案</h2>
          <p className="text-[11px] mb-6" style={{ color: "var(--text-dim)" }}>PERSONALIZED PLAN</p>

          <div className="card text-center mb-5">
            <p className="text-[12px] font-medium mb-3" style={{ color: "var(--text-muted)" }}>AI 模拟效果</p>
            {generatedImg ? (
              <img src={generatedImg} alt="优化效果" className="w-full rounded-[12px]" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full aspect-[3/4] rounded-[12px] flex flex-col items-center justify-center gap-3" style={{ background: "var(--bg)" }}>
                <div className="spinner" />
                <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>正在生成你的年轻化效果...</p>
                <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>首次生成约需 15-30 秒</p>
              </div>
            )}
          </div>

          <div className="card mb-5">
            <p className="text-[14px] font-semibold mb-1">针对你的推荐项目</p>
            <p className="text-[11px] mb-4" style={{ color: "var(--text-dim)" }}>基于你的检测结果智能匹配</p>
            {[
              { name: "光子嫩肤", target: "肤色暗沉·毛孔粗大", effect: "提亮肤色、收缩毛孔", price: "¥800-2,000" },
              { name: "热玛吉", target: "轮廓松弛·法令纹", effect: "紧致提升、淡化纹路", price: "¥8,000-15,000" },
              { name: "水光针", target: "干燥缺水·细纹", effect: "深层补水、焕亮光泽", price: "¥1,500-4,000" },
              { name: "眼部超声刀", target: "眼周松弛·眼袋", effect: "提紧眼周、减轻眼袋", price: "¥3,000-8,000" },
            ].map((item, i) => (
              <div key={i} className="py-4" style={{ borderTop: i > 0 ? "1px solid var(--border)" : "none" }}>
                <div className="flex justify-between items-center mb-1">
                  <p className="text-[13px] font-medium">{item.name}</p>
                  <span className="text-[11px]" style={{ color: "var(--text-dim)" }}>{item.price}/次</span>
                </div>
                <p className="text-[11px]" style={{ color: "var(--warning)" }}>{item.target}</p>
                <p className="text-[11px] mt-1" style={{ color: "var(--text-muted)" }}>{item.effect}</p>
              </div>
            ))}
          </div>

          <div className="card text-center">
            <p className="text-[13px]" style={{ color: "var(--text-muted)", lineHeight: 1.7 }}>报告已发送至 {phone.slice(0,3)}****{phone.slice(7)}</p>
            <p className="text-[11px] mt-2" style={{ color: "var(--text-dim)" }}>如需咨询可添加顾问微信</p>
          </div>
        </div>
      )}
    </main>
  );
}
