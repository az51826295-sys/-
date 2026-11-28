import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

/**
 * 한 서버, 두 제품.
 *
 * 09-09 사장님 계획: **채팅앱(도트) 먼저 출시, 그다음 로키.** 둘은 같은 저장소·같은
 * 서버·같은 DB 에 있고, 당분간 그대로 둔다 — 사용자가 생기기 전에 서버를 쪼개는 것은
 * 돈만 들고 배우는 게 없다.
 *
 * 대신 **문은 잠근다.** 도트 도메인으로 들어온 사람에게는 도트만 보인다. 안 그러면
 * 고객이 회사 내부 화면(`/ask`, 직원·원장·유니티 고리)을 주소만 바꿔서 열 수 있고,
 * TWA 로 감싼 앱 안에서도 열린다. 앱의 범위가 `/` 라서 막을 방법이 껍데기 쪽엔 없다.
 *
 * 어느 도메인이 도트인지는 **환경변수**로 말한다(`DOT_HOSTS`, 쉼표로 여럿).
 * 코드에 도메인을 박으면 도메인을 바꿀 때 배포를 해야 한다.
 * 비어 있으면 아무것도 안 막는다 — 지금처럼 도메인이 하나일 때 그대로 돌아간다.
 */

/** 도트 도메인에서 열어 두는 곳. 나머지는 전부 `/dot` 으로 돌려보낸다. */
// 97회차 09-13 검수: "/auth" 가 빠져 있어 구글 로그인 돌아오는 자리(/auth/callback)와 이메일 링크(/auth/confirm)가 /dot 으로 튕겼다.
// 11-10: `/ads.txt` 가 빠져 있어 **구글이 광고주 번호를 못 읽는다.** 사람이 아니라 기계가
// 읽는 파일이라 "앱 첫 화면으로 보내기" 가 곧 "없는 파일" 이다 — 307 로 /dot 을 받으면
// AdSense 는 ads.txt 가 없다고 본다(그 상태로 승인을 기다릴 뻔했다).
const DOT_OPEN = ["/dot", "/api/dot", "/pixel", "/api/pixel", "/ash", "/api/ash", "/login", "/signup", "/api/auth", "/auth", "/manifest.webmanifest", "/.well-known", "/ads.txt", "/robots.txt"];

/**
 * 09-11: 한 저장소, **두 서비스, 두 DB.** 로키 게임 실험이 쌓은 3D 파일 1.9GB 가 두근도트를 같이 죽여서
 * DB 를 갈랐고, 그러니 서버도 어느 DB 를 보는지에 따라 문이 달라야 한다. `PRODUCT` 환경변수가 그 문이다:
 *   PRODUCT=dot     → 이 서비스는 두근도트만. 회사 화면(/ask 등)은 /dot 으로 돌려보낸다.
 *   PRODUCT=rookery → 이 서비스는 로키만. /dot 은 이 DB 에 표가 없으니 /ask 로 돌려보낸다.
 *   (비어 있으면 옛날처럼 하나가 다 한다 — 로컬 개발.)
 */
const PRODUCT = process.env.PRODUCT ?? "";

