/**
 * 손님 계정이 생길 때 "누가 열었나" 를 한 낱말로 (11-30). 순수 함수.
 *
 * 30일 새 계정 284개 중 대화한 사람이 13명(4.6%)이었다. 그런데 계정은 **방 화면이 열리기만 하면**
 * 생긴다(GuestSession) — 링크 미리보기를 만들러 온 봇도, 사람도 똑같이 한 줄이다. 그래서 4.6% 가
 * "사람이 말을 안 한다" 인지 "봇이 섞였다" 인지 읽을 수 없었다([[zero-can-mean-i-cannot-see]]).
 *
 * 원문 UA 는 남기지 않는다 — 가르는 데 필요한 낱말 하나와 들어온 화면 경로만.
 */
export type VisitorKind = "bot" | "headless" | "threads" | "instagram" | "kakao" | "facebook" | "naver" | "x" | "mobile" | "desktop" | "unknown";

/** 사람이 아닌 것. 이 낱말이면 계정을 만들지 않는다. */
const BOT = /bot\b|bot\/|crawler|spider|slurp|facebookexternalhit|meta-externalagent|meta-externalfetcher|embedly|preview|whatsapp|telegram|discord|skype|slack|vkshare|bingpreview|yeti|daum(oa)?\b|python-requests|curl\/|wget|go-http-client|node-fetch|axios|okhttp/i;

export function visitorKind(ua: string | null | undefined): VisitorKind {
  const u = (ua ?? "").trim();
  if (!u) return "unknown";
  // 봇을 먼저 본다 — "TelegramBot (like TwitterBot)" 처럼 봇 UA 에 앱 이름이 섞인다. 앱 안 브라우저 UA 엔 봇 낱말이 없다.
  if (BOT.test(u)) return "bot";
  if (/Barcelona|Threads/i.test(u)) return "threads";
  if (/Instagram/i.test(u)) return "instagram";
  if (/KAKAOTALK/i.test(u)) return "kakao";
  if (/FBAN|FBAV|FB_IAB/i.test(u)) return "facebook";
  if (/NAVER\(inapp/i.test(u)) return "naver";
  if (/Twitter/i.test(u)) return "x";
  if (/HeadlessChrome|PhantomJS|Lighthouse/i.test(u)) return "headless";
  if (/Mobi|Android|iPhone|iPad/i.test(u)) return "mobile";
  return "desktop";
}

/**
 * Referer 에서 경로만(질의 문자열·주소 빼고). 부르는 쪽이 우리 화면(GuestSession·PixelClient)뿐이라
 * 집 이름은 안 견준다 — Cloudflare·Railway 를 거치며 Host 가 바뀌어 견주면 다 null 이 된다.
 */
export function entryPath(referer: string | null | undefined): string | null {
  if (!referer) return null;
  try {
    return new URL(referer).pathname.slice(0, 60);
  } catch { return null; }
}
