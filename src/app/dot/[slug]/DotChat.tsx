"use client";

import { useEffect, useRef, useState } from "react";
import { getLang, t, type Lang } from "@/lib/dot/lang";
import { BUZZ, SFX, buzz, shake } from "@/lib/dot/feel";
import Link from "next/link";
import { pushState, enablePush, disablePush, type PushState } from "./push-client";
import { 물어볼까 } from "@/lib/dot/pushAsk";
import { iGa } from "@/lib/dot/josa";
import { LIMIT_COPY, AD_REFILL_TURNS, AD_NUDGE_AT, type Balance, type AdConf } from "@/lib/dot/money";
import { showRewardedAd, AD_FAIL_COPY } from "@/lib/dot/adbreak";
import { FACE_KEYS, FACE_PREFIX, faceEmotion, faceKo, facesOpen, faceStage, isFaceSticker, USER_STICKERS } from "@/lib/dot/stickers";
import { GIFTS, CHECKIN_HEARTS } from "@/lib/dot/bond";
import { splitBubbles } from "@/lib/dot/bubbles";
import { parseReading } from "@/lib/dot/tarotCards";
import { TarotSpread } from "../TarotSpread";
import { GAME_LABEL, findLive, parseGameHead, type GameKey } from "@/lib/dot/games";
import InviteButton from "../InviteButton";
import { GameBand, GamePicker } from "../GameTray";

/**
 * 도트 채팅 — **카톡 모양, 폰 전용.**
 *
 * 사장님 09-09: "일단 카톡처럼 하라고." 그 앞의 "말풍선 옆에" 도 이 뜻이었다 —
 * 캐릭터가 화면 한쪽에 크게 서 있는 게 아니라, **말풍선마다 그 왼쪽에 프로필 사진**이
 * 붙는 것. 내가 두 판을 헛짚었다(비주얼노벨식 큰 초상화, 그다음 RPG 대화상자).
 *
 * 카톡을 그대로 따르는 것이 중요한 이유: 이 앱을 쓸 사람은 하루에 카톡을 백 번 연다.
 * **배울 것이 없는 화면**이라야 첫 날에 안 나간다. 새로운 배치는 값어치가 아니라
 * 걸림돌이다.
 *
 * 카톡에서 그대로 가져온 것: 왼쪽 상대 말풍선(흰색)과 그 위 이름, 오른쪽 내 말풍선
 * (노랑), 말풍선 바깥의 작은 시각, 파랑회색 바탕, 아래 입력 줄.
 * 우리가 바꾼 것 하나: **프로필 사진이 말할 때마다 표정이 바뀐다.** 이게 이 앱이
 * 카톡과 다른 유일한 점이라 눈에 보여야 한다.
 */

type Character = { id: string; slug: string; name: string; tagline: string; greeting: string; sprites: Record<string, string>; chips?: string[]; faces?: Record<string, string>; photos?: { url: string; caption: string }[] };
type Bond = { points: number; stage: number; streakDays: number; toNext: { need: number; total: number } | null };
type Line = { role: string; content: string; emotion: string | null; sticker?: string | null; at?: string };

