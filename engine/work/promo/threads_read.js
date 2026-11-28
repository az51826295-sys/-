// 스레드 글 숫자 읽기(브라우저 안에서 돈다, 11-28). 글 페이지(/@x/post/<id>)에선 좋아요·답글·리포스트,
// 인사이트 페이지(/insights/post/<id>)에선 조회수·조회한 사람·프로필 방문·팔로우·조회 출처.
// 숫자가 0 이면 스레드는 칸을 비워 둔다 → 버튼은 있는데 글자가 없으면 0, 버튼이 없으면 null(못 봄).
await new Promise((r) => setTimeout(r, 2200));
const num = (s) => { const m = (s || "").replace(/,/g, "").match(/([\d.]+)(천|만)?/); if (!m) return 0; let v = parseFloat(m[1]); if (m[2] === "천") v *= 1e3; if (m[2] === "만") v *= 1e4; return Math.round(v); };
const id = location.pathname.split("/").pop();
if (location.pathname.startsWith("/insights/")) {
  const lines = document.body.innerText.split("\n").map((l) => l.trim());
  const after = (k) => { const i = lines.indexOf(k); return i >= 0 && /^[\d,.]+(천|만)?$/.test(lines[i + 1]) ? num(lines[i + 1]) : null; };
  const src = {}; ["프로필", "홈", "검색", "활동", "기타"].forEach((k) => { const i = lines.lastIndexOf(k); if (i >= 0 && /^\d+%$/.test(lines[i + 1])) src[k] = parseInt(lines[i + 1]); });
  JSON.stringify({ id, views: after("조회수"), viewers: after("조회한 사람"), profile: after("프로필 방문"), follows: after("팔로우"), src });
} else {
  const ts = [...document.querySelectorAll("svg title")];
  const c = (p) => { const x = ts.find((t) => t.textContent.startsWith(p)); return x ? num(x.closest("[role=button]")?.innerText) : null; };
  JSON.stringify({ id, likes: c("좋아요"), replies: c("답글"), reposts: c("리포스트") });
}
