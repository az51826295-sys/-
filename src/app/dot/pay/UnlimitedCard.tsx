"use client";
import { useEffect, useState } from "react";

/**
 * **무제한 구독 카드** (11-30 사장님 "10000원에 무제한 · 할인이라고 4900원").
 *
 * 값·날짜는 서버가 unlimited.ts 에서 골라 넘긴다 — 12월 31일이 지나면 정가로 **스스로** 바뀐다(거짓 할인이 안 되게).
 * 앱(Play) 안에서는 안 보인다 — 앱 안에서 웹 결제를 띄우면 구글 정책 위반이다(PayClient 와 같은 갈래).
 * 자동 결제임과 해지 길을 **사기 전에** 적는다.
 */
export default function UnlimitedCard(p: {
  open: boolean; onSale: boolean; price: string; listPrice: string; saleEnds: string; usd: string;
  until: string | null; lang?: "ko" | "en";
  /** 11-30 처음 온 사람의 무료 체험 중인가(돈 낸 줄이 없다). 체험이면 "다음 결제일" 대신 끝나는 날과 구독 단추. */
  trial?: boolean;
}) {
  const en = p.lang === "en";
  const [앱안, set앱안] = useState(false);
  const [바쁨, set바쁨] = useState(false);
  const [말, set말] = useState<string | null>(null);
  useEffect(() => { set앱안(typeof window !== "undefined" && "getDigitalGoodsService" in window); }, []);
  if (앱안) return null;
  // 상품이 아직 안 걸렸으면(Polar·Railway 설정 전) 카드를 안 보인다 — 누르면 "곧 열려요" 만 하는 단추는 막다른 길이다.
  if (!p.open && !p.until) return null;

  if (p.until && !p.trial) {
    const d = new Date(p.until);
    const 날 = `${d.getMonth() + 1}월 ${d.getDate()}일`;
    return (
      <div className="ul-card ul-on">
        <div className="ul-top"><b>{en ? "Unlimited is on" : "무제한 사용 중"}</b></div>
        <div className="ul-sub">{en ? `Renews on ${d.toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : `다음 결제일 ${날}`}</div>
        <a className="ul-manage" href="/api/dot/pay/portal">{en ? "Manage or cancel" : "구독 관리 · 해지"}</a>
      </div>
    );
  }

  async function 구독() {
    if (!p.open) { 알림(en ? "Opening soon." : "곧 열려요."); return; }
    if (바쁨) return;
    set바쁨(true);
    try {
      const res = await fetch("/api/dot/pay/polar", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pack: "unlimited" }) });
      const j = (await res.json().catch(() => ({}))) as { url?: string; error?: string };
      if (res.ok && j.url) { window.location.href = j.url; return; }
      알림(j.error ?? (en ? "Couldn't open checkout." : "결제창을 못 열었어요."));
    } catch { 알림(en ? "Couldn't open checkout." : "결제창을 못 열었어요."); }
    set바쁨(false);
  }
  function 알림(s: string) { set말(s); setTimeout(() => set말(null), 2600); }

  const 체험끝 = p.until && p.trial ? new Date(p.until) : null;
  return (
    <div className="ul-card">
      <style>{CSS}</style>
      {체험끝 && <div className="ul-trial">{en ? `Free trial · until ${체험끝.toLocaleDateString("en-US", { month: "short", day: "numeric" })}` : `무료 체험 중 · ${체험끝.getMonth() + 1}월 ${체험끝.getDate()}일까지`}</div>}
      {p.onSale && <div className="ul-badge">{en ? `Launch price · until ${p.saleEnds}` : `출시 기념가 · ${p.saleEnds}까지`}</div>}
      <div className="ul-top"><b>{en ? "Unlimited chat" : "무제한 대화"}</b><span className="ul-per">{en ? "/ month" : "/ 한 달"}</span></div>
      <div className="ul-price">
        {p.onSale && !en && <s>{p.listPrice}</s>}
        <b>{en ? p.usd : p.price}</b>
      </div>
      <div className="ul-sub">{en ? "Talk as much as you like with every character — no hearts needed." : "모든 캐릭터와 하트 걱정 없이 대화해요."}</div>
      <button className="ul-btn" onClick={구독} disabled={바쁨}>{바쁨 ? (en ? "Opening…" : "여는 중…") : (en ? "Subscribe" : "무제한 시작하기")}</button>
      <div className="ul-fine">
        {en
          ? "Billed monthly until you cancel. Cancel anytime from this page — you keep it until the period ends. Gifts still use hearts."
          : `매달 자동으로 결제돼요. 언제든 이 화면의 '구독 관리'에서 해지할 수 있고, 해지해도 결제한 기간 끝까지 써요.${p.onSale ? ` ${p.saleEnds}이 지나면 새로 시작하는 값은 ${p.listPrice}이에요.` : ""} 선물은 하트로 사요.`}
      </div>
      {말 && <div className="py-toast">{말}</div>}
    </div>
  );
}

/* 누르는 자리는 44px 위(WCAG 2.5.5). */
const CSS = `
.ul-card { position:relative; margin-bottom:14px; padding:16px 14px 14px; background:#fff; border:2px solid #6a5acd; border-radius:16px; }
.ul-on { border-color:#2e9e6a; }
.ul-trial { margin-bottom:8px; font-size:12px; font-weight:700; color:#2e9e6a; }
.ul-badge { display:inline-block; margin-bottom:8px; padding:3px 8px; background:#6a5acd; color:#fff; font-size:11px; font-weight:700; border-radius:999px; }
.ul-top { display:flex; align-items:baseline; gap:6px; font-size:17px; color:#141414; }
.ul-per { font-size:12px; color:#8a8f98; }
.ul-price { display:flex; align-items:baseline; gap:8px; margin:4px 0 6px; }
.ul-price s { font-size:14px; color:#9aa0a8; }
.ul-price b { font-size:24px; color:#141414; }
.ul-sub { font-size:13px; color:#3c434b; margin-bottom:10px; }
.ul-btn { width:100%; min-height:48px; background:#6a5acd; color:#fff; border:0; border-radius:12px; font:inherit; font-size:15px; font-weight:700; cursor:pointer; }
.ul-btn:disabled { opacity:.6; }
.ul-fine { margin-top:8px; font-size:11px; line-height:1.45; color:#8a8f98; }
.ul-manage { display:inline-flex; align-items:center; min-height:44px; font-size:13px; color:#2e6ac9; text-decoration:underline; }
`;
