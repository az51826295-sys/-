/**
 * **로키 에이전트 앱 한 판 시험** (12-02). 값: 판단자 luna + 일 AI 몇 걸음 — 보통 $0.01~0.05.
 *   npx tsx engine/tools/agent_smoke.mts ["<일>"]
 * 앱(dist/agent.mjs)을 --no-open 으로 띄우고, 빈 임시 폴더에 일을 맡긴다. 열쇠는 .env.local 의 OPENAI_API_KEY 를 앱 설정에 넣는다(찍지 않는다).
 * 명령 허락은 `node ` 로 시작하는 것만 — 나머지는 거절한다(모델이 낸 명령을 무턱대고 돌리지 않는다).
 */
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && /^[A-Z_]+$/.test(l.slice(0, i))) process.env[l.slice(0, i)] ??= l.slice(i + 1).replace(/^"|"$/g, ""); }
const 일 = process.argv[2] ?? "Create greet.js exporting a function greet(name) that returns 'Hello, <name>!' and a test file test.js that uses node:assert to check greet('Rookery') and exits non-zero on failure.";
const home = mkdtempSync(join(tmpdir(), "rk-home-")), 폴더 = mkdtempSync(join(tmpdir(), "rk-work-"));
const app = spawn(process.execPath, [process.env.AGENT_BIN ?? "packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res, rej) => { app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }); setTimeout(() => rej(new Error("no start")), 15000); });
const u = new URL(주소), T = u.searchParams.get("t")!, base = `${u.protocol}//${u.host}`;
const api = (p: string, b?: unknown) => fetch(base + p, { method: b ? "POST" : "GET", headers: { "x-rookery-token": T, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }).then((r) => r.json());
try {
  const 막힘 = await fetch(base + "/api/state").then((r) => r.status);
  console.log("표 없이 부르면:", 막힘, 막힘 === 403 ? "(막힘 ✓)" : "(✗ 열려 있다)");
  const k = await api("/api/key", { key: process.env.OPENAI_API_KEY }); console.log("열쇠 저장:", k.ok ? "ok" : k.error);
  const r = await api("/api/run", { task: 일, folder: 폴더 }); console.log("run", r.run ?? r.error);
  const res = await fetch(`${base}/api/events?run=${r.run}&t=${T}`);
  const rd = res.body!.getReader(); let buf = ""; let 마지막계획: unknown = null;
  for (;;) {
    const { value, done } = await rd.read(); if (done) break;
    buf += new TextDecoder().decode(value);
    let i; while ((i = buf.indexOf("\n\n")) >= 0) {
      const 줄 = buf.slice(0, i); buf = buf.slice(i + 2);
      if (!줄.startsWith("data: ")) continue;
      const ev = JSON.parse(줄.slice(6)), d = ev.data;
      if (ev.type === "approve") { const ok = !process.env.SMOKE_DENY && /^node\s/.test(d.command); console.log(`  허락? ${d.command} → ${ok ? "예" : "아니오"}`); await api("/api/approve", { run: r.run, id: d.id, ok }); }
      else if (ev.type === "stage" && d.stage === "confirm") await api("/api/plan", { run: r.run, ok: true, plan: 마지막계획 });
      else if (ev.type === "plan" && (마지막계획 = d)) console.log(`계획: kind=${d.kind} · 명령 ${JSON.stringify(d.commands)} · 파일 ${JSON.stringify(d.files)} · 기준 ${d.criteria.length}`);
      else if (ev.type === "decide") console.log(`결정: ${d.seat}/${d.effort} 예측 ${Math.round(d.predicted * 100)}% (${d.via})`);
      else if (ev.type === "tool") console.log(`  ${d.name} ${d.path ?? d.command ?? ""}`);
      else if (ev.type === "checked") console.log(`확인 ${d.met}/${d.total}:`, d.results.map((x: { pass: boolean; what: string }) => `${x.pass ? "✓" : "✗"} ${x.what.slice(0, 50)}`).join(" | "));
      else if (ev.type === "learn") console.log(`배움: ${d.change} — ${d.lesson}`);
      else if (ev.type === "done") console.log(`끝: ${d.passed ? "통과" : "실패"} · $${d.usd.toFixed(4)}`);
      else if (ev.type === "error") console.log("오류:", d.message);
      else if (ev.type === "end") { rd.cancel(); break; }
    }
  }
  console.log("폴더:", readdirSync(폴더).join(", "));
  const s = await api("/api/state"); console.log("장부:", s.ledger.map((x: { seat: string; passed?: boolean }) => `${x.seat}:${x.passed}`).join(" "));
} finally { app.kill(); }
