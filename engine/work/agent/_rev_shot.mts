// 마지막 검토 판을 다시 찍는다(값 0) + 첫 화면 일 종류 메뉴
import { spawn } from "node:child_process";
import { readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
const home = process.env.RKHOME ?? readdirSync(tmpdir()).filter((x) => x.startsWith("rk-home-")).map((x) => join(tmpdir(), x)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0];
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1536, height: 900 } });
try {
  const p = await b.newPage(); const 오류: string[] = []; p.on("pageerror", (e) => 오류.push(String(e)));
  await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });`);
  await p.goto(주소, { waitUntil: "networkidle0" }); await (await p.$$(".item[data-run]"))[0].click(); await new Promise((z) => setTimeout(z, 2000));
  await p.screenshot({ path: "engine/work/agent/review/3-검토결과-고침.png" });
  const 위 = async (s: string) => console.log(s, await p.evaluate(`[document.body.scrollTop, document.querySelector(".frame").scrollTop, Math.round(document.querySelector(".frame").getBoundingClientRect().top), Math.round(document.querySelector(".frame").getBoundingClientRect().height), document.querySelector(".chat").scrollTop]`));
  await 위("지난일");
  await p.click("#railNew"); await new Promise((z) => setTimeout(z, 400)); await 위("처음"); await p.click("#kindB"); await new Promise((z) => setTimeout(z, 300)); await 위("메뉴");
  await p.screenshot({ path: "engine/work/agent/review/4-종류메뉴.png" });
  console.log("화면 오류:", 오류.length ? 오류 : "없음");
} finally { await b.close(); app.kill(); }
