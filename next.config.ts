import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /**
   * 터널을 통해 들어오는 개발 요청을 허용한다.
   *
   * 개발 서버는 기본적으로 다른 출처에서 오는 `/_next/*` 요청을 막는다. 안전한
   * 기본값이지만, 폰에서 보려고 터널을 열면 화면은 뜨고 스크립트와 폰트만
   * 조용히 막혀서 **버튼이 안 눌리는 것처럼 보인다** — 콘솔을 열기 전까지는
   * 원인이 어디에도 안 적힌다.
   *
   * trycloudflare 주소는 켤 때마다 바뀌므로 와일드카드로 둔다. 개발 전용이고
   * 프로덕션 빌드에는 영향이 없다.
   */
  allowedDevOrigins: ["*.trycloudflare.com", "172.30.1.54"],

  /* 스토어 그림(/store/*)은 다른 출처(Play 콘솔 페이지)에서 fetch 해서 올릴 수 있게 CORS 를 연다 (09-12). 공개 그림뿐이다. */
  async headers() {
    return [
      { source: "/store/:path*", headers: [{ key: "Access-Control-Allow-Origin", value: "*" }] },
      // 10-09 사장님 "배포 안 됨": 서버엔 새 코드가 있는데 폰 앱(TWA)이 옛 index.html 을 보여 줬다.
      // max-age=0 은 "재검증하라"일 뿐이라 안드로이드 웹뷰가 캐시를 먼저 쓴다. 통째로 못 쓰게 막는다.
      { source: "/ash/index.html", headers: [{ key: "Cache-Control", value: "no-store, must-revalidate" }] },
    ];
  },
  /* 11-29 사장님 폰 "잿빛원정대 안 들어가짐": 주소창에 dugeundot.com/ash 만 치면 404 — Next 는 폴더의 index.html 을 알아서 안 연다. */
  async redirects() {
    return [
      { source: "/ash", destination: "/ash/index.html", permanent: false },
      { source: "/ash/", destination: "/ash/index.html", permanent: false },
    ];
  },
};

export default nextConfig;
