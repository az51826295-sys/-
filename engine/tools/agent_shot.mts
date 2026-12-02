/**
 * **로키 에이전트 앱 화면 사진** (12-02). 앱을 --no-open 으로 띄우고 헤드리스로 화면에서 일을 하나 맡겨 끝까지 찍는다.
 *   npx tsx engine/tools/agent_shot.mts  → engine/work/agent/화면.png   (값: 판단자+일 AI 한 판, 보통 $0.01 아래)
 * 허락 단추는 `node ` 명령만 누른다.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && /^[A-Z_]+$/.test(l.slice(0, i))) process.env[l.slice(0, i)] ??= l.slice(i + 1).replace(/^"|"$/g, ""); }
const OUT = "engine/work/agent"; mkdirSync(OUT, { recursive: true });
const home = mkdtempSync(join(tmpdir(), "rk-home-")), 폴더 = mkdtempSync(join(tmpdir(), "rk-work-"));
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1100, height: 900, deviceScaleFactor: 1 } });
try {
  const p = await b.newPage();
  await p.evaluateOnNewDocument("globalThis.__name = (f) => f; Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });");
  await p.goto(주소, { waitUntil: "networkidle0" });
  await p.screenshot({ path: `${OUT}/처음.png` });
  await p.type("#key", process.env.OPENAI_API_KEY!); await p.click("#saveKey"); await new Promise((r) => setTimeout(r, 2500));
  await p.$eval("#folder", (e, v) => { (e as HTMLInputElement).value = v as string; }, 폴더);
  await p.type("#task", "이 폴더에 calc.js 를 만들어 줘. add(a,b), mul(a,b) 를 내보내고, test.js 로 node:assert 를 써서 확인해. 틀리면 0 아닌 값으로 끝나야 해.");
  await p.click("#go");
  for (let i = 0; i < 240; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    for (const 카드 of await p.$$(".ev.ask")) {
      const 명령 = await 카드.$eval("pre", (e) => e.textContent ?? "");
      const 단추 = await 카드.$('button[data-a="1"]');
      if (단추 && !(await 단추.evaluate((x) => (x as HTMLButtonElement).disabled))) await (/^node\s/.test(명령) ? 단추 : (await 카드.$('button[data-a="0"]'))!).click();
    }
    if (!(await p.$eval("#go", (e) => (e as HTMLButtonElement).disabled))) break;
  }
  await new Promise((r) => setTimeout(r, 800));
  await p.screenshot({ path: `${OUT}/화면.png`, fullPage: true });
  console.log("사진:", OUT);
} finally { await b.close(); app.kill(); }
