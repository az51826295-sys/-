"use client";
import { useState } from "react";

/**
 * **친구 초대 단추** (11-30). 누르면 내 초대 링크를 받아 폰의 공유 창(카톡 등)을 연다. 공유가 안 되는 브라우저면 링크를 복사한다.
 * 보상(친구가 3마디 하면 무제한 +1일, 하루 3명까지)은 서버가 준다(lib/dot/invite.ts).
 */
export default function InviteButton({ name, lang = "ko", className = "iv-btn" }: { name?: string; lang?: "ko" | "en"; className?: string }) {
  const en = lang === "en";
  const [말, set말] = useState<string | null>(null);
  const [바쁨, set바쁨] = useState(false);
  async function 보내기() {
    if (바쁨) return;
    set바쁨(true);
    try {
      const r = await fetch("/api/dot/invite");
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !j.url) { 알림(j.error ?? (en ? "Couldn't make your link." : "링크를 못 만들었어요.")); return; }
      const text = en
        ? `I've been chatting with ${name ?? "a pixel character"} — their face changes as you talk. Try it:`
        : `나 요즘 ${name ? `${name}랑` : "도트 캐릭터랑"} 카톡하듯 얘기하는데 말할 때마다 표정이 바뀌어 ㅋㅋ 너도 해 봐`;
      if (navigator.share) {
        await navigator.share({ title: en ? "Dugeun Dot" : "두근도트", text, url: j.url }).catch(() => {});
      } else {
        await navigator.clipboard.writeText(`${text} ${j.url}`);
        알림(en ? "Link copied — paste it to a friend." : "링크를 복사했어요. 친구에게 붙여 넣어 보내 주세요.");
      }
    } catch { 알림(en ? "Couldn't share." : "공유를 못 했어요."); }
    finally { set바쁨(false); }
  }
  function 알림(s: string) { set말(s); setTimeout(() => set말(null), 2800); }
  return (
    <>
      <style>{CSS}</style>
      <button className={className} onClick={보내기} disabled={바쁨}>
        {en ? "🎁 Invite a friend · +1 day unlimited" : "🎁 친구 초대하고 무제한 +1일"}
        <small>{en ? "When your friend says 3 things. Up to 3 friends a day." : "친구가 세 마디 하면 받아요 · 하루 3명까지"}</small>
      </button>
      {말 && <div className="iv-toast">{말}</div>}
    </>
  );
}

/* 누르는 자리는 44px 위(WCAG 2.5.5). */
const CSS = `
.iv-btn { display:flex; flex-direction:column; align-items:flex-start; gap:2px; width:100%; min-height:56px; margin-bottom:10px; padding:12px 14px;
  background:#fff8e6; color:#6b4a00; border:1px solid #f1dca6; border-radius:14px; font:inherit; font-size:14px; font-weight:700; text-align:left; cursor:pointer; }
.iv-btn small { font-size:11px; font-weight:400; color:#8a6d2a; }
.iv-btn:disabled { opacity:.6; }
.iv-toast { position:fixed; left:50%; bottom:40px; transform:translateX(-50%); background:rgba(20,24,30,.92); color:#fff;
  padding:10px 16px; font-size:13px; border-radius:999px; z-index:60; max-width:90vw; text-align:center; }
`;
