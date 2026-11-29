/**
 * **채팅 화면 한 장** — 홍보 글에 붙일 진짜 대화 캡처 (11-30, 사장님 "사진 채팅 화면").
 *
 *   npx tsx engine/tools/dot_chat_shot.mts goblin "안녕?" "여기 한국이야"   → Desktop/두근도트-스레드/chat-goblin.png
 *
 * 운영(dugeundot.com)에 peek- 계정으로 들어가 개발자 링크(하트 안 셈)를 켜고, 한국어 폰 화면으로 말을 걸고 찍는다.
 * peek- 계정은 대화 집계에서 빠지고, 끝나면 지운다. 모델 값: 한 마디 약 0.46원.
 */
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) {
  const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, "");
}
import puppeteer from "puppeteer-core";
const { createClient } = await import("@supabase/supabase-js");
const { devKey } = await import("../../src/lib/dot/dev");

const [slug, ...lines] = process.argv.slice(2);
if (!slug || !lines.length) { console.error("사용: <slug> <말1> [말2 …]"); process.exit(1); }
const BASE = "https://dugeundot.com";
const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
const email = `peek-${Date.now()}@dot.test`;
const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
if (error) { console.error("링크 못 만듦:", error.message); process.exit(1); }
const p = data.properties;
const magic = `${BASE}/auth/confirm?token_hash=${p.hashed_token}&type=${p.verification_type ?? "magiclink"}`;
const key = devKey();
if (!key) { console.error("개발자 열쇠가 없다"); process.exit(1); }

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true, userDataDir: mkdtempSync(join(tmpdir(), "dot-shot-")), args: ["--no-first-run", "--lang=ko-KR"],
  defaultViewport: { width: 390, height: 844, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
});
const out = `C:/Users/az518/Desktop/두근도트-스레드/chat-${slug}.png`;
try {
  const page = await browser.newPage();
  await page.setExtraHTTPHeaders({ "accept-language": "ko-KR,ko;q=0.9" });
  await page.goto(magic, { waitUntil: "networkidle2", timeout: 60_000 });
  await page.goto(`${BASE}/api/dot/dev?key=${key}`, { waitUntil: "networkidle2", timeout: 60_000 });
  await sleep(1500);   // 개발자 링크가 한 번 더 넘겨 보낸다 — 다 넘어간 뒤에 적는다
  await page.setCookie({ name: "dot_lang", value: "ko", domain: "dugeundot.com", path: "/" });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("dot_lang", "ko"); } catch {} });
  /* 개발자 링크가 운영 열쇠와 안 맞을 수 있다(11-30 실측: 한 마디 뒤 "오늘은 여기까지").
     찍는 동안만 오늘 하트를 넣어 둔다 — 계정째 끝에서 지운다. */
  {
    const { todayKST } = await import("../../src/lib/dot/bond");
    const { data: l } = await db.auth.admin.listUsers({ perPage: 1000 });
    const me = l?.users.find((x) => x.email === email);
    if (me) await db.from("dot_usage").upsert({ user_id: me.id, day: todayKST(), turns: 0, bonus_turns: 10 }, { onConflict: "user_id,day" });
  }
  await page.goto(`${BASE}/dot/${slug}?from=selftest`, { waitUntil: "networkidle2", timeout: 60_000 });
  await sleep(1500);
  // "이 방 쓰는 법" 안내는 닫고 찍는다
  if (await page.$(".kk-peek-close")) { await page.click(".kk-peek-close"); await sleep(600); }
  const 안내닫기 = async () => { for (let i = 0; i < 3; i++) { if (!(await page.$(".kk-peek-close"))) return; await page.click(".kk-peek-close").catch(() => {}); await sleep(500); } };
  for (const say of lines) {
    await 안내닫기();
    await page.click("textarea");
    await page.type("textarea", say);
    await page.click('[aria-label="보내기"]');
    // 답이 다 흘러나올 때까지 — 보내기 단추가 다시 살아나고 글이 멈출 때
    let last = "", same = 0;
    for (let i = 0; i < 60 && same < 4; i++) {
      await sleep(500);
      const now = await page.evaluate(() => document.body.innerText.length + "");
      same = now === last ? same + 1 : 0; last = now;
    }
    await sleep(800);
  }
  // 떠 있는 안내(출석 판 등)가 있으면 닫는다 — 안내는 답 뒤에 늦게 뜰 때가 있어 기다렸다 한 번 더
  await 안내닫기(); await sleep(2000); await 안내닫기();
  await page.keyboard.press("Escape").catch(() => {});
  await sleep(500);
  await page.screenshot({ path: out });
  console.log("찍음:", out);
  console.log(await page.evaluate(() => document.body.innerText.slice(0, 600)));
} finally {
  await browser.close();
  const { data: list } = await db.auth.admin.listUsers({ perPage: 1000 });
  const u = list?.users.find((x) => x.email === email);
  if (u) {
    for (const t of ["dot_messages", "dot_bonds", "dot_follows", "dot_turns", "dot_usage"]) await db.from(t).delete().eq("user_id", u.id);
    const { error: e } = await db.auth.admin.deleteUser(u.id);
    console.log(e ? `peek 계정 못 지움: ${e.message}` : "peek 계정 지움");
  }
}
