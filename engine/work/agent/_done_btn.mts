import { spawn } from "node:child_process"; import { tmpdir } from "node:os"; import { join } from "node:path"; import puppeteer from "puppeteer-core";
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: join(tmpdir(), "rk-home-QI084P"), OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1536, height: 900 } }); const 쉬 = (ms: number) => new Promise((z) => setTimeout(z, ms));
try { const p = await b.newPage(); const 오류: string[] = []; p.on("pageerror", (e) => 오류.push(String(e)));
  await p.goto(주소, { waitUntil: "networkidle0" }); await p.click(".item[data-run]"); await 쉬(1500);
  console.log("결과 창 열림:", await p.evaluate(`wsOpen&&tab`), "· 결과 보기 단추 있음:", !!(await p.$("#doneR")));
  await p.click('[data-tab="prog"]'); await 쉬(300); console.log("진행 탭으로 → 결과 보기 단추 있음:", !!(await p.$("#doneR")));
  await p.click("#doneR"); await 쉬(300); console.log("누르면 →", await p.evaluate(`tab`), "· 단추 숨음:", !(await p.$("#doneR")));
  await p.click("#railNew"); await 쉬(300); await p.click('[data-gs="3"]'); await 쉬(1500); console.log("첫 화면 '결과 확인하기' →", await p.evaluate(`[!!view, tab, wsOpen]`));
  await p.screenshot({ path: "engine/work/agent/v10/40-결과창.png" }); console.log("화면 오류:", 오류.length ? 오류 : "없음");
} finally { await b.close(); app.kill(); }
