/**
 * **로키 에이전트 데모 영상** (12-02 홍보, 12-03 다시). 실제 앱 화면에서 실제 일을 한 판 맡겨 찍는다(값: 일 한 판, 보통 60~70원).
 *   npx tsx engine/tools/agent_demo_video.mts ko   → Desktop/로키-홍보/demo-ko.mp4 (한국어 화면)
 *   npx tsx engine/tools/agent_demo_video.mts en   → demo-en.mp4 (영어 화면)
 * 12-03: puppeteer screencast 가 두 번 다 "write EOF"(ffmpeg 관)로 죽었다 → **사진을 계속 찍어 이어 붙인다**.
 *   찍은 시각을 같이 적어 두고, 일하는 구간만 빨리 감아 전체를 약 35초로. 지어낸 화면은 없다 — 확인서 숫자는 그 판의 실제 값이다.
 * 허락 단추는 `node ` 명령만 누른다.
 */
import { spawn, execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && /^[A-Z_]+$/.test(l.slice(0, i))) process.env[l.slice(0, i)] ??= l.slice(i + 1).replace(/^"|"$/g, ""); }
const ffmpeg = (await import("ffmpeg-static")).default as unknown as string;
const 말 = process.argv.includes("en") ? "en" : "ko";
const OUT = process.env.DEMO_OUT ?? "C:/Users/az518/Desktop/로키-홍보"; mkdirSync(OUT, { recursive: true });
const 임시 = mkdtempSync(join(tmpdir(), "rk-demo-")), 사진 = join(임시, "f"); mkdirSync(사진);
const home = mkdtempSync(join(tmpdir(), "rk-home-")), 폴더 = mkdtempSync(join(tmpdir(), "todo-app-"));
writeFileSync(join(home, "config.json"), JSON.stringify({ key: process.env.OPENAI_API_KEY, lang: 말, mode: "risky" }));
const app = spawn(process.execPath, ["packages/director/dist/cli.mjs", "app", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const W = 1280, H = 800;
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: W, height: H, deviceScaleFactor: 1 } });
const 쉼 = (ms: number) => new Promise((r) => setTimeout(r, ms));
const 표시: Record<string, number> = {}; let t0 = 0;
const 찍기 = (이름: string) => { 표시[이름] = (Date.now() - t0) / 1000; };
const 틀: { f: string; t: number }[] = []; let 도는 = true;
let 결과 = "";
try {
  const p = await b.newPage();
  await p.evaluateOnNewDocument(`globalThis.__name = (f) => f; Object.defineProperty(navigator, 'language', { get: () => '${말 === "en" ? "en-US" : "ko-KR"}' });`);
  await p.goto(주소, { waitUntil: "networkidle0" });
  await p.evaluate(`folderNow = ${JSON.stringify(폴더)}; paint();`);
  await 쉼(500);
  // 사진기: 앞의 사진이 끝나면 바로 다음(보통 초당 6~10장)
  t0 = Date.now();
  const 사진기 = (async () => { let i = 0; while (도는) { const t = (Date.now() - t0) / 1000; const f = join(사진, `${String(i++).padStart(5, "0")}.jpg`); try { await p.screenshot({ path: f as `${string}.jpg`, type: "jpeg", quality: 88 }); 틀.push({ f, t }); } catch { } await 쉼(60); } })();
  await 쉼(900);
  await p.type("#task", 말 === "en" ? "Make a to-do list web page here (index.html + app.js). Add and delete items, keep them after a reload."
    : "이 폴더에 할 일 목록 웹페이지(index.html + app.js)를 만들어 줘. 추가·삭제가 되고 새로고침해도 남아야 해.", { delay: 32 });
  await 쉼(700); await p.click("#go"); 찍기("go");
  for (let i = 0; i < 240 && !(await p.$("#startPlan")); i++) await 쉼(500);
  찍기("promise"); await 쉼(3500);
  await p.click("#startPlan"); 찍기("start");
  for (let i = 0; i < 600; i++) {
    await 쉼(500);
    for (const 단추 of await p.$$('[data-ap$=":1"]')) {
      if (await 단추.evaluate((x) => (x as HTMLButtonElement).disabled)) continue;
      const 카드 = await 단추.evaluateHandle((x) => x.closest(".ask"));
      const 명령 = await (카드 as any).$eval("pre", (e: Element) => e.textContent ?? "");
      if (/^node\s/.test(명령)) await 단추.click(); else await (await (카드 as any).$('[data-ap$=":0"]')).click();
    }
    if (await p.$("#openR")) break;
  }
  찍기("done"); await 쉼(2800);
  await p.click('[data-tab="preview"]'); await 쉼(3200);
  await p.click('[data-tab="receipt"]'); await 쉼(2600); 찍기("end");
  결과 = await p.$eval(".big", (e) => e.textContent ?? "");
  도는 = false; await 사진기;
  console.log("구간:", JSON.stringify(표시), "사진", 틀.length, "장 · 결과:", 결과);

  // 사진마다 머무는 시간 = 다음 사진까지. 일하는 구간(start→done)만 빨리 감아 전체 약 35초.
  const 일 = 표시.done - 표시.start, 나머지 = 표시.start + (표시.end - 표시.done), 배 = Math.max(1, 일 / Math.max(8, 35 - 나머지));
  const 목록: string[] = [];
  for (let i = 0; i < 틀.length; i++) {
    const a = 틀[i].t, z = i + 1 < 틀.length ? 틀[i + 1].t : a + 0.5;
    let 초 = z - a; if (a >= 표시.start && a < 표시.done) 초 /= 배;
    목록.push(`file '${틀[i].f.split("\\").join("/")}'`, `duration ${Math.max(0.001, 초).toFixed(4)}`);
  }
  목록.push(`file '${틀[틀.length - 1].f.split("\\").join("/")}'`);
  writeFileSync(join(임시, "frames.txt"), 목록.join("\n"));
  const 몸 = join(임시, "body.mp4");
  execFileSync(ffmpeg, ["-y", "-f", "concat", "-safe", "0", "-i", join(임시, "frames.txt"), "-vf", `fps=30,scale=${W}:${H},format=yuv420p`, "-c:v", "libx264", "-crf", "20", 몸], { stdio: "ignore" });
  console.log(`일 구간 ${일.toFixed(0)}초 → ${배.toFixed(1)}배 빨리`);

  // 앞뒤 글 카드 — 새 화면(흰 바탕)과 같은 결
  const 카드 = async (글: string, 밑: string, 파일: string, 초: number) => {
    const c = await b.newPage(); await c.setViewport({ width: W, height: H });
    await c.setContent(`<body style="margin:0;background:#f6f6f5;color:#1d1d1f;font-family:'Segoe UI','Malgun Gothic',sans-serif;display:flex;flex-direction:column;align-items:center;justify-content:center;height:${H}px;text-align:center">
      <div style="font-size:50px;font-weight:600;line-height:1.35;max-width:1080px;letter-spacing:-.02em">${글}</div>${밑 ? `<div style="font-size:26px;color:#fff;background:#1d1d1f;border-radius:12px;padding:10px 22px;margin-top:30px;font-family:Consolas,monospace">${밑}</div>` : ""}</body>`);
    const png = join(임시, 파일 + ".png"); await c.screenshot({ path: png }); await c.close();
    const mp4 = join(임시, 파일 + ".mp4");
    execFileSync(ffmpeg, ["-y", "-loop", "1", "-i", png, "-t", String(초), "-vf", `fps=30,format=yuv420p,scale=${W}:${H}`, "-c:v", "libx264", "-crf", "20", mp4], { stdio: "ignore" });
    return mp4;
  };
  const 판 = { en: ["Your AI agent says “done.”<br>Do you believe it?", "", "Rookery promises the checks <i>before</i> the work,<br>runs them, and hands you a receipt.", "npx rookery-director app"],
               ko: ["AI 에이전트가 “다 했어요” 하면<br>믿으세요?", "", "로키는 일하기 <i>전에</i> 확인 방법을 약속하고,<br>실제로 돌려 보고, 확인서를 줍니다.", "github.com/az51826295-sys/rookery-director"] } as const;
  const [a1, b1, a2, b2] = 판[말];
  const 앞 = await 카드(a1, b1, "앞", 2.6), 뒤 = await 카드(a2, b2, "뒤", 3.6);
  const 이음 = join(임시, "all.txt"); writeFileSync(이음, [앞, 몸, 뒤].map((f) => `file '${f.split("\\").join("/")}'`).join("\n"));
  execFileSync(ffmpeg, ["-y", "-f", "concat", "-safe", "0", "-i", 이음, "-c", "copy", "-movflags", "+faststart", `${OUT}/demo-${말}.mp4`], { stdio: "ignore" });
  console.log("만듦:", `${OUT}/demo-${말}.mp4`, "· 확인서:", 결과);
} finally { 도는 = false; await b.close(); app.kill(); }
