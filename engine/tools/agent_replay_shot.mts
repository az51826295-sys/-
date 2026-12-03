/**
 * **지난 일 다시 틀어 찍기** (12-03) — AI 를 안 부르고(값 0) 이미 끝난 일의 기록으로 화면만 찍는다. UI 를 고칠 때 쓴다.
 *   npx tsx engine/tools/agent_replay_shot.mts [home 폴더]   → engine/work/agent/r-{1,2,..}.png
 * home 을 안 주면 임시 폴더의 가장 최근 rk-home-* (agent_shot 이 남긴 것)을 쓴다.
 */
import { spawn } from "node:child_process";
import { mkdirSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";

const home = process.argv[2] ?? readdirSync(tmpdir()).filter((x) => x.startsWith("rk-home-")).map((x) => join(tmpdir(), x))
  .sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
const OUT = "engine/work/agent"; mkdirSync(OUT, { recursive: true });
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 } });
const 쉼 = (ms: number) => new Promise((r) => setTimeout(r, ms));
try {
  const p = await b.newPage();
  p.on("pageerror", (e) => console.log("화면 오류:", String(e).slice(0, 200)));
  await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => '${process.argv.includes("en") ? "en-US" : "ko-KR"}' });`);
  await p.goto(주소, { waitUntil: "networkidle0" });
  const 수 = (await p.$$("[data-run]")).length;
  console.log("home:", home, "· 일", 수);
  for (let i = 0; i < Math.min(수, 3); i++) {
    await (await p.$$(".item[data-run]"))[i].click(); await 쉼(2500);
    await p.screenshot({ path: `${OUT}/r-${i + 1}.png` });
  }
  console.log("사진:", OUT);
} finally { await b.close(); app.kill(); }
