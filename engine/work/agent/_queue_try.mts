// 일하는 중에 보낸 말이 끝나면 이어서 맡겨지는지 — 실제 한 판(값: 작은 일 1판 + 이어진 일의 계획 1번)
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, mkdirSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && /^[A-Z_]+$/.test(l.slice(0, i))) process.env[l.slice(0, i)] ??= l.slice(i + 1).replace(/^"|"$/g, ""); }
const OUT = "engine/work/agent/queue"; mkdirSync(OUT, { recursive: true });
const home = mkdtempSync(join(tmpdir(), "rk-home-")), 폴더 = mkdtempSync(join(tmpdir(), "rk-q-"));
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const 밑 = new URL(주소), T = 밑.searchParams.get("t")!;
const api = async (p: string, b?: unknown) => (await fetch(밑.origin + p, { method: b ? "POST" : "GET", headers: { "x-rookery-token": T, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json() as Promise<any>;
const 쉬 = (ms: number) => new Promise((z) => setTimeout(z, ms));
const t0 = Date.now(); const br = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1536, height: 900 } });
try {
  const st0 = await api("/api/state");
  if (!st0.hasKey) { const k = await api("/api/key", { key: process.env.OPENAI_API_KEY }); if (k.error) throw new Error("key " + k.error); }
  const r = await api("/api/run", { task: "hello.txt 파일을 만들고 hi 한 줄만 적어 줘", folder: 폴더, lang: "ko" }); if (r.error) throw new Error(r.error);
  const p = await br.newPage(); const 오류: string[] = []; p.on("pageerror", (e) => 오류.push(String(e)));
  await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });`);
  await p.goto(주소, { waitUntil: "networkidle0" }); await p.click(`.item[data-run="${r.run}"]`);
  // 약속 확인 → 시작
  for (let i = 0; i < 90; i++) { await 쉬(1000); const b = await p.$("#startPlan"); if (b) { await b.click(); console.log("약속 시작", Math.round((Date.now() - t0) / 1000), "초"); break; } if (await p.evaluate(`!!(R&&R.ended)`)) break; }
  // 일하는 중에 말 보내기
  let 보냄 = false;
  for (let i = 0; i < 120 && !보냄; i++) { await 쉬(500); const 중 = await p.evaluate(`!!(R&&!R.ended&&R.rounds.length)`); if (중) { await p.evaluate(`document.querySelector("#fu").focus()`); await p.keyboard.type("hello.txt 에 bye 한 줄을 더 적어 줘", { delay: 40 }); console.log("다 쓴 뒤 칸 글:", await p.evaluate(`document.querySelector("#fu").value`), "· 칸에 머묾:", await p.evaluate(`document.activeElement&&document.activeElement.id`)); await p.evaluate(`document.querySelector("#fuGo").click()`); await 쉬(300); 보냄 = true; } }
  console.log("일하는 중에 보냄:", 보냄, "· 줄:", await p.evaluate(`JSON.stringify(fuQ)`), "· 보이는 표시:", await p.evaluate(`document.querySelector(".fuSt .qd")?.textContent||"없음"`));
  await p.screenshot({ path: `${OUT}/1-일하는중-줄섬.png` });
  // 끝나길 기다리고, 이어진 일이 생기는지
  let 새: any = null;
  for (let i = 0; i < 300 && !새; i++) { await 쉬(1000); const 허 = await p.$('[data-ap$=":1"]:not([disabled])'); if (허) { console.log("허락 요청 → 허락"); await p.evaluate(`document.querySelector('[data-ap$=":1"]:not([disabled])').click()`); } const s = await api("/api/state"); 새 = (s.runs || []).find((x: any) => x.id !== r.run) ?? null; }
  console.log("이어진 일:", 새 ? `${새.id} · ${새.task}` : "안 생김", "·", Math.round((Date.now() - t0) / 1000), "초");
  await 쉬(1500); await p.screenshot({ path: `${OUT}/2-이어서맡김.png` });
  console.log("화면이 새 일로 옮겨감:", await p.evaluate(`view`), "· 줄 비었나:", await p.evaluate(`fuQ===null`));
  if (새) {
    const v = JSON.parse(readFileSync(join(home, "runs", `${새.id}.json`), "utf8")); const tk = v.events.find((e: any) => e.type === "task")?.data;
    console.log("새 일 after =", tk?.after, "(첫 일", r.run, ")");
    // 이어진 일은 약속 단계에서 멈춘다 — 돈 더 안 쓰게 끈다
    for (let i = 0; i < 60; i++) { await 쉬(1000); const s = await api("/api/state"); const x = s.runs.find((y: any) => y.id === 새.id); if (x?.waiting || x?.done) break; }
    await api("/api/stop", { run: 새.id });
  }
  const 값 = readdirSync(join(home, "runs")).map((f) => JSON.parse(readFileSync(join(home, "runs", f), "utf8"))).map((v) => { const c = v.events.filter((e: any) => e.type === "cost" || e.type === "done").map((e: any) => e.data?.usd).filter((x: any) => x != null); return c.length ? Math.max(...c) : 0; });
  console.log("값 $", 값.map((x) => x.toFixed(4)).join(" + "), "= 약", Math.round(값.reduce((a, b) => a + b, 0) * 1450), "원 · 화면 오류:", 오류.length ? 오류 : "없음", "· 걸린", Math.round((Date.now() - t0) / 1000), "초");
} finally { await br.close(); app.kill(); }
