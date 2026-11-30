/**
 * 운영 채팅을 실제로 해 보며 **세로 영상**으로 찍는다(11-30 홍보 = 짧은 영상). 한 편 약 1~2원(대화 몇 턴) · 계정은 만들고 지운다.
 *   npx tsx engine/tools/dot_chat_video.mts <slug> "말1" ["말2" …] [--out 이름]
 *   → Desktop/두근도트-영상/<이름>.mp4 (1080×1920, 30fps)
 *
 * 개발자 링크를 안 쓴다 — 화면 아래에 "개발자 링크 · 하트 ∞" 가 찍힌다. 대신 찍는 동안만 무제한 자격을 넣어
 * 손님이 실제로 보는 "무제한 대화 중" 그대로 찍힌다. 만든 방식은 영상에 안 드러난다([[promo-hide-how-its-made]]).
 */
import { readFileSync, mkdtempSync, mkdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) {
  const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, "");
}
import puppeteer from "puppeteer-core";
const { createClient } = await import("@supabase/supabase-js");
const ffmpeg = (await import("ffmpeg-static")).default as unknown as string;

const args = process.argv.slice(2);
const oi = args.indexOf("--out");
const name = oi >= 0 ? args[oi + 1] : null;
const [slug, ...lines] = args.filter((_, i) => i !== oi && i !== oi + 1);
if (!slug || !lines.length) { console.error('사용: <slug> "말1" ["말2" …] [--out 이름]'); process.exit(1); }
const BASE = "https://dugeundot.com";
const dir = "C:/Users/az518/Desktop/두근도트-영상";
mkdirSync(dir, { recursive: true });
const out = `${dir}/${name ?? `${slug}-${Date.now()}`}.mp4`;
const raw = join(mkdtempSync(join(tmpdir(), "dot-vid-")), "raw.webm");

const db = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.SUPABASE_SECRET_KEY!, { auth: { autoRefreshToken: false, persistSession: false } });
const email = `peek-${Date.now()}@dot.test`;
const { data, error } = await db.auth.admin.generateLink({ type: "magiclink", email });
if (error) { console.error("링크 못 만듦:", error.message); process.exit(1); }
const uid = data.user.id;
await db.from("dot_entitlements").upsert({ user_id: uid, menhera_until: new Date(Date.now() + 3600e3).toISOString(), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
const p = data.properties;
const magic = `${BASE}/auth/confirm?token_hash=${p.hashed_token}&type=${p.verification_type ?? "magiclink"}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const browser = await puppeteer.launch({
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  headless: true, userDataDir: mkdtempSync(join(tmpdir(), "dot-vid-ud-")), args: ["--no-first-run", "--lang=ko-KR"],
  defaultViewport: { width: 360, height: 640, deviceScaleFactor: 3, isMobile: true, hasTouch: true },
});
try {
  const page = await browser.newPage();
  await page.setExtraHTTPHeaders({ "accept-language": "ko-KR,ko;q=0.9" });
  await page.evaluateOnNewDocument(() => { try { localStorage.setItem("dot_lang", "ko"); localStorage.setItem("dot_gamehint_", "1"); localStorage.setItem("dot_invitehint", "1"); localStorage.setItem("dot-guide-v1", "1"); } catch {} });
  await page.goto(magic, { waitUntil: "networkidle2", timeout: 60_000 });
  await page.setCookie({ name: "dot_lang", value: "ko", domain: "dugeundot.com", path: "/" });
  await page.goto(`${BASE}/dot/${slug}?from=selftest`, { waitUntil: "networkidle2", timeout: 60_000 });
  await sleep(1500);
  const 안내닫기 = async () => { for (let i = 0; i < 3; i++) { if (!(await page.$(".kk-peek-close"))) return; await page.click(".kk-peek-close").catch(() => {}); await sleep(400); } };
  await 안내닫기();
  const rec = await page.screencast({ path: raw as `${string}.webm`, ffmpegPath: ffmpeg });
  await sleep(1200);
  for (const say of lines) {
    await 안내닫기();
    await page.click("textarea");
    await page.type("textarea", say, { delay: 110 });
    await sleep(400);
    await page.click('[aria-label="보내기"]');
    let last = "", same = 0;
    for (let i = 0; i < 60 && same < 4; i++) {
      await sleep(400);
      const now = await page.evaluate(() => document.body.innerText.length + "");
      same = now === last ? same + 1 : 0; last = now;
    }
    await sleep(1500);
  }
  await sleep(1200);
  await rec.stop();
  // 세로 1080×1920 · 30fps · 휴대폰 재생기가 다 받는 모양(H.264 yuv420p)
  execFileSync(ffmpeg, ["-y", "-i", raw, "-vf", "scale=1080:1920:flags=lanczos,fps=30", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-crf", "20", "-movflags", "+faststart", "-an", out], { stdio: "ignore" });
  const dur = spawnSync(ffmpeg, ["-i", out, "-f", "null", "-"], { encoding: "utf8" }).stderr ?? "";
  console.log("찍음:", out, existsSync(out) ? "" : "(파일 없음!)", dur.match(/time=(\S+)/g)?.at(-1) ?? "");
  console.log(await page.evaluate(() => document.body.innerText.slice(0, 500)));
} finally {
  await browser.close();
  for (const t of ["dot_messages", "dot_bonds", "dot_follows", "dot_usage", "dot_entitlements"]) await db.from(t).delete().eq("user_id", uid);
  const { error: e } = await db.auth.admin.deleteUser(uid);
  console.log(e ? `peek 계정 못 지움: ${e.message}` : "peek 계정 지움");
  try { rmSync(raw, { force: true }); } catch {}
}
