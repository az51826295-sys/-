// 첫 화면을 어둡게(기본)·밝게 둘 다 찍는다(값 0)
import { spawn } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
const home = process.env.RKHOME ?? join(tmpdir(), "rk-home-QI084P");
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1536, height: 900 } });
try {
  const p = await b.newPage(); const 오류: string[] = []; p.on("pageerror", (e) => 오류.push(String(e)));
  await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });`);
  await p.goto(주소, { waitUntil: "networkidle0" }); await new Promise((z) => setTimeout(z, 500));
  await p.screenshot({ path: "engine/work/agent/v10-dark/30-처음-어둡게.png" });
  await p.click("#railSet"); await new Promise((z) => setTimeout(z, 400));
  await p.screenshot({ path: "engine/work/agent/v10-dark/31-설정-테마.png" });
  await p.select("#sTheme", "light"); await new Promise((z) => setTimeout(z, 500));
  console.log("밝게 고른 뒤 body.light:", await p.evaluate(`document.body.classList.contains("light")`), "배경:", await p.evaluate(`getComputedStyle(document.body).backgroundColor`));
  await p.screenshot({ path: "engine/work/agent/v10-dark/32-설정-밝게.png" });
  await p.reload({ waitUntil: "networkidle0" }); await new Promise((z) => setTimeout(z, 500));
  console.log("다시 열어도 밝게:", await p.evaluate(`document.body.classList.contains("light")`));
  await p.evaluate(`fetch("/api/settings"+location.search.replace("?t=","?t="),{method:"POST"})`).catch(() => 0);
  await p.click("#railSet"); await new Promise((z) => setTimeout(z, 400)); await p.select("#sTheme", "dark"); await new Promise((z) => setTimeout(z, 400));
  console.log("되돌림 어둡게:", !(await p.evaluate(`document.body.classList.contains("light")`)), "배경:", await p.evaluate(`getComputedStyle(document.body).backgroundColor`));
  console.log("화면 오류:", 오류.length ? 오류 : "없음");
} finally { await b.close(); app.kill(); }
