/**
 * **에이전트 앱 값 받는 문 시험** (12-02). 모델 0 · 값 0(일은 안 시킨다 — 문 앞에서 막히는지만).
 *   npx tsx engine/tools/agent_gate_check.mts   → engine/work/agent/값문.png
 *  ① 이번 달 일 9개면 10번째는 들어간다(무료 몫 안)  ② 10개면 11번째는 402 로 막힌다
 *  ③ 가짜 키는 거절된다  ④ 지난 달 일은 안 센다  ⑤ 화면에 "무료 10/10" 과 Pro 사기 칸이 뜬다
 * 실제 결제사(Polar) 공개 확인 주소에 가짜 키를 한 번 묻는다(값 0).
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
let 나쁨 = 0;
const 재기 = (n: string, ok: boolean, 본?: unknown) => { if (!ok) 나쁨++; console.log(ok ? "통과" : "실패", n, ok ? "" : JSON.stringify(본)); };
async function 띄우기(n이번: number, n지난: number) {
  const home = mkdtempSync(join(tmpdir(), "rk-gate-")), 폴더 = mkdtempSync(join(tmpdir(), "rk-w-"));
  mkdirSync(join(home, "runs"), { recursive: true });
  writeFileSync(join(home, "config.json"), JSON.stringify({ key: "sk-test-not-a-real-key-000000000000", lang: "ko" }));
  const 지난달 = new Date(); 지난달.setUTCMonth(지난달.getUTCMonth() - 1);
  for (let i = 0; i < n이번 + n지난; i++) {
    const at = (i < n이번 ? new Date() : 지난달).toISOString();
    writeFileSync(join(home, "runs", `${i.toString(16).padStart(10, "a")}.json`), JSON.stringify({ id: i.toString(16).padStart(10, "a"), task: `일 ${i}`, folder: 폴더, at, done: true, result: { passed: true, met: 1, total: 1 }, events: [] }));
  }
  const app = spawn(process.execPath, ["packages/director/dist/cli.mjs", "app", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, ROOKERY_LICENSE: "" } });
  const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
  const u = new URL(주소), T = u.searchParams.get("t")!, base = `${u.protocol}//${u.host}`;
  const api = (p: string, b?: unknown) => fetch(base + p, { method: b ? "POST" : "GET", headers: { "x-rookery-token": T, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }).then(async (r) => ({ status: r.status, j: await r.json() }));
  return { app, api, 주소, 폴더 };
}
{ // ② 10개 → 막힘, ③ 가짜 키, ⑤ 화면
  const { app, api, 주소, 폴더 } = await 띄우기(10, 0);
  try {
    const s = await api("/api/state");
    재기("상태에 이번 달 10 · 무료 10", s.j.used === 10 && s.j.free === 10 && s.j.pro === false, s.j);
    const r = await api("/api/run", { task: "x", folder: 폴더 });
    재기("11번째 일은 402 로 막힌다", r.status === 402 && r.j.error === "license", r);
    const k = await api("/api/license", { key: "RD-FAKE-0000-0000" });
    재기("가짜 키는 거절된다", k.status === 400 && k.j.error === "license-bad", k);
    const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1320, height: 860 } });
    const p = await b.newPage(); await p.evaluateOnNewDocument("globalThis.__name=(f)=>f");
    await p.goto(주소, { waitUntil: "networkidle0" });
    const 글 = await p.evaluate(() => document.body.innerText);
    재기("화면: 무료 10/10 과 Pro 사기 칸", /무료 10\/10/.test(글) && /Pro 사기/.test(글), 글.slice(0, 200));
    mkdirSync("engine/work/agent", { recursive: true }); await p.screenshot({ path: "engine/work/agent/값문.png" }); await b.close();
  } finally { app.kill(); }
}
{ // ① 9개 → 들어간다(일은 바로 멈춘다 — 키가 가짜라 계획에서 넘어진다), ④ 지난 달은 안 센다
  const { app, api, 폴더 } = await 띄우기(9, 30);
  try {
    const s = await api("/api/state");
    재기("지난 달 일은 안 센다(이번 달 9)", s.j.used === 9, s.j.used);
    const r = await api("/api/run", { task: "x", folder: 폴더 });
    재기("10번째 일은 들어간다", r.status === 200 && !!r.j.run, r);
    if (r.j.run) await api("/api/stop", { run: r.j.run });
  } finally { app.kill(); }
}
console.log(나쁨 ? `실패 ${나쁨}건` : "전부 통과");
process.exit(나쁨 ? 1 : 0);