export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  if (PRODUCT === "rookery" && (path === "/dot" || path.startsWith("/dot/") || path.startsWith("/api/dot"))) {
    const url = request.nextUrl.clone(); url.pathname = "/ask"; url.search = "";
    return NextResponse.redirect(url);
  }

  const hosts = (process.env.DOT_HOSTS ?? "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean);

  if (hosts.length || PRODUCT === "dot") {
    const host = (request.headers.get("host") ?? "").toLowerCase().split(":")[0];
    if (PRODUCT === "dot" || hosts.includes(host)) {
      const allowed = DOT_OPEN.some((p) => path === p || path.startsWith(p + "/"));
      if (!allowed) {
        // 없는 곳이라고 하지 않고 **도트 첫 화면으로 보낸다.** 앱 안에서 404 를 보면
        // 사람은 앱이 고장 난 줄 안다.
        const url = request.nextUrl.clone();
        url.pathname = "/dot";
        url.search = "";
        return NextResponse.redirect(url);
      }
    }
  }

  // 도트 화면은 로그인부터(API 는 스스로 401 을 낸다). 개인정보 처리방침은 스토어 심사가 로그인 없이 봐야 하니 연다.
  // 226회차 09-28: 줄줄이 `!==` 에 네 번째를 붙이려다 목록으로 바꾼다 — 다음에 또 는다.
  // `/dot/beta` 는 인스타 모집 글이 보내는 곳이다. 아직 계정이 없는 사람이 오므로 로그인을 물으면 안 된다.
  const 로그인없이열림 = new Set(["/dot/privacy", "/dot/delete-account", "/dot/child-safety", "/dot/beta", "/dot/install"]);
  const isDotPage = (path === "/dot" || path.startsWith("/dot/")) && !로그인없이열림.has(path);

  /*
   * **로그인을 문으로 쓰지 않는다** (10-28 사장님: "로그인 창 자체를 없애고 나중에 설정창 안에서").
   *
   * 10-24 에 새 Supabase 로 옮기면서 구글 콜백 주소가 구글에 등록이 안 됐다. 그래서 단추를
   * 누르면 구글이 "액세스 차단됨" 을 띄운다. 그 동안 **앱에 아예 못 들어온다** — 문을
   * 로그인에 걸어 놨기 때문이다. 들어올 길이 하나뿐인데 그게 막히면 제품이 멈춘다.
   *
   * 화면들은 이미 로그인 없이 견딘다(`if (user && …)` · `user?.email ?? null` 로 확인).
   * 계정이 꼭 필요한 `/dot/me` 는 **자기가 알아서** `/login` 으로 보낸다 — 그게 맞는 자리다.
   * 로그인은 앞을 막는 문이 아니라 **설정 안의 한 줄**로 내린다.
   */
  const 로그인필요 = false;

  /*
   * **로그인 화면 자체를 치운다** (10-28 사장님: "로그인 창 자체를 없애죠").
   *
   * 문만 열면 화면은 남아서, 설정이나 옛 링크로 들어가면 여전히 죽은 단추를 본다.
   * 두근도트에서는 `/login`·`/signup` 을 아예 앱 안으로 돌려보낸다.
   * 로그인은 나중에 **설정 안의 한 줄**로 다시 만든다.
   *
   * `?force=1` 은 남겨 둔다 — 사장님과 내가 들어갈 뒷문이다. 화면에 안 보이니
   * 사용자는 만날 일이 없고, 구글 주소가 등록되면 이 돌려보내기만 지우면 된다.
   * 되돌릴 수 없게 지우지 않는다.
   *
   * `/auth/*`(구글 돌아오는 자리·메일 링크)는 **건드리지 않는다** — 막으면
   * 로그인이 영영 안 끝난다. 09-13 에 `/auth` 가 빠져서 같은 사고가 났다.
   */
  const 로그인화면 = path === "/login" || path === "/signup";
  if (PRODUCT === "dot" && 로그인화면 && request.nextUrl.searchParams.get("force") !== "1") {
    const url = request.nextUrl.clone();
    /* 11-22: 두근도트 로그인 화면이 다시 생겼다(/dot/login). 옛 링크·오류 돌려보내기도 거기로 —
     * 오류 문구(error)는 들고 간다. 안 들고 가면 "왜 안 됐는지" 가 사라진다. */
    const err = request.nextUrl.searchParams.get("error");
    url.pathname = "/dot/login";
    url.search = err ? `?error=${encodeURIComponent(err)}` : "";
    return NextResponse.redirect(url);
  }

  const res = await updateSession(request, { requireLogin: 로그인필요 && isDotPage && PRODUCT !== "rookery" });

  // 100회차: 안드로이드 앱(TWA)으로 들어왔는지 표시한다. 구글 플레이 정책상 앱 안에서는 디지털 상품을 우리 결제로 못 판다 →
  // 이 표시가 있으면 충전 단추를 안 보인다(/api/billing 의 inApp). TWA 는 첫 요청에 Referer `android-app://<패키지>/` 를 싣는다.
  const referer = request.headers.get("referer") ?? "";
  if (referer.startsWith("android-app://com.rookery.ai") || request.nextUrl.searchParams.get("app") === "android") {
    res.cookies.set("rk_app", "android", { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", secure: true });
  }
  // **푸는 길**(228회차 10-03). 위 표시는 1년을 남는다 — TWA 는 첫 요청에만 referer 를 싣기 때문에
  // 짧게 둘 수 없다. 그런데 보통 브라우저가 한 번 `?app=android` 로 들어오면 그 브라우저는 **1년 동안
  // 결제 단추를 못 본다.** 10-03 에 사장님이 "크레딧 표시가 아예 없다" 고 하신 자리가 여기일 수 있다.
  // 시크릿 창 말고도 풀 수 있게 `?app=web` 을 둔다.
  if (request.nextUrl.searchParams.get("app") === "web") {
    res.cookies.set("rk_app", "", { path: "/", maxAge: 0, sameSite: "lax", secure: true });
  }
  return res;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
