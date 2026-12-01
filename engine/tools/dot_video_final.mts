/**
 * 채팅 영상 → 올릴 영상(11-30 사장님 "영상 마지막에 링크 보여줘야지").
 *   npx tsx engine/tools/dot_video_final.mts <원본.mp4> <slug> <캐릭터이름> [--seed 3] [--sec 3] [--out 이름]
 *   → Desktop/두근도트-영상/<이름>.mp4
 *
 * 1) 마지막 화면(3초): 캐릭터 얼굴 + "OO랑 대화하기" + 큰 글씨 dugeundot.com — 사이트 글꼴(Galmuri)로 HTML 을 그려 찍는다.
 * 2) 채팅 영상 뒤에 붙인다.
 * 3) 배경음(chiptune_bgm.mts, 코드로 만든 8비트 — 저작권 0)을 끝 화면까지 이어 깐다.
 * 만드는 방식(모델·도구)은 화면에 안 쓴다([[promo-hide-how-its-made]]).
 */
import { mkdtempSync, mkdirSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync, spawnSync } from "node:child_process";
import puppeteer from "puppeteer-core";
const ffmpeg = (await import("ffmpeg-static")).default as unknown as string;

const args = process.argv.slice(2);
const opt = (k: string, d: string) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const [src, slug, 이름] = args.filter((a, i) => !a.startsWith("--") && !(i > 0 && args[i - 1].startsWith("--")));
if (!src || !slug || !이름) { console.error("사용: <원본.mp4> <slug> <캐릭터이름> [--seed 3] [--sec 3] [--out 이름]"); process.exit(1); }
const SEED = opt("--seed", "3"), END = Number(opt("--sec", "3"));
const dir = "C:/Users/az518/Desktop/두근도트-영상";
mkdirSync(dir, { recursive: true });
const out = `${dir}/${opt("--out", `${slug}-final`)}.mp4`;
const tmp = mkdtempSync(join(tmpdir(), "dot-final-"));

const dur = (f: string) => { const m = (spawnSync(ffmpeg, ["-i", f], { encoding: "utf8" }).stderr ?? "").match(/Duration: (\d+):(\d+):([\d.]+)/); return m ? +m[1] * 3600 + +m[2] * 60 + +m[3] : 0; };
const 원본길이 = dur(src);
if (!원본길이) { console.error("원본 길이를 못 읽음:", src); process.exit(1); }

// 받침 있으면 "이랑"(고블린이랑·마왕이랑), 없으면 "랑"(유나랑) — 12-01 "고블린랑" 으로 찍혔다.
const 랑 = (w: string) => { const c = w.charCodeAt(w.length - 1); return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 ? "이랑" : "랑"; };
// 1) 끝 화면
const 얼굴 = resolve(`public/dot-sprites/${slug}/face/happy.png`);
const 글꼴 = resolve("public/fonts/Galmuri11-ko.woff2");
if (!existsSync(얼굴)) { console.error("얼굴 그림 없음:", 얼굴); process.exit(1); }
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face { font-family: G; src: url("file:///${글꼴.replace(/\\/g, "/")}") format("woff2"); }
html,body { margin:0; width:1080px; height:1920px; background:#15161c; color:#fff; font-family:G, sans-serif; }
.wrap { height:100%; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:56px; }
img { width:420px; height:420px; image-rendering:pixelated; border-radius:48px; background:#22242e; }
.talk { font-size:64px; color:#d9d0ff; }
.url { font-size:104px; letter-spacing:2px; padding:28px 48px; border:6px solid #6a5acd; border-radius:28px; background:#1e1b33; }
.sub { font-size:48px; color:#9aa0a8; }
</style><div class="wrap">
<img src="file:///${얼굴.replace(/\\/g, "/")}">
<div class="talk">${이름}${랑(이름)} 대화하기</div>
<div class="url">dugeundot.com</div>
<div class="sub">프로필 링크에서 바로 · 무료</div>
</div>`;
const browser = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--allow-file-access-from-files"], defaultViewport: { width: 1080, height: 1920 } });
const 끝그림 = join(tmp, "end.png");
try {
  const page = await browser.newPage();
  const htmlPath = join(tmp, "end.html");
  (await import("node:fs")).writeFileSync(htmlPath, html);
  await page.goto(`file:///${htmlPath.replace(/\\/g, "/")}`, { waitUntil: "load" });
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: 끝그림 as `${string}.png` });
} finally { await browser.close(); }

// 2) 끝 화면 영상 + 3) 붙이고 음악
const 끝영상 = join(tmp, "end.mp4");
execFileSync(ffmpeg, ["-y", "-loop", "1", "-i", 끝그림, "-t", String(END), "-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", 끝영상], { stdio: "ignore" });
const 합 = (원본길이 + END).toFixed(2);   // 음악 끝 페이드가 영상 끝과 맞게
const 음악 = join(tmp, "bgm.wav");
execFileSync(process.execPath, ["--import", "tsx", "engine/tools/chiptune_bgm.mts", "--sec", String(합), "--seed", SEED, "--out", 음악], { stdio: "ignore" });
execFileSync(ffmpeg, ["-y", "-i", src, "-i", 끝영상, "-i", 음악,
  "-filter_complex", "[0:v]fps=30,format=yuv420p,setsar=1[a];[1:v]setsar=1[b];[a][b]concat=n=2:v=1:a=0[v]",
  "-map", "[v]", "-map", "2:a", "-c:v", "libx264", "-crf", "20", "-pix_fmt", "yuv420p", "-c:a", "aac", "-b:a", "128k", "-af", "volume=0.8",
  "-shortest", "-movflags", "+faststart", out], { stdio: "ignore" });
console.log(`만듦: ${out} · ${dur(out).toFixed(1)}초 (원본 ${원본길이.toFixed(1)} + 끝 화면 ${END}) · 끝 그림 ${끝그림}`);
