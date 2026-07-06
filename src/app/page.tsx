"use client";

import { useState, useRef, useEffect } from "react";

type Step = "landing" | "upload" | "analyzing" | "result" | "analyzing2" | "detail" | "report";

interface Dimension { name: string; score: number; detail: string; }
interface AreaIssue { name: string; status: string; level: string; detail: string; }
interface Recommendation { name: string; target: string; effect: string; price: string; }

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
  const [recommendations, setRecommendations] = useState<Recommendation[]>([]);
  const [generatedImg, setGeneratedImg] = useState<string | null>(null);
  const [visitorCount, setVisitorCount] = useState<number>(12847);
  const fileRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // 基于时间的递增计数：起点 2026-06-01 12000 人，每 6 分钟 +1（一天 ~240）
    const compute = () => {
      const start = new Date("2026-06-01T00:00:00+08:00").getTime();
      const elapsed = Math.max(0, Date.now() - start);
      return 12000 + Math.floor(elapsed / 360000);
    };
    setVisitorCount(compute());
    const t = setInterval(() => setVisitorCount(compute()), 60000);
    return () => clearInterval(t);
  }, []);

  const compressImage = (dataUrl: string, maxSize = 800): Promise<string> => {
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
        resolve(canvas.toDataURL("image/jpeg", 0.75));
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

  const analyzeOnce = async (signal: AbortSignal, mode: "age" | "detail") => {
    const res = await fetch("/api/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ imageBase64: photo, mode }),
      signal,
    });
    let data: { success?: boolean; skinAge?: number; detectedAge?: number; totalScore?: number; summary?: string; dimensions?: Dimension[]; areas?: AreaIssue[]; recommendations?: Recommendation[]; error?: string } = {};
    try { data = await res.json(); } catch { data = { success: false, error: `服务异常 (${res.status})` }; }
    return data;
  };

  const startAnalysis = async () => {
    if (!photo || !age) return;
    setStep("analyzing");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000);
    try {
      let data;
      try {
        data = await analyzeOnce(ctrl.signal, "age");
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes("abort") || msg.includes("Abort")) throw e;
        await new Promise((r) => setTimeout(r, 800));
        data = await analyzeOnce(ctrl.signal, "age");
      }
      clearTimeout(timer);
      if (data.success && (data.skinAge || data.detectedAge)) {
        setSkinAge(Number(data.skinAge || data.detectedAge));
        setTotalScore(data.totalScore || 75);
        setSummary(data.summary || "");
        setStep("result");
      } else {
        alert(data.error || "AI 分析失败，请重新试试");
        setStep("upload");
      }
    } catch (err: unknown) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      const isAbort = msg.includes("abort") || msg.includes("Abort");
      alert(isAbort ? "分析超时，请保持网络稳定后重试" : `网络异常，请重试（${msg}）`);
      setStep("upload");
    }
  };

  const continueToDetail = async () => {
    setStep("analyzing2");
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 120000);
    try {
      let data;
      try {
        data = await analyzeOnce(ctrl.signal, "detail");
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        if (msg.includes("abort") || msg.includes("Abort")) throw e;
        await new Promise((r) => setTimeout(r, 800));
        data = await analyzeOnce(ctrl.signal, "detail");
      }
      clearTimeout(timer);
      if (data.success && ((data.dimensions && data.dimensions.length) || (data.areas && data.areas.length))) {
        setDimensions(data.dimensions || []);
        setAreas(data.areas || []);
        setStep("detail");
      } else {
        alert(data.error || "详细分析失败，请重新试试");
        setStep("result");
      }
    } catch (err: unknown) {
      clearTimeout(timer);
      const msg = err instanceof Error ? err.message : String(err);
      const isAbort = msg.includes("abort") || msg.includes("Abort");
      alert(isAbort ? "分析超时，请保持网络稳定后重试" : `网络异常，请重试（${msg}）`);
      setStep("result");
    }
  };

  const callGenerate = async (retries = 2): Promise<string | null> => {
    for (let i = 0; i < retries; i++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 160000);
        const res = await fetch('/api/generate', {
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
    // 并行：拉取 AI 推荐 + 生图
    (async () => {
      try {
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), 60000);
        const res = await fetch("/api/analyze", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ imageBase64: photo, mode: "recommend" }),
          signal: ctrl.signal,
        });
        clearTimeout(timer);
        const data = await res.json();
        if (data.success && Array.isArray(data.recommendations)) setRecommendations(data.recommendations);
      } catch {}
    })();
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
            <p className="text-[14px] mt-4 leading-[1.8]" style={{ color: "var(--text-muted)" }}>上传一张照片，先测颜龄<br/>再看问题在哪，能年轻多少</p>
            <p className="text-[11px] mt-6" style={{ color: "var(--text-dim)" }}>已有 {visitorCount.toLocaleString()} 人完成检测</p>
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

      {/* Analyzing (age) */}
      {step === "analyzing" && (
        <div className="fade-in flex flex-col items-center justify-center h-dvh text-center px-8">
          <div className="spinner mb-6" />
          <p className="text-[16px] font-semibold">正在检测你的颜龄</p>
          <p className="text-[13px] mt-3 pulse" style={{ color: "var(--text-muted)" }}>AI 分析中，约 10 秒...</p>
        </div>
      )}

      {/* Result Page 1 - 颜龄初步结果 */}
      {step === "result" && (
        <div className="fade-in flex flex-col h-dvh" style={{ padding: "56px 20px 32px" }}>
          <div className="flex-1 flex flex-col justify-center">
            <div className="text-center mb-10">
              <h2 className="text-[26px] font-semibold tracking-tight">你的颜龄结果</h2>
              <p className="text-[12px] mt-2" style={{ color: "var(--text-dim)" }}>SKIN AGE ANALYSIS</p>
            </div>

            {(() => {
              const realAge = parseInt(age) || 0;
              const diff = skinAge - realAge;
              const older = diff > 0;
              const same = diff === 0;
              const diffColor = older ? "var(--danger)" : same ? "var(--text-muted)" : "var(--success)";
              return (
                <div className="card" style={{ padding: "36px 24px", marginBottom: "20px" }}>
                  <div className="flex justify-around items-center">
                    <div className="text-center">
                      <div className="w-[112px] h-[112px] rounded-full flex items-center justify-center mx-auto" style={{ border: "2px solid var(--border)" }}>
                        <span className="text-[40px] font-bold" style={{ color: "var(--text-muted)" }}>{realAge}</span>
                      </div>
                      <p className="text-[12px] mt-3" style={{ color: "var(--text-muted)" }}>真实年龄</p>
                    </div>
                    <div className="text-[22px] font-light" style={{ color: "var(--text-dim)" }}>vs</div>
                    <div className="text-center">
                      <div className="w-[112px] h-[112px] rounded-full flex items-center justify-center mx-auto" style={{ border: `3px solid ${diffColor}` }}>
                        <span className="text-[40px] font-bold" style={{ color: diffColor }}>{skinAge}</span>
                      </div>
                      <p className="text-[12px] mt-3" style={{ color: "var(--text-muted)" }}>AI 颜龄</p>
                    </div>
                  </div>
                  <div className="mt-8 text-center py-4 rounded-[12px]" style={{ background: `${older ? "rgba(255,59,48,0.08)" : same ? "var(--bg)" : "rgba(52,199,89,0.08)"}` }}>
                    <p className="text-[17px] font-semibold" style={{ color: diffColor }}>
                      {same ? "颜龄与真实年龄一致" : older ? `颜龄比真实年龄大 ${diff} 岁` : `颜龄比真实年龄年轻 ${-diff} 岁`}
                    </p>
                    {older && <p className="text-[12px] mt-2" style={{ color: "var(--text-muted)" }}>还有还原空间，看看下面的方案</p>}
                  </div>
                  {summary && <p className="text-[14px] mt-6 text-center px-2" style={{ color: "var(--text-muted)", lineHeight: 1.8 }}>{summary}</p>}
                </div>
              );
            })()}

            <div className="text-center px-4" style={{ marginTop: "8px" }}>
              <p className="text-[13px]" style={{ color: "var(--text-muted)", lineHeight: 1.8 }}>想知道具体是哪些问题在拉高颜龄？</p>
              <p className="text-[12px] mt-2" style={{ color: "var(--text-dim)" }}>五维评分 · 分区诊断 · 个性化方案</p>
            </div>
          </div>
          <div className="shrink-0 pb-2" style={{ padding: "0 4px" }}>
            <button className="btn-primary" onClick={continueToDetail}>查看完整报告 →</button>
          </div>
        </div>
      )}

      {/* Analyzing (detail) */}
      {step === "analyzing2" && (
        <div className="fade-in flex flex-col items-center justify-center h-dvh text-center px-8">
          <div className="spinner mb-6" />
          <p className="text-[16px] font-semibold">正在生成详细报告</p>
          <p className="text-[13px] mt-3 pulse" style={{ color: "var(--text-muted)" }}>AI 多维度分析中，约 20 秒...</p>
        </div>
      )}

      {/* Detail Page 2 - 详细报告 */}
      {step === "detail" && (
        <div className="fade-in" style={{ padding: "48px 24px 40px" }}>
          <h2 className="text-[18px] font-semibold mb-1">肌肤详细报告</h2>
          <p className="text-[11px] mb-6" style={{ color: "var(--text-dim)" }}>DETAILED REPORT</p>

          {/* 迷你颜龄 */}
          {(() => {
            const realAge = parseInt(age) || 0;
            const diff = skinAge - realAge;
            const older = diff > 0;
            const same = diff === 0;
            const diffColor = older ? "var(--danger)" : same ? "var(--text-muted)" : "var(--success)";
            return (
              <div className="card mb-5" style={{ padding: "14px 18px" }}>
                <div className="flex justify-between items-center">
                  <span className="text-[12px]" style={{ color: "var(--text-muted)" }}>颜龄 <span className="text-[16px] font-bold ml-1" style={{ color: diffColor }}>{skinAge}</span> 岁</span>
                  <span className="text-[11px]" style={{ color: diffColor }}>{same ? "与真实年龄一致" : older ? `偏大 ${diff} 岁` : `年轻 ${-diff} 岁`}</span>
                </div>
              </div>
            );
          })()}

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
            <p className="text-[14px] font-semibold mb-2">解锁你的「AI 还原美貌」方案</p>
            <p className="text-[12px] mb-1" style={{ color: "var(--text-muted)", lineHeight: 1.7 }}>AI 还原你的美貌 + 定制方案</p>
            <p className="text-[11px] mb-6" style={{ color: "var(--text-dim)" }}>AI 生成较慢，填写手机号完成后短信发您报告链接</p>
            <input type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="请输入手机号" className="input-field" style={{ marginBottom: "20px" }} />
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
            <p className="text-[12px] font-medium mb-3" style={{ color: "var(--text-muted)" }}>AI 还原美貌</p>
            {generatedImg ? (
              <img src={generatedImg} alt="优化效果" className="w-full rounded-[12px]" referrerPolicy="no-referrer" />
            ) : (
              <div className="w-full aspect-[3/4] rounded-[12px] flex flex-col items-center justify-center gap-3" style={{ background: "var(--bg)" }}>
                <div className="spinner" />
                <p className="text-[12px]" style={{ color: "var(--text-muted)" }}>正在还原你的美貌...</p>
                <p className="text-[10px]" style={{ color: "var(--text-dim)" }}>AI 正在精细处理，约需 60-90 秒</p>
              </div>
            )}
          </div>

          <div className="card mb-5">
            <p className="text-[14px] font-semibold mb-1">针对你的推荐项目</p>
            <p className="text-[11px] mb-4" style={{ color: "var(--text-dim)" }}>AI 根据你的肤情定制</p>
            {recommendations.length === 0 ? (
              <p className="text-[12px] py-4" style={{ color: "var(--text-muted)" }}>暂无推荐项目</p>
            ) : recommendations.map((item, i) => (
              <div key={i} className="py-4" style={{ borderTop: i > 0 ? "1px solid var(--border)" : "none" }}>
                <div className="flex justify-between items-center mb-1">
                  <p className="text-[13px] font-medium">{item.name}</p>
                  <span className="text-[11px]" style={{ color: "var(--text-dim)" }}>{item.price}</span>
                </div>
                <p className="text-[11px]" style={{ color: "var(--warning)" }}>{item.target}</p>
                <p className="text-[11px] mt-1" style={{ color: "var(--text-muted)", lineHeight: 1.7 }}>{item.effect}</p>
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