export default function DotChat({
  signedIn, who, bond: bond0, remaining: remaining0, history, limit, account: account0, balance: balance0, replyTo: replyTo0 = null, ad = null, shop = false,
}: {
  /** 11-22: 하트를 살 길(Play 또는 웹 Polar)이 열렸나 — 열렸으면 한도 카드에 "하트 사기" 를 그린다. */
  shop?: boolean;
  signedIn: boolean; who: Character; bond: Bond; remaining: number; history: Line[]; limit: number;
  /**
   * 광고 설정(`adConfFromEnv()`) — 스위치와 광고주 번호가 **둘 다** 있을 때만 온다.
   * null 이면 단추를 아예 안 그린다: 눌러도 광고가 안 뜨고 서버는 503 을 줄 자리다.
   */
  ad?: AdConf | null;
  /** 익명이면 linked=false. 연결하면 폰을 바꿔도 이어진다(76회차). */
  account: { linked: boolean; email: string | null };
  /** 잔고 — 광고 남은 횟수·충전. 한도 카드가 이걸로 단추를 고른다(09-11 돈). */
  balance: Balance;
  /** 피드에서 "답장" 으로 들어왔을 때 그 게시물. 첫 말과 함께 보내고 사라진다. */
  replyTo?: { id: number; caption: string; image: string } | null;
}) {
  const [lines, setLines] = useState<Line[]>(history);
  const [bond, setBond] = useState(bond0);
  const [remaining, setRemaining] = useState(remaining0);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  /** 지금 흘러 들어오는 답. null 이면 안 흐르는 중. "" 이면 첫 글자를 기다리는 중(점 세 개). */
  const [live, setLive] = useState<string | null>(null);
  /** 프로필을 누르면 큰 얼굴. 512px 도트가 42px 칸에 갇혀 있을 이유가 없다 — 카톡도 누르면 크게 뜬다. */
  const [peek, setPeek] = useState<string | null>(null);
  const [themeKey, setThemeKey] = useState<string>("dark");
  const [themeOpen, setThemeOpen] = useState(false);
  useEffect(() => { try { const k = localStorage.getItem(THEME_KEY); if (k && (THEMES[k] || k === CHAR_THEME_KEY)) setThemeKey(k); } catch { /* 저장소 없음 */ } }, []);
  const pickTheme = (k: string) => { setThemeKey(k); try { localStorage.setItem(THEME_KEY, k); } catch { /* 저장 못 해도 이번 방은 바뀐다 */ } };
  /**
   * **그 사람의 배경** — 3단계에 열린다 (11-10 사장님 "호감도 3에는 그 호감도 친구에 맞는 배경화면").
   *
   * 표에 못 박지 않고 slug 로 만든다: 그림은 `/wallpapers/char/<slug>.png` 한 자리에 있고,
   * 말풍선 색은 **여섯 장과 같은 어두운 짝**을 쓴다(배경마다 색을 새로 고르면 열 벌이 또 갈린다).
   */
  const 캐릭터배경: Theme | null = who ? { ...CHAR_THEME, name: `${who.name}의 자리`, wall: `/wallpapers/char/${who.slug}.png` } : null;
  const theme = (themeKey === CHAR_THEME_KEY ? 캐릭터배경 : THEMES[themeKey]) ?? THEMES.dark;
  const [bubbleKey, setBubbleKey] = useState<string>("pixel");
  useEffect(() => { try { const k = localStorage.getItem(BUBBLE_KEY); if (k && BUBBLES[k]) setBubbleKey(k); } catch { /* 저장소 없음 */ } }, []);
  const pickBubble = (k: string) => { setBubbleKey(k); try { localStorage.setItem(BUBBLE_KEY, k); } catch { /* 이번 방만 */ } };
  const bubble = BUBBLES[bubbleKey] ?? BUBBLES.pixel;
  /**
   * 키보드가 올라오면 입력창이 가려지는 폰이 있다(안드로이드 크롬·TWA). `visualViewport` 가 줄어든
   * 만큼 화면을 줄여서 입력창이 늘 키보드 바로 위에 붙게 한다. 카톡에서 당연한 것이 여기서 안 되면
   * 그 순간 "웹" 이 된다.
   */
  const [vh, setVh] = useState<number | null>(null);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    // 레이아웃이 같이 줄면(resizes-content) vv 높이 = 창 높이라 손댈 것이 없다. 다른 폰(줄이지 않는)만 vv 로 맞춘다.
    const on = () => setVh(Math.round(vv.height) < window.innerHeight - 8 ? Math.round(vv.height) : null);
    vv.addEventListener("resize", on); on();
    return () => vv.removeEventListener("resize", on);
  }, []);
  const [toast, setToast] = useState<string | null>(null);
  /**
   * 시각은 **붙은 뒤에만** 그린다.
   *
   * 09-09 배포 첫 판에서 화면이 통째로 죽었다(React #418, 하이드레이션 실패).
   * 서버가 그릴 때와 브라우저가 그릴 때 `new Date()` 가 달라서다. 화면은 멀쩡해
   * 보이는데 **이벤트가 하나도 안 붙어서** 버튼이 안 눌렸다 — 눌러도 아무 일이
   * 없고 오류도 화면에 없다. 콘솔을 봐야만 알 수 있는 종류의 고장이다.
   */
  /* 10-28: 이 기기의 언어. 붙은 뒤에 읽는다 — 서버가 그린 첫 판과 달라지면 깜빡인다. */
  const [lang, setLangState] = useState<Lang>("ko");
  const [mounted, setMounted] = useState(false);
  useEffect(() => { setMounted(true); setLangState(getLang()); }, []);
  // ⋮ 메뉴 — 알림, 나가기. 카톡의 그 자리.
  const [menu, setMenu] = useState(false);
  // 계정 연결 — 익명 계정에 이메일을 붙인다. 로그인 화면은 없앴지만(09-11) 잃기 전에 붙일 문은 있어야 한다.
  const [account, setAccount] = useState(account0);
  const [balance, setBalance] = useState(balance0);
  /* 11-30: 서버가 다시 그리면(처음 온 사람 → GuestSession 이 자리를 만들고 router.refresh) 새 하트 수를 따른다.
     useState 는 첫 값만 보므로, 처음 온 사람은 무제한 체험을 받고도 새로고침 전까지 "하트를 받아 가세요" 카드를 봤다. */
  useEffect(() => { setBalance(balance0); setRemaining(remaining0); }, [balance0, remaining0]);
  const [replyTo, setReplyTo] = useState(replyTo0);
  /**
   * 광고 보고 +1회 — **11-04 되살렸다.** (10-25 에 "본 사람 0명" 으로 걷어냈는데, 그때는
   * 무료가 30회라 한도를 본 사람이 3% 였다. 10회로 좁힌 지금은 11% 가 본다.)
   *
   * 11-07: **광고를 띄우는 코드가 들어왔다**(`adbreak.ts`, AdSense H5 — TWA 안에서도 뜨는 길).
   * 충전은 끝까지 **서버가** 한다(`/api/dot/ad`), 화면은 결과만 받아 그린다.
   */
  const [adBusy, setAdBusy] = useState(false);
  /** 광고 자리를 그릴지 — 설정이 온 때만. 아래 세 군데가 이걸로 갈린다. */
  const adOpen = !!ad;
  /**
   * **단계가 오르면 카드 세 장** (11-09 사장님 기획).
   *
   * 서버가 그 자리에서 대화를 읽고 한 판을 써서 **대화 한 줄로 남긴다**(표가 없다 — DDL 열쇠가
   * 없어 `dot_messages` 에 캐릭터 말로 적는다). 그래서 화면은 받은 글을 그대로 줄에 끼우면 된다.
   * 못 받아도 **조용히 지나간다** — 축하 자리에서 빨간 글이 뜨면 그게 더 나쁘다.
   */
  async function 카드받기() {
    try {
      const r = await fetch("/api/dot/tarot", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ characterId: who.id }),
      });
      const d = await r.json().catch(() => ({}));
      if (!r.ok || !d?.적은것) return;
      setLines((l) => [...l, { role: "character", content: d.적은것 as string, emotion: "shy", at: new Date().toISOString() }]);
      SFX.recv(); buzz(BUZZ.heart);
    } catch { /* 조용히 */ }
  }
  /**
   * **출석체크** (11-06 사장님 "매일 5개 출석체크 하면 줘"). 자동 지급이 없어졌으니
   * 이 단추가 **말을 걸 수 있게 되는 문**이다. 몇 개 늘었는지는 **서버가 센 잔고**로 갈아 끼운다 —
   * 화면에서 +5 를 더하면 두 번 눌렀을 때 서버와 어긋난다(광고와 같은 규칙).
   */
  const [checkinBusy, setCheckinBusy] = useState(false);
  async function checkIn() {
    if (checkinBusy) return;
    setCheckinBusy(true);
    try {
      const res = await fetch("/api/dot/checkin", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setToast(data.error ?? "출석을 못 했어요"); return; }
      if (data.balance) { setBalance(data.balance); setRemaining(data.balance.remaining); }
      setToast(`하트 ${data.hearts ?? CHECKIN_HEARTS}개를 받았어요`);
    } catch {
      setToast("출석을 못 했어요");
    } finally {
      setCheckinBusy(false);
    }
  }
  async function watchAd() {
    if (adBusy || !ad) return;
    setAdBusy(true);
    try {
      /* **광고가 먼저다.** 끝까지 본 것(`viewed`)만 충전으로 내려간다 — 닫았으면 안 준다. */
      const 결과 = await showRewardedAd(ad);
      if (결과 !== "viewed") { setToast(AD_FAIL_COPY[결과]); return; }
      const res = await fetch("/api/dot/ad", { method: "POST" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) { setToast(data.error ?? "광고를 불러오지 못했어요"); return; }
      /* 서버가 센 잔고로 **갈아 끼운다.** 화면에서 +1 을 더하면 서버와 어긋날 수 있다. */
      if (data.balance) { setBalance(data.balance); setRemaining(data.balance.remaining); }
      setToast(`하트 ${AD_REFILL_TURNS}개가 찼어요`);
    } catch {
      setToast("광고를 불러오지 못했어요");
    } finally {
      setAdBusy(false);
    }
  }
  /**
   * 11-06 **파는 것이 없어졌다** (사장님 "멘헤라 구독 없애고 하트로 가자").
   * 여기 있던 구독 시트·상점 시트·`buy()` 를 지웠다. 수입은 광고 하나다 — 그 단추는
   * `AdNudge`(하트가 적을 때)와 `LimitCard`(하트 0) 두 자리에 있다.
   * 11-11: **멘헤라 모드도 뺐다**(사장님 "멘헤라 모드 빼고 넣자") — 살 길이 없던 유료 모드라
   * 단추만 남아 있었다. 되살리려면 그 커밋을 되돌린다.
   */
  const [linkOpen, setLinkOpen] = useState(false);
  const [linkEmail, setLinkEmail] = useState("");
  const [linkPw, setLinkPw] = useState("");
  const [linkErr, setLinkErr] = useState<string | null>(null);
  const [linkBusy, setLinkBusy] = useState(false);
  // 구글이 켜져 있나 — 서버에 물어본다. null 은 **아직 모른다**(켜졌다고 넘겨짚지 않는다).
  const [구글가능, set구글가능] = useState<boolean | null>(null);
  useEffect(() => {
    if (!linkOpen || 구글가능 !== null) return;
    fetch("/api/dot/google")
      .then((r) => r.json())
      .then((j: { google?: boolean }) => set구글가능(!!j.google))
      .catch(() => set구글가능(false));
  }, [linkOpen, 구글가능]);
  /** 구글로 붙이기 — 주소를 받아 그리로 보낸다. 오류는 그대로 보여 준다(삼키면 말없이 아무 일도 안 한다). */
  async function 구글로연결() {
    setLinkBusy(true); setLinkErr(null);
    try {
      const r = await fetch("/api/dot/google", { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (j.url) { window.location.href = j.url; return; }
      setLinkErr(j.error ?? "구글 연결을 못 열었어요.");
    } catch (e) {
      setLinkErr(e instanceof Error ? e.message : "구글 연결을 못 열었어요.");
    } finally { setLinkBusy(false); }
  }
  async function linkAccount() {
    if (linkBusy) return;
    setLinkBusy(true); setLinkErr(null);
    try {
      const res = await fetch("/api/dot/link", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ email: linkEmail, password: linkPw }) });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; email?: string; error?: string };
      if (!res.ok || !j.ok) { setLinkErr(j.error ?? "연결하지 못했어요"); return; }
      setAccount({ linked: true, email: j.email ?? linkEmail });
      setLinkOpen(false); setLinkPw("");
      setToast("연결됐어요. 다른 폰에서는 이 이메일로 들어오면 이어져요");
    } catch { setLinkErr("연결하지 못했어요"); }
    finally { setLinkBusy(false); }
  }
  const [push, setPush] = useState<PushState | null>(null);
  useEffect(() => { if (signedIn) pushState().then(setPush).catch(() => setPush("unsupported")); }, [signedIn]);

  async function togglePush() {
    setMenu(false);
    try {
      const next = push === "on" ? await disablePush() : await enablePush();
      setPush(next);
      setToast(next === "on" ? `${who.name}${iGa(who.name)} 먼저 말을 걸어올 거예요` : next === "denied" ? "브라우저에서 알림이 막혀 있어요" : "알림을 껐어요");
    } catch {
      setToast("알림을 켜지 못했어요");
    }
  }

  // 계정 삭제는 95회차에 설정(/dot/settings)으로 옮겼다 — 방 메뉴는 이 방 것만.

  /** 대화방 나가기 — 말만 지운다. 사이(하트·기억)는 남는다. */
  async function leave() {
    setMenu(false);
    if (!window.confirm("대화 내용을 지울까요? 친밀도는 그대로 남아요.")) return;
    const res = await fetch(`/api/dot/history?characterId=${encodeURIComponent(who.id)}`, { method: "DELETE" });
    if (res.ok) { setLines([]); setToast("대화를 지웠어요"); }
    else setToast("지우지 못했어요");
  }
  /**
   * **대화방 나가기** (227회차 09-29, 사장님 *"나가기 버튼 있어 대화방 나가기"*).
   *
   * 나가기는 **지우기가 아니다.** 방 목록에서 내려갈 뿐 대화와 친밀도는 그대로 남는다 —
   * 다시 추가하면 이어서 이야기한다. 인스타 언팔로우와 같은 결이고,
   * 되돌릴 수 없는 쪽(대화 내용 지우기)은 위에 따로 있다.
   */
  async function 나가기() {
    setMenu(false);
    if (!window.confirm(`${who.name} 님과의 방에서 나갈까요?
대화와 친밀도는 남아 있어서, 다시 추가하면 이어집니다.`)) return;
    try {
      const res = await fetch("/api/dot/leave", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ characterId: who.id }),
      });
      // 못 나갔으면 **그대로 둔다.** 조용히 목록으로 보내면 나간 줄 알았다가 다시 보인다.
      if (!res.ok) { setToast("나가지 못했어요"); return; }
      window.location.href = "/dot/chats";
    } catch {
      setToast("나가지 못했어요");
    }
  }
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth" }); }, [lines, busy]);
  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const inputRef = useRef<HTMLTextAreaElement>(null);
  /* 10-28 손맛 */
  const rootRef = useRef<HTMLDivElement>(null);
  const 마지막타자음 = useRef(0);
  const [stickerOpen, setStickerOpen] = useState(false);
  /** 이모티콘 서랍에서 **지금 보고 있는 묶음** (카톡의 아래 탭). "basic" = 기본, "face" = 그 사람 얼굴. */
  const [스티커탭, set스티커탭] = useState<"basic" | "face">("basic");
  /** 09-30 선물 판. 스티커 판과 동시에 안 열린다. */
  const [giftOpen, setGiftOpen] = useState(false);
  // 91회차 사장님 "채팅에서 뭔 기능인지 잘 모르겠다": 첫 방문에 한 번, 이 방의 단추가 뭔지 세 줄. 메뉴 "도움말" 로 다시 볼 수 있다.
  const [guide, setGuide] = useState(false);
  /* 11-22: 처음 들어온 사람에게 창이 세 겹(출석 판·하트 카드·도움말)이었다 — 말 한 마디 전에 닫을 것만 셋.
   * 도움말은 **첫 답장을 받은 뒤**로 미룬다. 단추를 써 볼 까닭이 생긴 다음에 보여야 읽힌다. */
  const 말했다 = lines.some((l) => l.role === "user");
  useEffect(() => {
    if (!signedIn || !말했다 || busy) return;
    try { if (!localStorage.getItem("dot-guide-v1")) setGuide(true); } catch { /* 저장소 없음 */ }
  }, [signedIn, 말했다, busy]);
  function closeGuide() { setGuide(false); try { localStorage.setItem("dot-guide-v1", "1"); } catch { /* 이번만 */ } }
  /**
   * **알림을 켜 달라고 한 번만 물어본다** (10-12).
   *
   * 장부로 세 보니 쓴 사람 18명 중 **알림을 켠 사람이 0명**이었다. 장치가 없어서가 아니다 —
   * 방 ⋮ 메뉴 안에 "하루 한 번, 먼저 말을 걸어요" 가 분명히 있다. **아무도 못 찾은 것이다.**
   * 알림은 이 앱에서 사람을 **돌아오게 만드는 유일한 장치**라, 못 찾으면 그걸로 끝이다.
   *
   * 그래서 메뉴에서 꺼내 **대화 흐름 안으로** 옮긴다. 다만 처음부터 들이밀지 않는다 —
   * 몇 마디 나눠 본 뒤에야 "또 이야기하고 싶다" 가 말이 된다. 그리고 **한 번만** 묻는다.
   * (거절한 사람에게 또 묻는 것은 알림을 끄게 만드는 가장 빠른 길이다.)
   */
  const [알림물음, set알림물음] = useState(false);
  useEffect(() => {
    /* **판단은 `push-ask.ts` 에 있다** — 화면은 로그인해야 볼 수 있어 자가 못 도는데,
       이 기능의 진짜 위험은 모양이 아니라 **묻는 때를 틀리는 것**이기 때문이다. */
    let 전에물음 = true;
    try { 전에물음 = !!localStorage.getItem("dot-push-ask-v1"); } catch { 전에물음 = true; }
    if (물어볼까({ 로그인: signedIn, 알림: push, 내가건말: lines.filter((l) => l.role === "user").length,
                   전에물음, 이미띄움: 알림물음 })) set알림물음(true);
  }, [signedIn, push, lines, 알림물음]);
  function 알림그만(끈다: boolean) {
    if (끈다) set알림물음(false);
    try { localStorage.setItem("dot-push-ask-v1", "1"); } catch { /* 이번만 */ }
  }
  /**
   * **놀이 중인가** — 표가 없어서 말풍선에서 읽는다(서버도 같은 함수를 쓴다).
   * 판이 도는 동안 사람 말은 대화가 아니라 `/api/dot/game` 으로 간다.
   */
  const 놀이 = findLive(lines.map((l) => ({ role: l.role, content: l.content })));
  const [놀이판열림, set놀이판열림] = useState(false);
  /* 11-30 게임 알림을 닫았나 — 캐릭터 방마다 이 기기에만(로그인과 상관없는 편의값). 저장이 막힌 브라우저면 매번 뜬다. */
  const 알림키 = `dot_gamehint_${who?.id ?? ""}`;
  const [게임알림닫힘, set게임알림닫힘] = useState(true);
  useEffect(() => { try { set게임알림닫힘(localStorage.getItem(알림키) === "1"); } catch { set게임알림닫힘(false); } }, [알림키]);
  const [초대알림닫힘, set초대알림닫힘] = useState(true);
  useEffect(() => { try { set초대알림닫힘(localStorage.getItem("dot_invitehint") === "1"); } catch { set초대알림닫힘(false); } }, []);
  const 초대알림닫기 = () => { set초대알림닫힘(true); try { localStorage.setItem("dot_invitehint", "1"); } catch { /* 저장 막힘 */ } };
  const 게임알림닫기 = () => { set게임알림닫힘(true); try { localStorage.setItem(알림키, "1"); } catch { /* 저장 막힘 */ } };

  /**
   * **타로도 같은 서랍에** (11-10 사장님 "그 게임에 타로도 올려").
   *
   * 뽑을 수 있는지는 서버가 안다(말을 섞었나 · 이번 단계를 이미 봤나) — 여기서 다시 세지 않고
   * 판을 열 때 한 번 물어본다. 꺼진 단추만 있으면 고장으로 보이므로 **왜 꺼졌는지**를 같이 받는다.
   */
  const [타로, set타로] = useState<{ 쓸수있나: boolean; 안내: string } | null>(null);
  useEffect(() => {
    if (!놀이판열림 || !signedIn || !who) return;
    let 살았나 = true;
    void (async () => {
      try {
        const r = await fetch("/api/dot/tarot", { cache: "no-store" });
        const d = await r.json();
        type 타로줄 = { characterId: string; 단계: number; 점수: number; 뽑을수있나: boolean; 까닭?: string };
        const 내것 = ((d?.사람들 ?? []) as 타로줄[]).find((x) => x.characterId === who.id);
        if (!살았나) return;
        /* 왜 못 뽑는지는 **서버가 말한다**(까닭) — 여기서 다시 따지면 문턱이 둘이 된다. */
        set타로(내것?.뽑을수있나
          ? { 쓸수있나: true, 안내: `${내것.단계}단계 카드 세 장 · 하트 안 써요` }
          : { 쓸수있나: false, 안내: 내것?.까닭 || "먼저 이야기를 나눠야 카드가 와요" });
      } catch { /* 못 물어보면 단추를 안 내민다 */ }
    })();
    return () => { 살았나 = false; };
  }, [놀이판열림, signedIn, who]);

  /** 타로 한 판 — 서버가 대화에 한 줄로 남기므로 화면엔 그 줄을 그대로 붙인다(카드로 그려진다). */
  async function 타로뽑기() {
    if (busy || !who) return;
    set놀이판열림(false);
    setBusy(true);
    try {
      const r = await fetch("/api/dot/tarot", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ characterId: who.id }) });
      const d = await r.json();
      if (!r.ok || !d?.ok) { setToast(d?.error ?? "지금은 카드가 잘 안 읽혀요"); return; }
      setLines((l) => [...l, { role: "character", content: d.적은것, emotion: "shy", at: new Date().toISOString() }]);
      set타로({ 쓸수있나: false, 안내: "이번 단계 카드는 봤어요 — 더 친해지면 다음 장" });
      SFX.recv(); buzz(BUZZ.heart);
    } catch { setToast("지금은 카드가 잘 안 읽혀요"); }
    finally { setBusy(false); }
  }

  /** 놀이 한 수 — 규칙에 걸리면 서버가 409 로 막고 **하트는 안 쓴다.** */
  async function 놀이보내기(opts: { game?: GameKey; message?: string }) {
    if (busy || !who) return;
    set놀이판열림(false);
    if (opts.message) {
      setLines((l) => [...l, { role: "user", content: opts.message!, emotion: null, at: new Date().toISOString() }]);
      setText("");
      if (inputRef.current) inputRef.current.style.height = "";
      SFX.send(); buzz(BUZZ.send);
    }
    setBusy(true);
    try {
      const res = await fetch("/api/dot/game", {
        method: "POST", headers: { "content-type": "application/json" },
        body: JSON.stringify({ characterId: who.id, game: opts.game, message: opts.message, lang: getLang() }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) {
        setToast(d.error ?? "지금은 안 돼요");
        /* 규칙에 걸린 수는 내 말풍선도 도로 거둔다 — 안 두면 판에 안 들어간 말이 남는다. */
        if (d.규칙 && opts.message) setLines((l) => l.slice(0, -1));
        return;
      }
      /* 말머리는 **서버가 적은 줄 그대로** 쓴다 — 화면이 지어 붙이면 회차가 빠져 판을 못 읽는다. */
      if (d.머리) setLines((l) => [...l, { role: "character", content: d.머리 as string, emotion: null, at: new Date().toISOString() }]);
      setLines((l) => [...l, { role: "character", content: d.reply, emotion: d.emotion ?? null, at: new Date().toISOString() }]);
      if (d.bond) setBond((b) => ({ ...b, ...d.bond }));
      if (typeof d.remaining === "number") setRemaining(d.remaining);
      SFX.recv(); buzz(BUZZ.heart);
    } catch { setToast("지금은 안 돼요"); }
    finally { setBusy(false); }
  }

  async function send(preset?: string, stickerKey?: string, giftKey?: string) {
    const message = (preset ?? text).trim();
    if (!message || busy || !who) return;
    /* 판이 도는 동안에는 말이 놀이로 간다 — 한 줄로 갈린다. */
    if (놀이 && !stickerKey && !giftKey) { void 놀이보내기({ message }); return; }
    setText(""); setStickerOpen(false); setGiftOpen(false);
    // 09-11 사장님 "메시지 발송 부분이 어색해": 보내고 나서 입력창을 잠갔더니 폰 키보드가 내려갔다. 초점은 입력창에 남긴다.
    if (inputRef.current) { inputRef.current.style.height = ""; if (!preset) inputRef.current.focus(); }
    setLines((l) => [...l, { role: "user", content: message, emotion: null, sticker: stickerKey ? `user:${stickerKey}` : null, at: new Date().toISOString() }]);
    setBusy(true);
    setLive("");
    /* 10-28 손맛: 보낼 때 소리·진동. 말풍선이 뜨는 그 순간에 같이 나야 "보냈다" 로 느껴진다. */
    SFX.send();
    buzz(BUZZ.send);
    try {
      // 09-10 사장님 "왜 이렇게 느려?": 답 한 통 2~4초 동안 점 세 개만 보였다.
      // 이제 글자가 나오는 대로 받는다 — 첫 글자가 0.5초쯤 뜨면 같은 3초도 기다림이 아니다.
      const res = await fetch("/api/dot/chat/stream", {
        method: "POST",
        headers: { "content-type": "application/json" },
        /* 10-28: 이 기기가 고른 언어를 **매 턴** 같이 보낸다. 기기에만 남는 값이라 서버가 기억하지 못한다. */
        body: JSON.stringify({ characterId: who.id, message, postId: replyTo?.id ?? null, sticker: stickerKey ?? null, gift: giftKey ?? null, lang: getLang() }),
      });
      setReplyTo(null);
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}));
        setToast(data.error ?? "문제가 생겼어요");
        return;
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = "", acc = "", finished = false;
      const handle = (line: string) => {
        if (!line.trim()) return;
        let ev: { type: string; text?: string; reply?: string; emotion?: string; sticker?: string | null; bond?: Bond & { reasons?: string[] }; remaining?: number; reason?: string; message?: string; error?: string };
        try { ev = JSON.parse(line); } catch { return; }
        if (ev.type === "delta" && ev.text) {
          acc += ev.text;
          setLive(acc);
          /* 글자마다 내면 귀가 아프다 — 60ms 에 한 번만. 타자기 결이 그 정도다. */
          const 지금 = Date.now();
          if (지금 - 마지막타자음.current > 60) { 마지막타자음.current = 지금; SFX.type(); }
        }
        else if (ev.type === "done") {
          finished = true;
          setLive(null);
          setLines((l) => [...l, { role: "character", content: ev.reply ?? acc, emotion: ev.emotion ?? null, at: new Date().toISOString() },
            ...(ev.sticker ? [{ role: "character", content: "", emotion: ev.emotion ?? null, sticker: ev.sticker, at: new Date().toISOString() }] : [])]);
          /* 10-28 손맛: 받을 때. 센 감정(집착·질투)이면 소리도 진동도 화면도 한 칸 더 간다. */
          const 센감정 = ["집착", "불안", "질투", "분노", "obsession", "jealous", "angry"].includes(String(ev.emotion ?? ""));
          if (센감정) { SFX.menhera(); buzz(BUZZ.menhera); shake(rootRef.current, 7); }
          else { SFX.recv(); buzz(BUZZ.heart); }
          if (ev.bond) setBond((b) => ({ ...b, ...ev.bond }));  // 턴 결과엔 mode 가 없다 — 덮어쓰지 말고 합친다
          if (typeof ev.remaining === "number") setRemaining(ev.remaining);
          if (ev.bond?.reasons?.length) setToast(ev.bond.reasons.join("  "));
          /* **단계가 올랐으면 카드가 온다** (11-09 사장님 기획). 사람이 누르는 자리가 아니라
             관계가 실제로 바뀐 그 턴에 저절로 온다 — 그게 "기념"이 되는 자리다.
             서버가 같은 단계를 두 번 주지 않으므로(429) 여기서 또 세지 않는다. */
          if (ev.bond && ev.bond.stage > bond.stage) void 카드받기();
          /* 선물로 쓴 하트는 **여기서 또 빼지 않는다.** 전에는 크레딧이라 서버 값이 안 와서 손으로 줄였는데,
             하트는 서버가 `remaining` 을 DB 에서 다시 읽어 보내 준다(바로 위 줄) — 또 빼면 두 번 줄어든다. */
        } else if (ev.type === "error") {
          finished = true;
          setLive(null);
          setToast(ev.reason === "limit" ? "오늘 하트를 다 썼어요. 내일 또 만나요" : ev.message ?? ev.error ?? "문제가 생겼어요");
          /* 09-30 선물은 크레딧으로 산다. 11-06 에 파는 길을 없앴으니 **열 창이 없다** —
             크레딧은 이제 `dot_grant.mts`(손)로만 들어온다. 여는 대신 말만 한다. */
        }
      };
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buf += dec.decode(value, { stream: true });
        const parts = buf.split("\n");
        buf = parts.pop() ?? "";
        for (const ln of parts) handle(ln);
      }
      if (buf) handle(buf);
      if (!finished) { setLive(null); setToast("답이 중간에 끊겼어요. 다시 보내 주세요"); }
    } catch {
      setLive(null);
      setToast("연결이 끊겼어요. 다시 보내 주세요");
    } finally {
      setBusy(false);
    }
  }

  // 68회차: 프로필은 **얼굴 크롭**을 쓴다(있으면). 흉상을 확대해 자르면 린은 머리카락만 보였다.
  const face = (e: string | null) => {
    const k = e ?? "neutral", f = who.faces ?? {};
    return f[k] ?? f.neutral ?? who.sprites[k] ?? who.sprites.neutral ?? "";
  };
  const hasFaces = !!who.faces && Object.keys(who.faces).length > 0;
  /** "오늘"·"어제"·"9월 9일 (화)". 브라우저에서만(시간대). */
  const dayLabel = (iso?: string): string | null => {
    if (!mounted || !iso) return null;
    const d = new Date(iso), now = new Date();
    const key = (x: Date) => `${x.getFullYear()}-${x.getMonth()}-${x.getDate()}`;
    const y = new Date(now); y.setDate(now.getDate() - 1);
    void y;
    // 09-11 사장님 "좀 더 카톡처럼": 카톡은 오늘도 날짜로 쓴다 — "2026년 9월 11일 목요일".
    /* 10-29: 영어 화면에서도 이 줄만 한국어였다. 대화 화면에서 제일 위에 뜨는 글이라
       영어 영상 첫 장면에 그대로 찍혔다 — 자가 글자 수로 잡았다. */
    if (lang === "en") return d.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" });
    return `${d.getFullYear()}년 ${d.getMonth() + 1}월 ${d.getDate()}일 ${"일월화수목금토"[d.getDay()]}요일`;
  };
  // 첫인사에는 시각이 없다 — 아직 아무도 말한 적이 없으니 지어낼 시각도 없다.
  const shown: Line[] = lines.length ? lines : [{ role: "character", content: who.greeting, emotion: "neutral" }];
  const clock = (iso?: string) => (mounted && iso ? hhmm(iso, lang) : "");

  return (
    <div className="kk-root" ref={rootRef}>
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      <style>{CSS}</style>

      <div className={`kk-phone${hasFaces ? " has-faces" : ""}${theme.wall ? " has-wall" : ""} ${bubble.cls}`} style={{
        ...(vh ? { height: vh } : {}),
        ["--bg" as string]: theme.bg, ["--bar" as string]: theme.bar, ["--line" as string]: theme.line,
        ["--them" as string]: theme.them, ["--themText" as string]: theme.themText ?? "#141414", ["--me" as string]: theme.me, ["--meText" as string]: theme.meText, ["--ink" as string]: theme.ink,
      }}>
        {/* ── 위 띠 ── */}
        <header className="kk-bar">
          <Link className="kk-back" href="/dot/chats" aria-label="채팅 목록으로">‹</Link>
          <a className="kk-title" href={`/dot/${who.slug}/profile`} style={{ textDecoration: "none", color: "inherit" }}>{who.name}</a>
          <a className="kk-hearts" href={`/dot/${who.slug}/profile`} aria-label={`친밀도 ${bond.stage}단계 · 프로필 보기`} title="친밀도 — 이야기할수록 차요">{"★".repeat(bond.stage)}{"☆".repeat(Math.max(0, 5 - bond.stage))}</a>
          {signedIn && <button className="kk-more" aria-label="메뉴" onClick={() => setMenu((m) => !m)}>≡</button>}
        </header>
        {menu && (
          <div className="kk-menu">
            {push !== "unsupported" && (
              <button onClick={togglePush}>
                {push === "on" ? "알림 끄기" : "알림 켜기"}
                <small>{push === "on" ? "먼저 말 걸지 않아요" : "하루 한 번, 먼저 말을 걸어요"}</small>
              </button>
            )}
            <button onClick={() => { setMenu(false); setThemeOpen(true); }}>배경·말풍선 바꾸기<small>이 폰에만 저장돼요</small></button>
            <button onClick={leave}>대화 내용 지우기<small>친밀도는 남아요</small></button>
            {/* 아동 안전 신고 — Play 아동 안전 표준의 "앱 내 신고" (09-12). 이 방에 대한 신고라 여기 남긴다. */}
            <a href={`mailto:az51826295@gmail.com?subject=${encodeURIComponent("두근도트 신고: " + who.name)}&body=${encodeURIComponent("어떤 문제인지 적어 주세요. 아동 안전 관련이면 24시간 안에 확인합니다.")}`}>신고하기<small>부적절한 내용·아동 안전 우려</small></a>
            <button onClick={() => { setMenu(false); setGuide(true); }}>도움말<small>이 방의 단추들</small></button>
            {/*
              09-29: [[kakao-placement-rule]] 은 방 메뉴를 여섯 줄 이하로 두라고 했는데 이게 일곱 번째다.
              그래도 여기 둔다 — 사장님이 **방 안에** 나가기를 두라고 하셨고, 나가기는 그 방 것이다.
              헷갈릴 자리라 위의 "지우기" 와 말을 분명히 갈라 뒀다: 나가기는 남고, 지우기는 없앤다.
            */}
            <button onClick={나가기} className="danger">나가기<small>방 목록에서 내려요 · 대화는 남아요</small></button>
            {/* 95회차 사장님 "몰아놓지 말고 분산": 계정·약관·계정 삭제는 친구 탭 ⚙ 설정으로, 채팅 목록·피드는 뒤로 가기와 아래 탭으로. */}
          </div>
        )}

        {/* ── 대화 ── */}
        {theme.wall && <img className="kk-wall" src={theme.wall} alt="" aria-hidden />}
        <div className="kk-log">
          {!lines.length && <div className="kk-day">{t("room_today", lang)}</div>}
          {shown.map((l, i) => {
            const prev = shown[i - 1];
            const label = dayLabel(l.at);
            const newDay = label && (!prev || dayLabel(prev.at) !== label);
            // 카톡처럼: 같은 사람이 연달아 말하면 이름은 첫 줄에만. 얼굴은 표정이 바뀌니 매번 둔다 — 그게 상품이다.
            const sameRun = prev && prev.role === l.role && !newDay;
            const isLast = i === shown.length - 1;
            // 카톡: 같은 사람이 같은 분에 연달아 말하면 시각은 **마지막 말에만**.
            const next = shown[i + 1];
            const showTime = !next || next.role !== l.role || clock(next.at) !== clock(l.at) || (dayLabel(next.at) !== label);
            // 카톡의 그 "1" — 상대가 아직 안 읽었다. 답이 오기 시작하면(글자가 흐르면) 사라진다.
            const unread = l.role === "user" && isLast && busy && !live;
            return (
              <div key={i} className={`kk-item${sameRun ? " run" : ""}`}>
                {newDay && <div className="kk-day">{label}</div>}
                {l.sticker && l.sticker.startsWith("user:") ? (
                  <div className="kk-row me">
                    <span className="kk-meta">{unread && <b className="kk-unread">1</b>}{showTime && <span className="kk-time">{clock(l.at)}</span>}</span>
                    {/* 11-10: 내가 보낸 것이 **그 사람 얼굴 이모티콘**이면 SVG 가 아니라 얼굴 그림이다. */}
                    {isFaceSticker(l.sticker.slice(5))
                      ? <img className="kk-face-emo" src={`/dot-sprites/${who.slug}/face/${faceEmotion(l.sticker.slice(5))}.png`} alt="" width={96} height={96} />
                      : <StickerSvg k={l.sticker.slice(5)} size={96} />}
                  </div>
                ) : l.sticker ? (
                  /* 스티커: 말풍선 없이 표정 그림만 크게 — 카톡 이모티콘 자리(89회차) */
                  <div className="kk-row them">
                    <div className="kk-face" style={{ visibility: "hidden" }} />
                    <img className="kk-sticker" src={who.sprites[l.sticker] ?? ""} alt={l.sticker} />
                  </div>
                ) : l.role === "user" ? (
                  <div className="kk-row me">
                    <span className="kk-meta">{unread && <b className="kk-unread">1</b>}{showTime && <span className="kk-time">{clock(l.at)}</span>}</span>
                    <div className="kk-bubble me">{l.content}</div>
                  </div>
                ) : parseGameHead(l.content) ? (
                  /* 놀이 말머리는 말풍선이 아니라 **가름줄**이다 — 날짜 줄과 같은 자리. */
                  <div className="kk-day kk-gameday">🎮 {GAME_LABEL[parseGameHead(l.content)!.game]}</div>
                ) : parseReading(l.content) ? (
                  /* 타로 — 말풍선이 아니라 **카드 세 장**으로 그린다. 글로만 두면 그냥 긴 말이 된다. */
                  <div className="kk-row them kk-tarot">
                    <div className="kk-face" style={{ visibility: "hidden" }} />
                    <div className="kk-said">
                      <div className="kk-name">{who.name}의 카드</div>
                      <TarotSpread 카드들={parseReading(l.content)!.카드} 관계={parseReading(l.content)!.관계} />
                    </div>
                  </div>
                ) : (
                  <div className="kk-row them">
                    {/* 프로필 사진 — **말풍선 바로 왼쪽.** 이 말을 할 때의 표정이 뜬다. 누르면 크게. */}
                    <button className={`kk-face${isLast ? " pop" : ""}`} onClick={() => setPeek("open")} aria-label={`${who.name} 프로필`}>
                      {/* 말풍선 옆은 **표정**(20:35 사장님 확정: "표정은 말풍선 옆에, 프로필 사진은 따로"). 사진은 목록·고르기·프로필 화면. */}
                      {face(l.emotion) ? <img src={face(l.emotion)} alt={who.name} /> : null}
                    </button>
                    <div className="kk-said">
                      {!sameRun && <div className="kk-name">{who.name}</div>}
                      {/* 96회차: 줄바꿈 하나 = 말풍선 하나(카톡 연타). 시각은 마지막 말풍선에만. */}
                      {splitBubbles(l.content).map((part, j, arr) => (
                        <div className="kk-pair" key={j}>
                          <div className="kk-bubble them">{part}</div>
                          {showTime && j === arr.length - 1 && <span className="kk-time">{clock(l.at)}</span>}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {/* 10-12: **메뉴에 있던 알림을 대화 안으로 꺼낸다.** 18명 중 0명이 켠 자리다.
              몇 마디 나눈 뒤 한 번만 묻고, 어느 쪽을 눌러도 다시 안 묻는다. */}
          {알림물음 && !busy && (
            <div className="kk-ask">
              <div className="kk-ask-body">
                자주 이야기하고 싶다면 알림을 켜 두세요.<br />
                <b>{who.name}</b>가 <b>먼저</b> 말을 걸어요.
              </div>
              <div className="kk-ask-btns">
                <button className="kk-ask-btn" onClick={() => { 알림그만(true); void togglePush(); }}>알림 켜기</button>
                <button className="kk-ask-later" onClick={() => 알림그만(true)}>나중에</button>
              </div>
            </div>
          )}
          {/**
            * 하트가 0 인 자리. 이 앱이 사람을 잃는 첫 자리이자, 이제 **돈이 들어오는 유일한 문**이다.
            *
            * 11-06 에 다시 바꿨다(사장님 "구독 없애고 하트로"). 파는 것이 없어졌으니 여기서 내미는
            * 것은 **출석(공짜)** 과 **광고** 둘뿐이다. 아침에 하트가 저절로 차지 않으므로
            * 새로 온 사람은 **이 카드를 먼저 만난다** — 그래서 제목·본문이 출석 전후로 갈린다.
            */}
          {signedIn && mounted && remaining <= 0 && !busy && (
            <LimitCard
              name={who.name} checkedIn={balance.출석함} checkinHearts={CHECKIN_HEARTS} checkinBusy={checkinBusy}
              adOpen={adOpen} adLeft={balance.adLeft} adBusy={adBusy} shop={shop}
              push={push} onCheckIn={checkIn} onAd={watchAd} onPush={togglePush} lang={lang}
            />
          )}
          {busy && (
            <div className="kk-row them">
              <div className="kk-face"><img src={face("neutral")} alt={who.name} /></div>
              <div className="kk-said">
                <div className="kk-name">{who.name}</div>
                {/* 흐르는 답도 줄바꿈에서 나눈다 — 앞 말풍선은 완성, 마지막에만 커서. */}
                {live
                  ? splitBubbles(live).map((part, j, arr) => (
                      <div className="kk-pair" key={j}>
                        <div className="kk-bubble them">{part}{j === arr.length - 1 && <span className="kk-cursor">▍</span>}</div>
                      </div>
                    ))
                  : <div className="kk-pair"><div className="kk-bubble them typing">● ● ●</div></div>}
              </div>
            </div>
          )}
          <div ref={endRef} />
        </div>

        {/* ── 아래 입력 ── */}
        {/* 칩(대화 미리 골라 주기)은 09-11 사장님 지시로 뺐다. 자료 chips 는 표에 남아 있다. */}
        {/* 10-28: "로그인하면 이어서" 라고 적어 뒀는데 **로그인 화면을 오늘 없앴다.**
            할 수 없는 일을 시키는 띠가 됐다. 지금 참인 것만 적는다 — 대화는 이 기기에
            남고, 폰을 바꾸면 안 따라온다. 화면 점검에서 잡혔다. */}
        {!signedIn && <div className="kk-warn">{t("room_device_note", lang)}</div>}
        {/* 카톡처럼: 답을 기다리는 동안에도 입력창은 열려 있다(보내기만 잠깐 막힌다). 줄이 늘면 네 줄까지 자란다. Enter 보내기, Shift+Enter 줄바꿈. */}
        {replyTo && (
          <div className="kk-quote">
            <img src={replyTo.image} alt="" />
            <div className="kk-quote-text"><b>{who.name}의 게시물을 보고</b><span>{replyTo.caption}</span></div>
            <button onClick={() => setReplyTo(null)} aria-label="답장 취소">×</button>
          </div>
        )}
        {/* 11-30 사장님 "채팅에서 게임 하도록 만들었는데 아무도 안 씀 · 존재를 모를 수 있음" — 이 방에서 세 마디 넘게 했고
            놀이를 한 번도 안 했으면 한 번 알려 준다. 누르면 놀이판이 열리고, ×로 닫으면 이 캐릭터 방에선 다시 안 뜬다. 돈 0. */}
        {/* 하트 0(출석 카드가 떠 있을 때)엔 안 띄운다 — 놀이도 하트를 쓰고, 카드와 겹친다(11-30 화면 확인). */}
        {mounted && signedIn && remaining > 0 && !놀이 && !놀이판열림 && !게임알림닫힘
          && lines.filter((l) => l.role === "user").length >= 3 && !lines.some((l) => parseGameHead(l.content)) && (
          <div className="kk-gamehint">
            <button className="kk-gamehint-go" onClick={() => { set놀이판열림(true); 게임알림닫기(); }}>
              {lang === "en" ? `🎮 You can play games with ${who.name} too — word chain, 20 questions…` : `🎮 ${who.name}랑 게임도 할 수 있어요 · 끝말잇기, 스무고개…`}
            </button>
            <button className="kk-gamehint-x" onClick={게임알림닫기} aria-label={lang === "en" ? "Close" : "닫기"}>×</button>
          </div>
        )}
        {/* 11-30 친구 초대 — 이 방에서 여덟 마디 넘게 했으면(좋아하는 사람) 한 번. 게임 알림과 겹치지 않게 그게 끝난 뒤. ×면 다시 안 뜸. */}
        {mounted && signedIn && !놀이 && !놀이판열림 && !초대알림닫힘 && (게임알림닫힘 || lines.some((l) => parseGameHead(l.content)))
          && lines.filter((l) => l.role === "user").length >= 8 && (
          <div className="kk-gamehint">
            <div style={{ flex: 1 }} onClick={초대알림닫기}><InviteButton name={who.name} lang={lang === "en" ? "en" : "ko"} /></div>
            <button className="kk-gamehint-x" onClick={초대알림닫기} aria-label={lang === "en" ? "Close" : "닫기"}>×</button>
          </div>
        )}
        {놀이판열림 && !놀이 && (
          <GamePicker 이름={who.name} 막힘={busy || remaining <= 0} 고르기={(g) => 놀이보내기({ game: g })}
            /* 타로는 하트를 안 쓰므로 하트 0 이어도 막지 않는다 — 막힘 조건을 따로 준다. */
            타로={타로 ? { ...타로, 바쁨: busy, 뽑기: () => void 타로뽑기() } : null} />
        )}
        {놀이 && <GameBand live={놀이} 막힘={busy || remaining <= 0} 보내기={(s) => 놀이보내기({ message: s })} />}
        {stickerOpen && (
          /*
            **이모티콘 서랍 — 해금 판** (11-10 사장님 "이모티콘을 해금 방식으로 바꾸라니까" · "기본은 별로다").
            기본 여섯 개(12×12 SVG)는 뺐다. 조잡했고, 아무나 쓰는 것이라 **가까워질 이유**가 되지 못했다.
            남은 것은 그 사람 표정 여섯 칸이고 **한 칸씩 열린다**(단계표는 stickers.ts 한 곳).

            카톡에서 가져온 자리는 그대로다: 글자 없는 격자 · 아래 띠 · 키보드만 한 높이.
            잠긴 칸은 흑백 + 자물쇠 + **몇 단계에 열리는지**를 칸 위에 적는다 — 흐리기만 하면 고장으로 읽힌다.
          */
          <div className="kk-stk">
            <div className="kk-stk-page">
              <div className="kk-stk-grid">
                {FACE_KEYS.map((e) => {
                  const 필요 = faceStage(e), 열림 = bond.stage >= 필요;
                  return (
                    <button key={e} className={열림 ? "" : "locked"}
                      onClick={() => 열림 ? send(`(${who.name}의 ${faceKo(e)} 이모티콘)`, `${FACE_PREFIX}${e}`) : setToast(lang === "en" ? `Opens at stage ${필요}` : `${필요}단계가 되면 열려요`)}
                      aria-label={faceKo(e)} disabled={busy || (열림 && remaining <= 0)}>
                      <img src={`/dot-sprites/${who.slug}/face/${e}.png`} alt="" width={62} height={62} />
                      {!열림 && <span className="kk-stk-need"><Lock />{lang === "en" ? `Stage ${필요}` : `${필요}단계`}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
            {/* 아래 띠 — 누구 것인지와 **얼마나 열렸는지**. 카톡의 묶음 탭 자리다. */}
            <div className="kk-stk-tabs">
              <button className="on" aria-label={`${who.name} 이모티콘`}>
                <img src={`/dot-sprites/${who.slug}/face/happy.png`} alt="" width={26} height={26} />
              </button>
              <span className="kk-stk-tabname">
                {who.name}
                <small>{lang === "en"
                  ? `${facesOpen(bond.stage)}/${FACE_KEYS.length} unlocked · 1 heart each`
                  : `${facesOpen(bond.stage)}/${FACE_KEYS.length} 열림 · 하나에 하트 1개`}</small>
              </span>
            </div>
          </div>
        )}
        {giftOpen && (
          <div className="kk-gifts">
            {/*
              09-30 사장님 "두쫀쿠 사주기 같이 선물을 선물하면 올라가게 해".
              횟수 제한 없음(09-30 "3번 풀어"). 좋아하는 걸 주면 두 배 — 어느 게 좋아하는 건지는 **안 알려 준다**.
              대화하다 알게 되는 것이 재미다(유나가 소금빵 얘기를 먼저 꺼낸다).
              11-10 사장님 "선물의 단위를 하트로 바꿔" — 값도 한도도 **하트**다. 그래서 여기 보이는 잔고는
              크레딧이 아니라 **오늘 남은 하트**(`remaining`)여야 한다. 크레딧을 보여 주면 눌리는데 서버가 막는다.
            */}
            <div className="kk-gifts-title">
              {lang === "en" ? `Give ${who.name} something` : `${who.name}에게 선물하기`}
              {/* 11-13 개발자 링크: 숫자는 9999 지만 센 값이 아니라 `∞` 로 적는다. */}
              <small>{balance.무제한 ? (lang === "en" ? "hearts ∞" : "하트 ∞")
                : lang === "en" ? `${remaining} hearts left` : `하트 ${remaining}개 남음`}</small>
            </div>
            <div className="kk-gifts-grid">
              {GIFTS.map((g) => {
                /* 10-28 사장님 "크레딧없는데 선물줄 수 있는거 고쳐".
                   값은 보여 주면서 **못 사는 것을 누를 수 있게** 뒀었다. 서버가 막아 주긴 했지만
                   사람에게는 눌리는 단추였고, 눌러 봐야 오류가 떴다. 못 사면 안 내민다. */
                const 못삼 = remaining < g.하트;
                return (
                  <button key={g.key} onClick={() => send(`🎁 ${g.name}`, undefined, g.key)} disabled={busy || 못삼}
                    title={못삼 ? (lang === "en" ? `You need ${g.하트 - remaining} more hearts` : `하트 ${g.하트 - remaining}개 더 필요해요`) : undefined}>
                    {/* 11-10 사장님 "두쫀쿠 사진도 뽑아서 넣어 다" — 그림은 키 이름으로 붙는다(표에 안 적는다). */}
                    <img className="kk-gift-img" src={`/dot-sprites/gift/${g.key}.png`} alt="" width={40} height={40} />
                    <span className="kk-gift-name">{g.name}</span>
                    {/* 값을 **누르기 전에** 보여 준다 — 누르고 나서 "모자라요" 는 속은 기분이 든다. */}
                    <span className="kk-gift-price">{lang === "en" ? `${g.하트}♥` : `하트 ${g.하트}`}</span>
                  </button>
                );
              })}
            </div>
            {/* 전부 못 사면 **왜 다 꺼져 있는지** 적는다 — 꺼진 단추만 있으면 고장으로 보인다. */}
            {GIFTS.every((g) => remaining < g.하트) && (
              <div className="kk-gifts-none">
                {lang === "en"
                  ? `Not enough hearts — the cheapest is ${Math.min(...GIFTS.map((g) => g.하트))}.`
                  : `하트가 모자라요 — 제일 싼 선물이 하트 ${Math.min(...GIFTS.map((g) => g.하트))}개예요.`}
              </div>
            )}
          </div>
        )}
        <div className="kk-input-row">
          <button className="kk-emo" aria-label="선물" onClick={() => { setGiftOpen((v) => !v); setStickerOpen(false); }} disabled={!mounted || !signedIn}>
            <svg width="22" height="22" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden>
              <path fill="currentColor" d="M3 1h2v1h-2zM7 1h2v1h-2zM2 2h1v2h-1zM5 2h2v2h-2zM9 2h1v2h-1zM0 4h12v3h-12zM1 7h10v5h-10z" />
              <path fill="var(--bar, #fff)" d="M5 4h2v8h-2z" opacity="0.55" />
            </svg>
          </button>
          {/* 11-09 놀이 — 방 메뉴는 이미 일곱 줄이라 더 못 넣는다([[kakao-placement-rule]] ≤6).
              스티커·선물과 같은 줄에 둔다: 셋 다 "말 대신 건네는 것" 이라 자리가 같다. */}
          <button className="kk-emo" aria-label="놀이" onClick={() => { set놀이판열림((v) => !v); setStickerOpen(false); setGiftOpen(false); }} disabled={!mounted || !signedIn || !!놀이}>
            <svg width="22" height="22" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden>
              <path fill="currentColor" d="M1 1h10v10h-10zM2 2v8h8v-8z" />
              <path fill="currentColor" d="M3 3h2v2h-2zM7 3h2v2h-2zM3 7h2v2h-2zM7 7h2v2h-2z" />
            </svg>
          </button>
          <button className="kk-emo" aria-label="스티커" onClick={() => { setStickerOpen((v) => !v); setGiftOpen(false); set놀이판열림(false); }} disabled={!mounted || !signedIn}>
            <svg width="22" height="22" viewBox="0 0 12 12" shapeRendering="crispEdges" aria-hidden><path fill="currentColor" d={USER_STICKERS.smile.path} fillRule="evenodd" /></svg>
          </button>
          <textarea
            ref={inputRef}
            value={text}
            rows={1}
            onChange={(e) => { setText(e.target.value); e.target.style.height = ""; e.target.style.height = Math.min(e.target.scrollHeight, 96) + "px"; }}
            onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); } }}
            placeholder={!mounted ? (lang === "en" ? "One moment…" : "잠시만요…")
              : remaining > 0 ? t("room_input", lang)
              /* 11-22: 출석 전엔 "다 썼어요" 가 거짓말이다 — 처음 온 사람은 하나도 안 썼다. */
              : !balance.출석함 ? (lang === "en" ? "Get hearts above ↑" : "위에서 하트 받기 ↑")
              : (lang === "en" ? "Out of hearts today" : "오늘 하트를 다 썼어요")}
            disabled={!mounted || remaining <= 0 || !signedIn}
            className="kk-input"
            maxLength={200}
            enterKeyHint="send"
          />
          <button
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => send()}
            disabled={!mounted || busy || !text.trim() || remaining <= 0 || !signedIn}
            className={`kk-send${text.trim() && !busy ? " ready" : ""}`}
            aria-label="보내기"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden><path d="M12 19V5" /><path d="M5 12l7-7 7 7" /></svg>
          </button>
        </div>
        {/**
          * 남은 하트 — **늘 보인다** (11-06 사장님: "하트수 10 주어지는 거야").
          *
          * 전에는 `remaining <= 10` 일 때만 그렸다("얼마 안 남았을 때만"). 그건 무료가 30 이던
          * 때의 조건인데 10-25 에 한도를 10 으로 내려서 **이미 늘 보이고 있었다** — 조건만 남아
          * 읽는 사람을 속이고 있었다. 이제 하트는 쓰는 값이라 숨기지 않는다:
          * 줄어드는 것이 보여야 광고를 볼 이유가 생긴다.
          */}
        {mounted && signedIn && remaining > 0 && (
          <div className="kk-foot">{balance.무제한 ? (lang === "en" ? "Dev link · hearts ∞" : "개발자 링크 · 하트 ∞")
            /* 11-30 무제한 구독: 하루 300 은 상한일 뿐 — 화면엔 "무제한" 만. */
            : balance.구독까지 ? (lang === "en" ? "Unlimited" : "무제한 대화 중")
            : lang === "en"
            ? `${remaining} ${remaining === 1 ? "heart" : "hearts"} left today${bond.streakDays >= 2 ? ` · ${bond.streakDays}-day streak` : ""}`
            : `하트 ${remaining}개 남았어요${bond.streakDays >= 2 ? ` · ${bond.streakDays}일 연속` : ""}`}</div>
        )}
        {/**
          * **광고는 벽 앞에 둔다** (11-06 사장님: "광고로 주로 벌 거고").
          *
          * 전에는 광고 단추가 **한도 카드 안에만** 있었다. 그런데 장부를 세 보니 최근 30일
          * 한도에 닿은 날이 **0일**(사람 16명·쓴 날 17일·턴 51회)이다 — 즉 **아무도 볼 수 없는
          * 자리**였고, 스위치를 켜도 노출이 0 이다([[dot-ad-reward]]). 그래서 하트가
          * `AD_NUDGE_AT` 개 아래로 내려가면 방 안에서 미리 보인다. 벽에 닿기 전이라 볼 사람이 생긴다.
          *
          * 잃는 것도 적는다: 한도 카드는 구독으로 가는 **유일한 문**인데 여기서 하트를 채우면
          * 그 문을 보는 사람이 줄어든다. 지금 장부로는 구독 0건·광고 0건이라 잃을 것이 없지만,
          * 구독이 팔리기 시작하면 이 자리를 **다시 재야 한다.**
          */}
        {mounted && signedIn && adOpen && balance.adLeft > 0 && remaining > 0 && remaining <= AD_NUDGE_AT && (
          <AdNudge adLeft={balance.adLeft} adBusy={adBusy} onAd={watchAd} lang={lang} />
        )}
        {/* 11-30: "하트 사기" 도 벽 앞에서 — 지금까지는 하트가 0 이 된 카드 안에만 있었는데, 30일 동안
            한도에 닿은 날이 0~1일이라 **아무도 못 보는 단추**였다(engine/work/promo/dot-pay-ideas.md 2번).
            광고 단추와 같은 문턱(AD_NUDGE_AT)에서 같이 보인다. 웹 결제가 열려 있을 때만(shop). */}
        {mounted && signedIn && shop && !balance.구독까지 && remaining > 0 && remaining <= AD_NUDGE_AT && <BuyNudge remaining={remaining} lang={lang} />}
        {/* 12-01 사장님 "3일 무료체험이라고 알려줘야지 처음 온 사람한테" — 로그인 안 한 손님에게만, 무제한 중이 아닐 때. 로그인하면 준다(lib/dot/trial.ts). */}
        {mounted && signedIn && !account.linked && !balance.구독까지 && (
          <a className="kk-foot-ad kk-foot-buy" href="/dot/login">
            {lang === "en" ? "🎁 Sign in — 3 days of unlimited chat, free" : "🎁 로그인하면 무제한 대화 3일 무료"}
          </a>
        )}
      </div>

      {toast && <div className="kk-toast">{toast}</div>}

      {guide && (
        <div className="kk-peek" onClick={closeGuide} role="dialog" aria-label="도움말">
          <div className="kk-peek-card kk-guide" onClick={(e) => e.stopPropagation()}>
            {/* 10-29: 이 판은 **영어 화면에서도 한국어로 떴다**. 처음 온 사람에게 제일 먼저 뜨는 판인데
                자가 못 봤다 — 안 열린 판은 0 으로 세진다([[ruler-scope-must-match-product]]). */}
            <div className="kk-peek-name">{lang === "en" ? "How this room works" : "이 방 쓰는 법"}</div>
            {lang === "en" ? (
              <ul>
                <li>Tap the <b>face</b> for {who.name}&apos;s photos and profile</li>
                <li><b>★★☆☆☆</b> is closeness — it fills as you talk, and the voice and the face change with it</li>
                <li><b>😊</b> send a sticker · <b>≡</b> notifications and wallpaper</li>
                <li>Turn notifications on and {who.name} messages you <b>first</b></li>
                <li>One message costs <b>one heart</b> — check in for {CHECKIN_HEARTS}, watch an ad for 1 more (up to {limit} a day)</li>
              </ul>
            ) : (
              <ul>
                <li><b>얼굴</b>을 누르면 {who.name}의 사진·프로필</li>
                <li><b>★★☆☆☆</b>는 친밀도 — 이야기할수록 차고, 말투와 표정이 바뀌어요</li>
                <li><b>😊</b> 스티커 보내기 · <b>≡</b> 알림·배경 바꾸기</li>
                {/* 11-09: 놀이를 넣고 도움말을 안 고치면 **아무도 못 찾는다** — 단추는 아이콘뿐이다. */}
                <li><b>🎲</b> 같이 놀기 — 끝말잇기·스무고개·두 진실 한 거짓·초성 퀴즈</li>
                <li>알림을 켜면 {who.name}{iGa(who.name)} <b>먼저</b> 말을 걸어요</li>
                {/* 10-29: **30 은 옛 숫자다**(10-25 에 10 으로 내렸다). 안내판만 고치지 않고 남아
                    새로 온 사람에게 석 달째 거짓말을 하고 있었다 — 숫자는 상수에서 읽는다. */}
                {/* 11-06: 한 앱에 하트가 셋이 됐다(대화권·친밀도·좋아요). 사장님이 "니가 해" 라 하셔서
                    **하트는 대화권 하나만** 쓰기로 가르고, 친밀도는 ★☆(단계로 읽힌다), 피드 쪽은
                    글자를 "좋아요" 로 바꿨다(아이콘 ♡ 는 보편이라 그대로). */}
                {/* 11-06: 전에 "하루 30번" 을 안 고쳐 석 달 거짓말을 했다. 숫자도 **길도** 상수에서 읽는다. */}
                <li>한 번 말할 때 <b>하트 1개</b> — 출석하면 {CHECKIN_HEARTS}개, 광고 보면 1개씩 (하루 {limit}개까지)</li>
                {/* 11-10 사장님 "선물의 단위를 하트로 바꿔" — 값이 같은 지갑에서 나가니 여기에도 적는다. */}
                <li>선물은 <b>하트 {Math.min(...GIFTS.map((g) => g.하트))}~{Math.max(...GIFTS.map((g) => g.하트))}개</b> — 좋아하는 걸 주면 친밀도가 두 배로 올라요</li>
              </ul>
            )}
            <button className="kk-peek-close" onClick={closeGuide}>{lang === "en" ? "Got it" : "알겠어요"}</button>
          </div>
        </div>
      )}
      {linkOpen && (
        <div className="kk-peek" onClick={() => setLinkOpen(false)} role="dialog" aria-label="계정 연결">
          <div className="kk-peek-card kk-link" onClick={(e) => e.stopPropagation()}>
            <div className="kk-peek-name">계정 연결하기</div>
            {/* 226회차 09-28 사장님 "구글로그인으로 바꿔 회원가입빼고".
                구글이 켜져 있으면 **구글만** 내민다. 안 켜져 있으면 옛 길(이메일)을 그대로 둔다 —
                09-28 현재 두근도트 Supabase 에 구글이 꺼져 있고, 이미 이메일로 붙은 사람이 13명이라
                화면만 바꾸면 **아무도 연결 못 한다.** 켜지는 순간 저절로 바뀐다. */}
            {구글가능 === null ? (
              <p className="kk-link-help">잠시만요…</p>
            ) : 구글가능 ? (
              <>
                <p className="kk-link-help">지금까지의 대화와 친밀도가 구글 계정에 붙어요. 폰을 바꿔도 그대로예요.</p>
                {linkErr && <div className="kk-link-err">{linkErr}</div>}
                <button className="kk-link-go" onClick={구글로연결} disabled={linkBusy}>{linkBusy ? "여는 중…" : "구글로 계속하기"}</button>
              </>
            ) : (
              <>
                <p className="kk-link-help">지금까지의 대화와 친밀도가 이 이메일에 붙어요. 폰을 바꿔도 로그인하면 그대로예요.</p>
                <input type="email" placeholder="이메일" value={linkEmail} onChange={(e) => setLinkEmail(e.target.value)} autoComplete="email" inputMode="email" />
                <input type="password" placeholder="비밀번호 (8자 이상)" value={linkPw} onChange={(e) => setLinkPw(e.target.value)} autoComplete="new-password" />
                {linkErr && <div className="kk-link-err">{linkErr}</div>}
                <button className="kk-link-go" onClick={linkAccount} disabled={linkBusy || !linkEmail || linkPw.length < 8}>{linkBusy ? "연결하는 중…" : "연결"}</button>
              </>
            )}
          </div>
        </div>
      )}
      {themeOpen && (
        <div className="kk-peek" onClick={() => setThemeOpen(false)} role="dialog" aria-label="배경·말풍선">
          <div className="kk-peek-card" onClick={(e) => e.stopPropagation()}>
            <div className="kk-peek-name">배경</div>
            <div className="kk-themes">
              {Object.entries(THEMES).map(([k, t]) => (
                <button key={k} className={`kk-theme${k === themeKey ? " on" : ""}`} onClick={() => pickTheme(k)}
                  style={{ background: t.wall ? `url(${t.wall}) center/cover` : t.bg, borderColor: t.line, imageRendering: "pixelated" }} aria-label={t.name}>
                  {!t.wall && <span className="kk-theme-them" style={{ background: t.them }} />}
                  {!t.wall && <span className="kk-theme-me" style={{ background: t.me }} />}
                  <span className="kk-theme-name" style={{ color: t.ink, textShadow: t.wall ? "0 1px 0 #000" : "none" }}>{t.name}</span>
                </button>
              ))}
              {/* 11-10: 그 사람 배경은 **3단계부터**. 잠겼을 때도 보여 준다 — 안 보이면 받을 것이 있는 줄도 모른다. */}
              {캐릭터배경 && (
                <button className={`kk-theme${themeKey === CHAR_THEME_KEY ? " on" : ""}${bond.stage < WALLPAPER_STAGE ? " locked" : ""}`}
                  onClick={() => bond.stage >= WALLPAPER_STAGE ? pickTheme(CHAR_THEME_KEY) : setToast(`${WALLPAPER_STAGE}단계가 되면 열려요`)}
                  style={{ background: `url(${캐릭터배경.wall}) center/cover`, borderColor: 캐릭터배경.line, imageRendering: "pixelated" }}
                  aria-label={캐릭터배경.name}>
                  <span className="kk-theme-name" style={{ color: 캐릭터배경.ink, textShadow: "0 1px 0 #000" }}>
                    {bond.stage < WALLPAPER_STAGE ? `${WALLPAPER_STAGE}단계에 열려요` : 캐릭터배경.name}
                  </span>
                </button>
              )}
            </div>
            <div className="kk-peek-name" style={{ marginTop: 14 }}>말풍선</div>
            <div className="kk-bubbles">
              {Object.entries(BUBBLES).map(([k, b]) => (
                <button key={k} className={`kk-bubble-pick${k === bubbleKey ? " on" : ""} ${b.cls}`} onClick={() => pickBubble(k)}>
                  <span className="kk-bubble them">안녕</span>
                  <span className="kk-bubble me">응!</span>
                  <small>{b.name}</small>
                </button>
              ))}
            </div>
            <button className="kk-peek-close" onClick={() => setThemeOpen(false)}>닫기</button>
          </div>
        </div>
      )}

      {/* 얼굴을 누르면 **프로필 사진**(21:06 사장님 "이거 없애고 사진 넣으라고" — 표정 12장 판은 뺐다). */}
      {peek && (
        <div className="kk-peek" onClick={() => setPeek(null)} role="dialog" aria-label={`${who.name}`}>
          <div className="kk-peek-card" onClick={(e) => e.stopPropagation()}>
            {who.photos?.[0] ? <img className="kk-peek-photo" src={who.photos[0].url} alt={who.name} /> : <img src={face("neutral")} alt={who.name} />}
            <div className="kk-peek-name">{who.name}</div>
            <div className="kk-peek-stage">{"★".repeat(bond.stage)}{"☆".repeat(Math.max(0, 5 - bond.stage))} · {STAGE_WORD[bond.stage] ?? ""}</div>
            {(who.photos?.length ?? 0) > 1 && (
              <div className="kk-peek-photos">
                {who.photos!.map((p, i) => <img key={i} src={p.url} alt="" />)}
              </div>
            )}
            <a className="kk-peek-go" href={`/dot/${who.slug}/profile`}>프로필 보기</a>
            <button className="kk-peek-close" onClick={() => setPeek(null)}>닫기</button>
          </div>
        </div>
      )}
    </div>
  );
}

const STAGE_WORD = ["", "처음 보는 사이", "아는 사이", "친한 사이", "가까운 사이", "아주 가까운 사이"];

/**
 * 배경·말풍선 테마 — 09-11 사장님 "배경화면 변경, 말풍선 변경".
 * 카톡의 그 설정이다. **브라우저에만 저장한다**(localStorage): 취향은 서버가 알 필요가 없고,
 * 오늘처럼 DB 가 막힌 날에도 바뀌어야 한다. 색은 전부 도트 세계 안에서 — 그라데이션 없음.
 */
type Theme = { bg: string; bar: string; line: string; them: string; me: string; meText: string; ink: string; name: string;
  /** 상대 말풍선 글자색(어두운 말풍선이면 흰색). 없으면 검정. */
  themText?: string;
  /** 도트 그림 배경(public/wallpapers). 있으면 bg 위에 깔린다. */
  wall?: string };
/**
 * 09-11 사장님: "배경화면 도트로 몇 개 만들고 선택할 수 있게, 말풍선도."
 * 그림 배경은 `engine/tools/dot_wallpapers.mts` 가 만든 160×240 도트(≈10KB). 위에 얹히는 글자·말풍선이 읽히도록
 * 그림은 살짝 어둡게 뽑았고, 이름·시각 글자는 그림 위에서 흰색으로 바뀐다(`.has-wall`).
 */
const THEMES: Record<string, Theme> = {
  /**
   * **기본은 검정** (11-10 사장님: *"기본배경을 검정으로 바꿔, 표절 시비 걸리겠다"*).
   *
   * 전에는 `#b2c7d9` 하늘색 바탕 + `#fee500` 노란 말풍선이었다 — 그 두 색이 **카톡 그 자체**다.
   * 자리(아래 탭·격자)는 흔한 모양이라 따라도 되지만 **색은 상표에 가깝다.** 배치는 남기고 색을 뗀다.
   * 내 말풍선은 이 앱 색(보라 `#6b5bd2`)으로 — 노랑을 옮겨 놓으면 뗀 게 아니다.
   */
  dark:   { name: "기본",   bg: "#101014", bar: "#17171f", line: "#2b2b36", them: "#23232e", themText: "#eceaf4", me: "#6b5bd2", meText: "#ffffff", ink: "#eceaf4" },
  night:  { name: "밤",     bg: "#1b2230", bar: "#232c3d", line: "#3a4660", them: "#2c3648", me: "#ffd479", meText: "#241b0a", ink: "#e9edf2" },
  peach:  { name: "복숭아", bg: "#f6d8cf", bar: "#efc4b7", line: "#d9a89a", them: "#fffaf7", me: "#ff9db0", meText: "#3a1520", ink: "#2b1a17" },
  mint:   { name: "민트",   bg: "#cfe9dd", bar: "#b9dccb", line: "#8fbfa6", them: "#ffffff", me: "#b7f0c4", meText: "#12331d", ink: "#12241a" },
  paper:  { name: "종이",   bg: "#efe8d8", bar: "#e3d9c3", line: "#c9b995", them: "#fffdf7", me: "#f2dd8a", meText: "#3a2f10", ink: "#2b2418" },
  pixel:  { name: "도트",   bg: "#120e1c", bar: "#241b38", line: "#5a4a80", them: "#f2e9d8", me: "#ff8fa8", meText: "#2a1020", ink: "#f2e9d8" },
  // ── 도트 그림 ──
  // 09-11 사장님 "배경과 맞춰서 말풍선 구성": 배경마다 상대·내 말풍선 색을 짝지었다. 흰+노랑을 아무 데나 얹으면 스티커처럼 뜬다.
  nightsky: { name: "밤하늘", wall: "/wallpapers/night.png",  bg: "#141a2e", bar: "rgba(20,26,46,.9)", line: "#3b4a70", them: "#243352", themText: "#eef2ff", me: "#ffd166", meText: "#1e1600", ink: "#f2f5ff" },
  sakura: { name: "벚꽃",   wall: "/wallpapers/sakura.png", bg: "#e9c9cf", bar: "rgba(255,245,247,.92)", line: "#b98590", them: "#fffafb", themText: "#2b1a1f", me: "#ff9db0", meText: "#3a1520", ink: "#2b1a1f" },
  rain:   { name: "비",     wall: "/wallpapers/rain.png",   bg: "#2b3542", bar: "rgba(43,53,66,.9)", line: "#56657a", them: "#334253", themText: "#f1f5f9", me: "#f5c04a", meText: "#231a00", ink: "#eef2f7" },
  sunset: { name: "노을",   wall: "/wallpapers/sunset.png", bg: "#5a3a52", bar: "rgba(90,58,82,.9)", line: "#93688a", them: "#4a2f45", themText: "#fff3ea", me: "#ffb36b", meText: "#2a1400", ink: "#fff3ea" },
  room:   { name: "내 방",  wall: "/wallpapers/room.png",   bg: "#2a2230", bar: "rgba(42,34,48,.9)", line: "#5a4a68", them: "#3d3240", themText: "#f4ecdf", me: "#ffcf7a", meText: "#241b0a", ink: "#f4ecdf" },
  store:  { name: "편의점", wall: "/wallpapers/store.png",  bg: "#1b2330", bar: "rgba(27,35,48,.9)", line: "#465569", them: "#28364a", themText: "#eef3fa", me: "#ffe066", meText: "#231d00", ink: "#eef3fa" },
};
/** 말풍선 모양. 전부 CSS 다 — 그림값이 안 든다. */
const BUBBLES: Record<string, { name: string; cls: string }> = {
  kakao: { name: "기본",     cls: "bub-kakao" },
  pixel: { name: "도트",     cls: "bub-pixel" },
  rpg:   { name: "대화창",   cls: "bub-rpg" },
  round: { name: "둥근",     cls: "bub-round" },
};
/**
 * **3단계에 열리는 그 사람의 배경** (11-10 사장님 기획). 키는 하나(`char`)고, 그림만 방마다 다르다 —
 * 열 벌을 THEMES 에 박으면 사람이 늘 때마다 여기도 늘어난다.
 */
export const WALLPAPER_STAGE = 3;
const CHAR_THEME_KEY = "char";
const CHAR_THEME: Theme = { name: "", bg: "#241c30", bar: "rgba(36,28,48,.9)", line: "#5a4a68", them: "#3a3048",
  themText: "#f4ecdf", me: "#ffcf7a", meText: "#241b0a", ink: "#f4ecdf" };
const BUBBLE_KEY = "dot-bubble";
const THEME_KEY = "dot-theme";

/** "오후 9:17". 브라우저에서만 부른다(위 `mounted` 설명 참고). */
/** 한국 시간 자정까지 "N시간 M분". 한도는 한국 날짜로 초기화된다(dot_usage.day). */
/**
 * 한도 카드 — **따로 꺼내 둔 이유는 재려고다**(11-04).
 *
 * 이 카드는 `mounted` 가 참일 때만 그려진다(하이드레이션 안전장치). 그래서 서버 렌더로는
 * 영영 안 나오고, **단추가 그려지는지 사진으로 확인할 길이 없었다.** 조각으로 꺼내면
 * `engine/tools/dot_limit_card_shot.mts` 가 **제품 컴포넌트 그대로** 그려서 잰다 —
 * HTML 을 베껴 적는 자는 제품이 바뀐 날 사진만 맞는다.
 *
 * 들어오는 값만 보고 그린다(상태 없음). 누르면 할 일은 부모가 준다.
 */
/**
 * **하트가 적을 때 미리 뜨는 광고 단추** (11-06).
 *
 * 왜 조각으로 꺼냈나: 방 안에서는 `mounted` 가 참일 때만 그려져서 **서버 렌더에 안 나온다** —
 * 자(`dot_room_shot`)가 못 보는 칸이 되고, 안 본 화면은 0 으로 세진다([[zero-can-mean-i-cannot-see]]).
 * `LimitCard` 를 꺼낸 것과 같은 까닭이다. 자는 이걸 그려서 크기를 재고, 제품은 같은 조각을 쓴다.
 */
export function AdNudge({ adLeft, adBusy, onAd, lang = "ko" }: { adLeft: number; adBusy: boolean; onAd: () => void; lang?: Lang }) {
  const en = lang === "en";
  return (
    <button className="kk-foot-ad" onClick={onAd} disabled={adBusy}>
      {adBusy ? (en ? "Loading ad…" : "광고를 불러오는 중…") : en ? `Watch an ad for +${AD_REFILL_TURNS} heart (${adLeft} left today)` : `광고 보고 하트 +${AD_REFILL_TURNS} (오늘 ${adLeft}번 더)`}
    </button>
  );
}

/** 하트가 얼마 안 남았을 때 방 안에 보이는 "하트 사기" (11-30). 광고 단추 옆자리, 같은 생김새. */
export function BuyNudge({ remaining, lang = "ko" }: { remaining: number; lang?: Lang }) {
  const en = lang === "en";
  return (
    <a className="kk-foot-ad kk-foot-buy" href="/dot/pay">
      {/* 남은 개수는 바로 위 줄("하트 N개 남았어요")이 이미 말한다 — 두 번 쓰지 않는다. */}
      {en ? "Get more hearts" : "하트 더 사기"}
    </a>
  );
}

/**
 * 하트가 0일 때 뜨는 카드 — **이제 두 얼굴이다** (11-06 사장님 "하트로 가자 … 매일 5개 출석체크 하면 줘").
 *
 *  · 오늘 **출석 전**: 하트를 받는 자리다. 자동 지급이 없어졌으니 여기가 **말을 걸 수 있게 되는 문**이다.
 *  · 출석했는데 다 씀: 광고로 더 받거나, 내일을 기다리거나, 알림을 켠다.
 *
 * 구독 단추는 11-06 에 뺐다 — 파는 것이 없다.
 */
export function LimitCard({
  name, checkedIn, checkinHearts, checkinBusy, adOpen, adLeft, adBusy, push, onCheckIn, onAd, onPush, lang = "ko", shop = false,
}: {
  shop?: boolean;
  /** 11-22 "다 영어로" — 영어 화면에서는 카드 글도 영어. 자(dot_room_shot)는 안 넘기니 한국어 그대로. */
  lang?: Lang;
  name: string; checkedIn: boolean; checkinHearts: number; checkinBusy: boolean;
  adOpen: boolean; adLeft: number; adBusy: boolean;
  /** 알림 상태(`on`·`denied`·`unsupported`·아직 모름 `null`). 꺼낼 때 그대로 옮긴 조건이다. */
  push: string | null; onCheckIn: () => void; onAd: () => void; onPush: () => void;
}) {
  const en = lang === "en";
  return (
    <div className="kk-limit">
      <div className="kk-limit-title">{checkedIn ? (en ? "That's it for today" : "오늘 이야기는 여기까지") : (en ? "Grab today's hearts" : "오늘 하트를 받아 가세요")}</div>
      <div className="kk-limit-body">
        {en
          ? (checkedIn ? LIMIT_COPY_EN.본문 : LIMIT_COPY_EN.출석본문)
          : (checkedIn ? LIMIT_COPY.본문.replace(/\{name\}/g, name) : LIMIT_COPY.출석본문.replace(/\{name\}/g, name))}
      </div>
      {!checkedIn && (
        <button className="kk-limit-btn" onClick={onCheckIn} disabled={checkinBusy}>
          {checkinBusy ? (en ? "Getting hearts…" : "받는 중…") : en ? `Check in for ${checkinHearts} hearts` : `출석하고 하트 ${checkinHearts}개 받기`}
        </button>
      )}
      {checkedIn && (
        <div className="kk-limit-note alt">
          {en ? <>Or just wait — you can check in again in <b>{untilReset(lang)}</b>.</> : <>그냥 기다려도 돼요 — <b>{untilReset()}</b> 뒤에 또 출석할 수 있어요.</>}
        </div>
      )}
      {/**
        * 광고는 **안내문 아래**다 (11-05 사장님 지시). 출석 전에는 출석 단추가 위고 광고가 아래다 —
        * 공짜(출석)를 먼저 만나야 광고가 "더 필요할 때" 로 읽힌다.
        * 스위치가 꺼졌거나 오늘 다 봤으면 **그리지 않는다** — 누르면 503 이 오는 단추는 안 둔다.
        */}
      {adOpen && adLeft > 0 && (
        <button className="kk-limit-ad" onClick={onAd} disabled={adBusy}>
          {adBusy ? (en ? "Loading ad…" : "광고를 불러오는 중…") : en ? LIMIT_COPY_EN.광고단추(adLeft) : LIMIT_COPY.광고단추(adLeft)}
        </button>
      )}
      {/* 11-22: 출석한 뒤 다 쓴 사람에게만 — 출석 전에는 공짜가 먼저다. */}
      {shop && checkedIn && (
        <a className="kk-limit-ad kk-limit-buy" href="/dot/pay">{en ? "Get more hearts" : "하트 사기"}</a>
      )}
      {push !== "unsupported" && push !== "on" && (
        <button className="kk-limit-link" onClick={onPush}>{en ? `Let ${name} text you first tomorrow` : <>내일 {name}{iGa(name)} 먼저 말 걸게 하기</>}</button>
      )}
      {push === "on" && <div className="kk-limit-note">{en ? `${name} will text you first tomorrow` : <>내일 {name}{iGa(name)} 먼저 말을 걸어요</>}</div>}
    </div>
  );
}

/** LIMIT_COPY 의 영어판(11-22) — 같은 말투(캐릭터가 하는 말)로. */
const LIMIT_COPY_EN = {
  본문: "That's all for today… I wish I could hear more. Could you watch one ad for me?",
  출석본문: "You're here. I was waiting — grab your hearts first, then we can talk.",
  광고단추: (남음: number) => `Watch an ad for ${AD_REFILL_TURNS} heart (${남음} left today)`,
};

function untilReset(lang: Lang = "ko"): string {
  const now = Date.now();
  const kst = new Date(now + 9 * 3_600_000);
  const nextMidnightKst = Date.UTC(kst.getUTCFullYear(), kst.getUTCMonth(), kst.getUTCDate() + 1) - 9 * 3_600_000;
  const min = Math.max(1, Math.round((nextMidnightKst - now) / 60_000));
  if (lang === "en") return min >= 60 ? `${Math.floor(min / 60)}h ${min % 60}m` : `${min}m`;
  return min >= 60 ? `${Math.floor(min / 60)}시간 ${min % 60}분` : `${min}분`;
}

function hhmm(iso: string, lang: Lang = "ko"): string {
  const d = new Date(iso);
  const h = d.getHours();
  const hh = h % 12 === 0 ? 12 : h % 12;
  const mm = String(d.getMinutes()).padStart(2, "0");
  /* 말풍선마다 하나씩 붙는 글이라, 여기 하나가 한국어면 화면 전체가 번역이 덜 된 것처럼 보인다. */
  if (lang === "en") return `${hh}:${mm} ${h < 12 ? "AM" : "PM"}`;
  return `${h < 12 ? "오전" : "오후"} ${hh}:${mm}`;
}

/**
 * 카톡 배치 + 도트 껍데기.
 *   - 바탕 #b2c7d9, 상대 말풍선 흰색(왼쪽), 내 말풍선 노랑(오른쪽) — 카톡 그대로.
 *   - 모서리 둥글기는 살짝만(2px). 0 으로 두면 카톡처럼 안 보이고, 크게 두면 도트가 깨진다.
 *   - 글꼴 Galmuri, 프로필은 image-rendering:pixelated — 여기가 '도트' 를 지킨다.
 */
const CSS = `
/* 09-11 사장님: "UI 좀… 조잡함. 깔끔하고 모던하게."
 * 캐릭터·배경 그림만 도트로 두고, 껍데기는 요즘 메신저처럼: Pretendard, 18px 말풍선, 얇은 선, 옅은 그림자.
 * 도트 글꼴을 UI 전체에 깔았던 것이 조잡함의 절반이었다. */
* { box-sizing:border-box; }
.kk-root { min-height:100dvh; background:#0b0f14; display:flex; align-items:flex-start; justify-content:center;
  font-family:"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", Roboto, sans-serif;
  color:#111; -webkit-font-smoothing:antialiased; }
.kk-boot { padding:40px; color:#eee; }

.kk-phone { width:100%; max-width:430px; height:100dvh; max-height:940px; position:relative; overflow:hidden;
  background:var(--bg, #dfe8f1); color:var(--ink, #111); display:flex; flex-direction:column; }

/* 위 띠 */
.kk-bar { display:flex; align-items:center; gap:10px; height:56px; padding:0 8px 0 4px;
  background:var(--bar, rgba(255,255,255,.92)); backdrop-filter:blur(8px); border-bottom:1px solid rgba(0,0,0,.06); }
.kk-back { width:40px; height:40px; display:flex; align-items:center; justify-content:center; border-radius:50%;
  font-size:26px; line-height:1; color:var(--ink, #222); text-decoration:none; }
.kk-back:active { background:rgba(0,0,0,.06); }
.kk-title { flex:1; font-size:17px; font-weight:600; letter-spacing:-.2px; }
/* 하트는 **누르면 프로필로 가는 링크**다. 글자 높이대로 두면 17px 라 손가락이 못 맞힌다
   (11-06 화면 점검, WCAG 2.5.8 은 24×24 가 최소). 띠의 다른 단추(40px)와 같은 높이로 맞춘다 —
   배경이 없는 링크라 눈에는 그대로 보이고 누를 자리만 커진다. */
.kk-hearts { color:#ff5c7a; font-size:13px; letter-spacing:1px;
  display:flex; align-items:center; min-height:40px; }
.kk-more { width:40px; height:40px; border-radius:50%; background:none; border:none; font-size:24px; line-height:1; color:var(--ink, #222); cursor:pointer; }
.kk-more:active { background:rgba(0,0,0,.06); }
.kk-menu { position:absolute; right:10px; top:60px; z-index:5; background:#fff; border-radius:14px; min-width:210px;
  box-shadow:0 10px 30px rgba(0,0,0,.18), 0 1px 0 rgba(0,0,0,.04); overflow:hidden; display:flex; flex-direction:column; padding:6px; }
.kk-menu button, .kk-menu a { text-align:left; background:none; border:none; padding:11px 12px; border-radius:10px;
  font:inherit; font-size:14px; color:#141414; cursor:pointer; text-decoration:none; display:flex; flex-direction:column; gap:2px; }
.kk-menu button:active, .kk-menu a:active { background:#f2f4f7; }
.kk-menu small { font-size:12px; color:#8a8f98; }
.kk-menu button.danger { color:#d33d5a; }
.kk-menu a.muted { color:#5c6570; }
.kk-pay { text-align:center; }
.kk-guide ul { text-align:left; margin:12px 0 0; padding-left:18px; font-size:14px; line-height:1.8; color:#3c434b; }
.kk-guide b { color:#111; }
.kk-pay-badge { display:inline-block; font-size:11px; font-weight:600; color:#fff; background:#ff5c7a; border-radius:999px; padding:3px 10px; margin-bottom:6px; }
.kk-pay-list { text-align:left; margin:12px 0 0; padding-left:18px; font-size:14px; line-height:1.7; color:#3c434b; }
.kk-pay-price { font-size:22px; font-weight:700; margin-top:14px; color:#111; }
.kk-pay-go { margin-top:10px; width:100%; padding:13px; background:#ff5c7a; color:#fff; border:none; border-radius:12px; font:inherit; font-size:15px; font-weight:600; cursor:pointer; }
.kk-pay-note { font-size:12px; color:#8a8f98; margin-top:8px; }
.kk-link { display:flex; flex-direction:column; gap:10px; }
.kk-link-help { margin:0; font-size:13px; color:#5c6570; line-height:1.55; }
.kk-link input { padding:12px 14px; border:1px solid rgba(0,0,0,.12); border-radius:12px; background:#fafbfc; font:inherit; font-size:15px; color:#141414; outline:none; }
.kk-link input:focus { border-color:#ff5c7a; background:#fff; }
.kk-link-err { font-size:13px; color:#b4233d; }
.kk-link-go { padding:13px; background:#6b5bd2; color:#ffffff; border:none; border-radius:12px; font:inherit; font-size:15px; font-weight:600; cursor:pointer; }
.kk-link-go:disabled { background:#eceff3; color:#a3aab3; }

/* 대화 */
.kk-log { flex:1; min-height:0; overflow-y:auto; padding:12px 10px 16px; display:flex; flex-direction:column; gap:10px; position:relative; z-index:1; }
.kk-wall { position:absolute; inset:0; width:100%; height:100%; object-fit:cover; image-rendering:pixelated; z-index:0; pointer-events:none; }
.kk-bar, .kk-chips, .kk-warn, .kk-input-row, .kk-foot, .kk-limit { position:relative; z-index:1; }
.has-wall .kk-name, .has-wall .kk-time { color:#fff; opacity:.95; text-shadow:0 1px 2px rgba(0,0,0,.6); }
.has-wall .kk-day { background:rgba(0,0,0,.45); color:#fff; }
.kk-day { align-self:center; background:rgba(0,0,0,.16); color:#fff; font-size:11px; padding:4px 12px; border-radius:999px; margin:4px 0 2px; }
.kk-item { display:flex; flex-direction:column; gap:10px; }
.kk-item.run { margin-top:-5px; }
/* 10-12 알림 묻는 카드 — 말풍선과 섞이지 않게 가운데, 그러나 눈에 띄게 */
.kk-ask { margin:14px 8px; padding:12px 14px; border-radius:12px; text-align:center;
  background:rgba(255,255,255,.72); border:1px solid rgba(0,0,0,.08); }
.kk-ask-body { font-size:13px; line-height:1.6; color:#333; }
.kk-ask-btns { margin-top:10px; display:flex; gap:8px; justify-content:center; }
.kk-ask-btn { padding:8px 16px; border-radius:999px; border:0; font-size:13px; font-weight:600;
  background:#ff6b8a; color:#fff; cursor:pointer; }
.kk-ask-later { padding:8px 14px; border-radius:999px; border:0; font-size:13px;
  background:transparent; color:#888; cursor:pointer; }
.kk-row { display:flex; align-items:flex-end; gap:8px; }
.kk-row.them { justify-content:flex-start; align-items:flex-start; }
.kk-row.me { justify-content:flex-end; }

/* 프로필 — 부드러운 네모, 도트는 그대로 */
.kk-face { width:40px; height:40px; flex:0 0 40px; background:#fff; padding:0; cursor:pointer; border:none; border-radius:13px; overflow:hidden;
  box-shadow:0 1px 3px rgba(0,0,0,.12); display:flex; align-items:center; justify-content:center; }
.kk-face img { width:100%; height:100%; image-rendering:pixelated; object-fit:contain; object-position:center 18%; transform:scale(1.5); }
.has-faces .kk-face img, .has-faces .kk-peek-faces img { object-position:center; transform:none; }
.kk-face img.photo { object-fit:cover; object-position:center top; transform:none; }
.kk-face.pop img { animation:kk-pop .28s cubic-bezier(.2,1.4,.4,1); }
@keyframes kk-pop { 0% { transform:scale(1) } 60% { transform:scale(1.12) } 100% { transform:scale(1) } }
.kk-said { min-width:0; max-width:74%; }
.kk-name { font-size:12px; color:var(--ink, #3c434b); opacity:.75; margin:1px 0 4px 2px; }
.kk-meta { display:flex; flex-direction:column; align-items:flex-end; gap:1px; padding-bottom:2px; }
.kk-unread { font-size:11px; font-weight:600; color:#f7b500; line-height:1; }
.kk-pair { display:flex; align-items:flex-end; gap:6px; }
.kk-pair + .kk-pair { margin-top:4px; }
.kk-bubble { padding:8px 12px; font-size:15px; line-height:1.45; white-space:pre-wrap; word-break:break-word; letter-spacing:-.1px; border-radius:12px; position:relative; }
.kk-bubble.them { background:var(--them, #fff); color:var(--themText, #141414); }
.kk-bubble.me { background:var(--me, #6b5bd2); color:var(--meText, #ffffff); max-width:74%; }
/* 기본(카톡): 위쪽에 작은 꼬리. 상대는 얼굴 쪽, 나는 오른쪽. 연달아 말하면 첫 말에만. */
.bub-kakao .kk-item:not(.run) .kk-bubble.them::before { content:""; position:absolute; left:-6px; top:8px; width:8px; height:8px; background:var(--them, #fff); clip-path:polygon(100% 0, 0 0, 100% 100%); }
.bub-kakao .kk-item:not(.run) .kk-bubble.me::after { content:""; position:absolute; right:-6px; top:8px; width:8px; height:8px; background:var(--me, #6b5bd2); clip-path:polygon(0 0, 100% 0, 0 100%); }
.bub-round .kk-bubble { border-radius:18px; }
.bub-round .kk-bubble.them { border-top-left-radius:6px; }
.bub-round .kk-bubble.me { border-top-right-radius:6px; }
.kk-bubble.typing { color:#9aa3ad; letter-spacing:2px; }
.kk-cursor { color:#9aa3ad; animation:kk-blink 1s steps(2,end) infinite; margin-left:1px; }
@keyframes kk-blink { 0%,49% { opacity:1 } 50%,100% { opacity:0 } }
/* 97회차 사장님 "잘 안 잘린 거 맞지?": 시트 칸이 허리에서 끝나 스티커 아래가 뚝 잘려 보였다. 라인·카톡 스티커처럼 **흰 테두리(다이컷)** 를 둘러
   잘린 선이 스티커의 테두리로 읽히게 한다. 네 방향 drop-shadow 2px = 픽셀 외곽선. */
.kk-sticker { width:128px; height:128px; image-rendering:pixelated; filter:drop-shadow(2px 0 0 #fff) drop-shadow(-2px 0 0 #fff) drop-shadow(0 2px 0 #fff) drop-shadow(0 -2px 0 #fff) drop-shadow(2px 3px 0 rgba(0,0,0,.28)); animation:kk-pop .28s cubic-bezier(.2,1.4,.4,1); }
.kk-time { font-size:11px; color:var(--ink, #5c6570); opacity:.6; white-space:nowrap; padding-bottom:2px; }

/* 말풍선 모양 — 다른 셋 */
/* 도트 말풍선(기본): 계단 모서리 + 2px 픽셀 테두리 + 2px 그림자 + 계단 꼬리. 글자는 그대로(Pretendard) — 도트는 그림·풍선까지. */
.bub-pixel .kk-bubble { border-radius:0; box-shadow:none; position:relative; isolation:isolate; background:var(--pxLine, rgba(0,0,0,.55));
  clip-path:polygon(4px 0, calc(100% - 4px) 0, calc(100% - 4px) 2px, calc(100% - 2px) 2px, calc(100% - 2px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 2px) calc(100% - 4px), calc(100% - 2px) calc(100% - 2px), calc(100% - 4px) calc(100% - 2px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 2px), 2px calc(100% - 2px), 2px calc(100% - 4px), 0 calc(100% - 4px), 0 4px, 2px 4px, 2px 2px, 4px 2px); padding:9px 13px; filter:drop-shadow(2px 2px 0 rgba(0,0,0,.22)); }
.bub-pixel .kk-bubble::before { content:""; position:absolute; inset:2px; z-index:-1; background:var(--pxFill); clip-path:polygon(4px 0, calc(100% - 4px) 0, calc(100% - 4px) 2px, calc(100% - 2px) 2px, calc(100% - 2px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 2px) calc(100% - 4px), calc(100% - 2px) calc(100% - 2px), calc(100% - 4px) calc(100% - 2px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 2px), 2px calc(100% - 2px), 2px calc(100% - 4px), 0 calc(100% - 4px), 0 4px, 2px 4px, 2px 2px, 4px 2px); }
.bub-pixel .kk-bubble.them { --pxFill:var(--them, #fff); }
.bub-pixel .kk-bubble.me { --pxFill:var(--me, #6b5bd2); }
.bub-pixel .kk-item:not(.run) .kk-bubble.them::after, .bub-pixel .kk-item:not(.run) .kk-bubble.me::after { content:""; position:absolute; top:10px; width:8px; height:8px; background:var(--pxFill); z-index:1; }
.bub-pixel .kk-item:not(.run) .kk-bubble.them::after { left:-6px; clip-path:polygon(100% 0, 50% 0, 50% 25%, 25% 25%, 25% 50%, 0 50%, 0 75%, 25% 75%, 25% 100%, 100% 100%); }
.bub-pixel .kk-item:not(.run) .kk-bubble.me::after { right:-6px; clip-path:polygon(0 0, 50% 0, 50% 25%, 75% 25%, 75% 50%, 100% 50%, 100% 75%, 75% 75%, 75% 100%, 0 100%); }
.has-wall.bub-pixel .kk-bubble { --pxLine:rgba(0,0,0,.7); }
.bub-pixel .kk-day { border-radius:0; clip-path:polygon(4px 0, calc(100% - 4px) 0, calc(100% - 4px) 2px, calc(100% - 2px) 2px, calc(100% - 2px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 2px) calc(100% - 4px), calc(100% - 2px) calc(100% - 2px), calc(100% - 4px) calc(100% - 2px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 2px), 2px calc(100% - 2px), 2px calc(100% - 4px), 0 calc(100% - 4px), 0 4px, 2px 4px, 2px 2px, 4px 2px); }
.bub-pixel .kk-face { border-radius:0; clip-path:polygon(4px 0, calc(100% - 4px) 0, calc(100% - 4px) 2px, calc(100% - 2px) 2px, calc(100% - 2px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 2px) calc(100% - 4px), calc(100% - 2px) calc(100% - 2px), calc(100% - 4px) calc(100% - 2px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 2px), 2px calc(100% - 2px), 2px calc(100% - 4px), 0 calc(100% - 4px), 0 4px, 2px 4px, 2px 2px, 4px 2px); box-shadow:none; }
.bub-pixel .kk-limit { border-radius:0; clip-path:polygon(4px 0, calc(100% - 4px) 0, calc(100% - 4px) 2px, calc(100% - 2px) 2px, calc(100% - 2px) 4px, 100% 4px, 100% calc(100% - 4px), calc(100% - 2px) calc(100% - 4px), calc(100% - 2px) calc(100% - 2px), calc(100% - 4px) calc(100% - 2px), calc(100% - 4px) 100%, 4px 100%, 4px calc(100% - 2px), 2px calc(100% - 2px), 2px calc(100% - 4px), 0 calc(100% - 4px), 0 4px, 2px 4px, 2px 2px, 4px 2px); box-shadow:none; }
.bub-rpg .kk-bubble { border-radius:4px; border:3px double #2b3a45; box-shadow:2px 2px 0 rgba(0,0,0,.25); }
.bub-rpg .kk-bubble.them { background:#f7f1e3; color:#141414; }

/* 한도 카드 */
.kk-limit { align-self:center; margin:8px 0 4px; max-width:88%; background:#fff; border-radius:16px; padding:16px 18px; text-align:center; color:#141414;
  box-shadow:0 4px 16px rgba(0,0,0,.08); }
.kk-limit-title { font-size:16px; font-weight:600; margin-bottom:6px; }
.kk-limit-body { font-size:14px; line-height:1.6; color:#3c434b; }
/* 11-06: 40px 이었다 — 출석 단추가 되면서 **이 앱에서 제일 중요한 단추**가 됐는데 AAA(44px) 아래였다.
   방 사진 자(dot_room_shot)가 ❌ 로 잡았다. */
.kk-limit-btn { margin-top:12px; min-height:44px; background:#6b5bd2; color:#ffffff; border:none; border-radius:12px; padding:10px 14px; font:inherit; font-size:14px; font-weight:600; cursor:pointer; }
.kk-limit-note { margin-top:8px; font-size:12px; color:#8a8f98; }
.kk-limit-btn { display:block; width:100%; }
.kk-limit-btn small { display:block; font-weight:400; font-size:11px; opacity:.7; margin-top:2px; }
.kk-limit-btn.alt { background:#ff5c7a; color:#fff; margin-top:8px; }
.kk-limit-btn:disabled { opacity:.6; }
/* 글자 높이대로 두면 21px 라 손가락이 못 맞힌다(11-06, WCAG 2.5.8 최소 24×24).
   밑줄 글씨 모양은 그대로 두고 누를 자리만 40px 로 — 카드 안에서 광고 단추 다음으로 누르는 곳이다. */
.kk-limit-link { margin-top:6px; background:none; border:none; color:#5c6570; font:inherit; font-size:13px; text-decoration:underline; cursor:pointer;
  min-height:40px; display:inline-flex; align-items:center; justify-content:center; }
/* 광고 단추(11-04) — 구독 단추와 **다른 무게**로 둔다. 노란 단추가 둘이면 어느 쪽이 공짜인지 안 보인다. */
/* 높이 44px 이상 — 회사가 늘 재는 줄이다(dot_ui_audit ⑤ "너무 작은 누를 자리").
   처음 padding:9px 로 두니 37px 이었고 자에 걸렸다. */
.kk-limit-buy { text-align:center; text-decoration:none; color:#ff5c7a; font-weight:700; border-color:#ffc2cf; }
.kk-limit-ad { display:block; width:100%; margin-top:8px; background:#fff; color:#3c434b; border:1px solid #d8dde3; border-radius:12px; padding:13px 14px; font:inherit; font-size:13px; line-height:1.3; cursor:pointer; }
.kk-limit-ad:disabled { opacity:.6; cursor:default; }
.kk-shop { display:flex; flex-direction:column; gap:8px; }
.kk-shop-bal { font-size:13px; color:#5c6570; margin-bottom:4px; }
.kk-sku { display:flex; align-items:center; justify-content:space-between; gap:10px; padding:12px 14px; background:#f5f7fa; border:none; border-radius:14px; font:inherit; color:#141414; cursor:pointer; text-align:left; }
.kk-sku:active { background:#eaeef3; }
.kk-sku-name { display:flex; flex-direction:column; gap:2px; font-size:15px; font-weight:600; }
.kk-sku-name small { font-size:12px; font-weight:400; color:#8a8f98; }
.kk-sku-price { font-size:15px; font-weight:700; color:#111; white-space:nowrap; }

/* 칩 · 경고 · 입력 */
.kk-chips { display:flex; gap:8px; padding:8px 12px; overflow-x:auto; scrollbar-width:none; background:var(--bar, rgba(255,255,255,.92)); }
.kk-chips::-webkit-scrollbar { display:none; }
.kk-chip { flex:0 0 auto; background:#fff; color:#141414; border:1px solid rgba(0,0,0,.08); border-radius:999px; padding:8px 14px; font:inherit; font-size:13px; cursor:pointer;
  box-shadow:0 1px 2px rgba(0,0,0,.05); }
.kk-chip:active { background:#f2f4f7; }
.kk-warn { background:#fff8d6; color:#5a4a00; font-size:13px; padding:8px 14px; }
.kk-emo { flex:0 0 auto; width:40px; height:40px; border:none; background:none; color:var(--ink, #5c6570); opacity:.8; cursor:pointer; display:flex; align-items:center; justify-content:center; }
/* 09-13 사장님 "배경 화면 있으면 이모티콘 안 보임": 배경 그림이 position:absolute z-index:0 이라 자리 안 잡은 이 판을 덮었다. 판을 위로. */
/* ── 이모티콘 서랍 — **카톡 그대로** (11-10) ──────────────────────────────
   카톡의 그 판: 흰 바탕 · 글자 없는 격자 · 아래에 묶음 탭 줄 · 키보드만 한 높이. */
.kk-stk { position:relative; z-index:2; display:flex; flex-direction:column; height:40vh; min-height:240px; max-height:340px;
  background:var(--bar, #fff); border-top:1px solid rgba(0,0,0,.08); }
.kk-stk-page { flex:1 1 auto; overflow-y:auto; padding:10px 8px 6px; }
.kk-stk-grid { display:grid; grid-template-columns:repeat(4, 1fr); gap:4px; }
.kk-stk-grid button { display:flex; align-items:center; justify-content:center; aspect-ratio:1;
  background:none; border:0; padding:0; cursor:pointer; border-radius:10px; }
.kk-stk-grid button img { image-rendering:pixelated; }
.kk-stk-grid button:active { background:rgba(0,0,0,.06); }
.kk-stk-grid button:disabled { opacity:.45; cursor:default; }
.kk-stk-grid button:disabled:active { background:none; }
.kk-stk-grid button.locked { position:relative; }
.kk-stk-grid button.locked img { filter:grayscale(1) brightness(.5); }
/* 잠긴 칸 — 흐리게만 두면 "고장" 으로 읽힌다. **몇 단계에 열리는지**를 칸 한가운데 적는다. */
.kk-stk-need { position:absolute; left:50%; top:50%; transform:translate(-50%,-50%);
  display:flex; align-items:center; gap:4px; padding:3px 8px; border-radius:999px;
  background:rgba(10,10,16,.78); color:#e7e2f6; font-size:11px; white-space:nowrap; }
.kk-stk-need .kk-lock { position:static; color:#c9a7ff; }
/* 잠긴 묶음 머리 — 카톡이 안 산 이모티콘 위에 띠를 두는 그 자리 */
.kk-stk-bar { display:flex; align-items:center; gap:6px; margin:0 2px 8px; padding:7px 9px;
  background:#f1effa; color:#5b4fa8; font-size:12px; }
.kk-stk-bar b { margin-left:auto; font-weight:400; color:#8a7fd0; letter-spacing:1px; }
.kk-stk-bar .kk-lock { position:static; color:#5b4fa8; }
/* 아래 탭 줄 */
.kk-stk-tabs { flex:0 0 auto; display:flex; align-items:center; gap:4px; padding:5px 8px;
  border-top:1px solid rgba(0,0,0,.08); background:rgba(0,0,0,.03); }
.kk-stk-tabs button { position:relative; width:38px; height:34px; display:flex; align-items:center; justify-content:center;
  background:none; border:0; padding:0; cursor:pointer; border-radius:8px; opacity:.45; }
.kk-stk-tabs button img { image-rendering:pixelated; }
.kk-stk-tabs button.on { opacity:1; background:rgba(0,0,0,.08); }
.kk-stk-tabs button.locked img { filter:grayscale(1); }
.kk-stk-tabname { margin-left:auto; display:flex; align-items:baseline; gap:5px; font-size:12px; color:var(--ink, #5c6570); }
.kk-stk-tabname small { font-size:11px; color:#8a919a; }
.kk-lock { position:absolute; right:1px; bottom:1px; display:flex; flex-direction:column; gap:1px; color:#5b4fa8; }
.kk-lock > span { display:flex; gap:1px; }
.kk-lock i { width:2px; height:2px; background:transparent; }
.kk-lock i.on { background:currentColor; }
.kk-face-emo { image-rendering:pixelated; }
/* 선물 서랍 — 11-10 에 이모티콘·놀이 서랍과 **같은 결**로 맞췄다(둥근 흰 카드 → 도트 타일).
   서랍이 셋인데 생김새가 셋이면 같은 앱으로 안 보인다. */
.kk-gifts { position:relative; z-index:2; padding:8px 8px 10px; background:var(--bar, #fff); border-top:1px solid rgba(0,0,0,.06); }
.kk-gifts-title { display:flex; align-items:baseline; gap:6px; font-size:12px; font-weight:400; color:var(--ink, #3c434b); padding:4px 2px 6px; }
.kk-gifts-title small { font-weight:400; color:#8a919a; }
.kk-gifts-none { margin:8px 2px 0; font-size:11px; color:#8a919a; }
.kk-gifts-grid { display:grid; grid-template-columns:repeat(3, 1fr); gap:5px; }
.kk-gifts-grid button { min-height:56px; border:0; background:#1b1630; box-shadow:inset 0 0 0 2px #1c1c1c; color:#fff;
  font:inherit; font-size:13px; cursor:pointer; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:3px; padding:8px 4px; }
.kk-gift-img { image-rendering:pixelated; display:block; }
.kk-gift-price { font-size:11px; color:#ffd369; }
.kk-gifts-grid button:active { transform:translate(2px,2px); }
.kk-gifts-grid button:disabled { opacity:.45; cursor:default; }
.kk-gifts-grid button:disabled:active { transform:none; }
.kk-input-row { position:relative; z-index:2; display:flex; gap:6px; align-items:flex-end; padding:8px 8px calc(8px + env(safe-area-inset-bottom)); background:var(--bar, rgba(255,255,255,.92)); backdrop-filter:blur(8px); border-top:1px solid rgba(0,0,0,.06); }
.kk-quote { display:flex; align-items:center; gap:10px; padding:8px 12px; background:var(--bar, #fff); border-top:1px solid rgba(0,0,0,.06); }
.kk-quote img { width:36px; height:45px; object-fit:cover; image-rendering:pixelated; border-radius:6px; }
.kk-quote-text { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; font-size:12px; color:var(--ink, #141414); }
.kk-quote-text span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; opacity:.75; }
.kk-quote button { background:none; border:none; font-size:20px; color:var(--ink, #5c6570); opacity:.7; cursor:pointer; }
.kk-plus { flex:0 0 auto; width:40px; height:40px; border:none; background:none; color:var(--ink, #5c6570); opacity:.75; font-size:26px; line-height:1; border-radius:50%; cursor:pointer; }
.kk-plus:active { background:#f2f4f7; }
.kk-input { flex:1; min-width:0; padding:10px 16px; border:none; border-radius:20px; background:#fff; color:#141414; font:inherit; font-size:15px; line-height:1.4; outline:none; resize:none; max-height:96px; overflow-y:auto; }
.kk-input:focus { background:#fff; }
.kk-input::placeholder { color:#9aa3ad; }
/* 어두운 배경(그림)에선 입력칸도 어둡게 — 흰 칸 하나만 튀지 않게 */
.has-wall .kk-input { background:rgba(255,255,255,.14); color:var(--ink, #fff); }
.has-wall .kk-input::placeholder { color:rgba(255,255,255,.55); }
.has-wall .kk-input-row { border-top-color:rgba(255,255,255,.08); }
.has-wall .kk-chip { background:rgba(255,255,255,.14); color:var(--ink, #fff); border-color:rgba(255,255,255,.18); }
.has-wall .kk-send { background:rgba(255,255,255,.14); color:rgba(255,255,255,.55); }
.has-wall .kk-send.ready { background:var(--me, #6b5bd2); color:var(--meText, #ffffff); }
.kk-send { flex:0 0 auto; width:40px; height:40px; display:flex; align-items:center; justify-content:center; border:none; border-radius:50%; background:#eceff3; color:#a3aab3; cursor:default; transition:background .15s, color .15s, transform .1s; }
.kk-send.ready { background:#6b5bd2; color:#ffffff; cursor:pointer; }
.kk-send.ready:active { transform:scale(.92); }
.kk-input:disabled { opacity:.6; }
.kk-foot { background:var(--bar, rgba(255,255,255,.92)); color:var(--ink, #8a8f98); opacity:.8; font-size:12px; padding:0 14px 8px; text-align:center; }
/* 하트가 적을 때 방 안에 미리 뜨는 광고 단추. 높이 **44px 이상**(WCAG 2.5.5) —
   화면 점검(dot_ui_audit)이 24px 미만을 어긋남으로 센다. 구독 단추와 생김새를 다르게 둔다.
   이 주석에 백틱을 쓰면 CSS 가 템플릿 문자열 밖으로 새어 앱 전체가 500 이 된다(11-06 에 또 밟았다). */
.kk-foot-ad { display:block; margin:0 14px 10px; width:calc(100% - 28px); min-height:44px; background:var(--bar, #fff); color:var(--ink, #3c434b);
  border:1px solid rgba(0,0,0,.12); border-radius:12px; padding:12px 14px; font:inherit; font-size:13px; line-height:1.3; cursor:pointer; }
.kk-foot-ad:active { background:rgba(0,0,0,.05); }
.kk-foot-ad:disabled { opacity:.6; cursor:default; }
.kk-foot-buy { text-align:center; text-decoration:none; box-sizing:border-box; }
.kk-gamehint { display:flex; align-items:stretch; gap:6px; margin:0 10px 8px; }
.kk-gamehint-go { flex:1; min-height:44px; padding:10px 12px; background:#f1edff; color:#3d2f8f; border:1px solid #d9d0ff; border-radius:12px;
  font:inherit; font-size:13px; text-align:left; cursor:pointer; }
.kk-gamehint-x { min-width:44px; min-height:44px; background:transparent; border:0; color:#8a8f98; font-size:18px; cursor:pointer; }

.kk-toast { position:fixed; left:50%; bottom:84px; transform:translateX(-50%); background:rgba(20,24,30,.92); color:#fff; padding:10px 16px; font-size:13px; border-radius:999px;
  box-shadow:0 6px 20px rgba(0,0,0,.25); }

/* 시트(큰 얼굴·배경 고르기) */
.kk-peek { position:fixed; inset:0; background:rgba(10,14,20,.5); display:flex; align-items:flex-end; justify-content:center; z-index:20; }
.kk-peek-card { width:100%; max-width:430px; background:#fff; border-radius:22px 22px 0 0; padding:18px 18px 26px; text-align:center; max-height:86dvh; overflow-y:auto;
  box-shadow:0 -10px 40px rgba(0,0,0,.2); }
.kk-peek-card > img { width:200px; height:200px; image-rendering:pixelated; background:#f1f3f6; border-radius:20px; }
.kk-peek-name { font-size:17px; font-weight:600; margin-top:10px; }
.kk-peek-photo { width:200px; height:250px; object-fit:cover; image-rendering:pixelated; border-radius:20px; }
.kk-peek-photos { display:flex; gap:8px; justify-content:center; margin-top:14px; }
.kk-peek-photos img { width:72px; height:90px; object-fit:cover; image-rendering:pixelated; border-radius:12px; }
.kk-peek-go { display:block; margin:14px auto 0; max-width:320px; background:#6b5bd2; color:#ffffff; text-decoration:none; font-weight:600; font-size:15px; padding:12px; border-radius:12px; }
.kk-peek-stage { font-size:13px; color:#ff5c7a; margin-top:4px; }
.kk-peek-faces { display:flex; gap:8px; justify-content:center; margin-top:14px; flex-wrap:wrap; }
.kk-peek-faces button { width:44px; height:44px; padding:0; background:#f1f3f6; border:2px solid transparent; border-radius:12px; overflow:hidden; cursor:pointer; }
.kk-peek-faces button.on { border-color:#ff5c7a; }
.kk-peek-faces img { width:100%; height:100%; image-rendering:pixelated; object-fit:contain; object-position:center 18%; transform:scale(1.5); }
.kk-themes { display:grid; grid-template-columns:repeat(4, 1fr); gap:10px; margin-top:12px; }
.kk-theme { position:relative; height:72px; border:2px solid transparent; border-radius:14px; cursor:pointer; padding:0; overflow:hidden; box-shadow:0 1px 3px rgba(0,0,0,.1); }
.kk-theme.on { border-color:#ff5c7a; }
.kk-theme-them { position:absolute; left:8px; top:12px; width:30px; height:12px; border-radius:6px; }
.kk-theme-me { position:absolute; right:8px; top:30px; width:26px; height:12px; border-radius:6px; }
.kk-theme-name { position:absolute; left:0; right:0; bottom:6px; font-size:11px; font-weight:500; }
.kk-bubbles { display:grid; grid-template-columns:repeat(2, 1fr); gap:10px; margin-top:12px; }
.kk-bubble-pick { background:#dfe8f1; border:2px solid transparent; border-radius:14px; padding:10px; cursor:pointer; display:flex; flex-direction:column; gap:6px; align-items:flex-start; }
.kk-bubble-pick.on { border-color:#ff5c7a; }
.kk-bubble-pick .kk-bubble { max-width:none; font-size:12px; padding:6px 10px; }
.kk-bubble-pick .kk-bubble.me { align-self:flex-end; }
.kk-bubble-pick small { font-size:12px; color:#5c6570; align-self:center; }


.kk-peek-close { margin-top:14px; background:#f1f3f6; border:none; border-radius:12px; padding:10px 18px; font:inherit; font-size:14px; font-weight:500; cursor:pointer; }
`;

/** 사람 스티커 그림 — 12×12 격자, 그림값 0. */
/**
 * **자물쇠 한 칸** — 그림 파일이 아니라 7×7 도트다(용량 0, 어떤 크기로 키워도 안 흐려진다).
 * 흐리게만 해 두면 "고장" 으로 읽힌다 — 잠긴 것과 꺼진 것은 다르게 보여야 한다.
 */
function Lock() {
  const rows = ["..###..", ".#...#.", ".#...#.", "#######", "#..#..#", "#..#..#", "#######"];
  return (
    <span className="kk-lock" aria-hidden>
      {rows.map((r, y) => <span key={y}>{[...r].map((c, x) => <i key={x} className={c === "#" ? "on" : ""} />)}</span>)}
    </span>
  );
}

function StickerSvg({ k, size }: { k: string; size: number }) {
  const st = USER_STICKERS[k]; if (!st) return null;
  return <svg className="kk-usticker" width={size} height={size} viewBox="0 0 12 12" shapeRendering="crispEdges" aria-label={st.ko}><path d={st.path} fill={st.color} fillRule="evenodd" /></svg>;
}
