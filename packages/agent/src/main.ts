#!/usr/bin/env node
/**
 * **rookery-agent** — 로키 AI 에이전트 PC 앱 입구 (12-02).
 *   npx rookery-agent        → 이 컴퓨터에서만 열리는 화면(127.0.0.1)을 앱 창(Edge/Chrome --app)으로 띄운다
 *   npx rookery-agent --no-open  → 창을 안 띄우고 주소만 찍는다
 *
 * 지키는 것:
 *  · 127.0.0.1 에만 문을 연다. 그리고 **창마다 한 번 만든 표(token)** 가 없으면 아무 요청도 안 받는다 —
 *    다른 웹사이트가 이 주소로 몰래 "명령 돌려" 를 보내는 길(CSRF)을 막는다. 명령이 도는 앱이라 이게 첫 문이다.
 *  · 열쇠는 ~/.rookery/agent/config.json 에만. OpenAI 로만 간다(BYOK). 명령에는 열쇠를 안 넘긴다.
 *  · 명령 허락은 **맡기는 정도**(매번 / 위험한 것만 / 다 맡기기)를 따른다. 같은 일에서 같은 명령은 한 번만 묻는다 —
 *    전부 물으면 사람이 안 읽고 누른다(AWS 지침·사장님 화면 검토 12-02). 지우기·밖으로 보내기는 다 맡겨도 묻는다.
 * 12-02 UI v1(사장님 "UI 중요해"): 왼쪽 일 목록 · 가운데 약속→결정→일→허락 · 오른쪽 진행/바뀐 파일/확인서.
 */
import http from "node:http";
import { homedir, platform } from "node:os";
import { join, resolve, sep, relative } from "node:path";
import { existsSync, readFileSync, writeFileSync, mkdirSync, readdirSync, statSync } from "node:fs";
import { spawn, execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { runTask, reviewTask, store, 배움개수, type Plan } from "./run";
import { gate, PLAN, SALE } from "../../../src/lib/director/license";
// @ts-expect-error esbuild 가 글로 묶는다(--loader:.html=text)
import UI from "./ui.html";

/** 꾸러미(rookery-director)와 같은 번호를 쓴다 — 새 판 알림이 npm 의 최신 번호와 견준다. */
/** 12-03 **두 예측 나란히** — 같은 판들(기계 예측이 적힌 첫 판)에서 로키(판단자)와 기계(루프 식)의 브라이어. 로키가 더 크면(나쁘면) 판단 값이 헛돈이다. */
function 두예측(rows: { passed?: boolean; predictedPass: number; basePredicted?: number }[]) {
  const 둘 = rows.filter((e) => typeof e.passed === "boolean" && typeof e.basePredicted === "number");
  if (!둘.length) return {};
  const b = (f: (e: (typeof 둘)[number]) => number) => 둘.reduce((a, e) => a + (f(e) - (e.passed ? 1 : 0)) ** 2, 0) / 둘.length;
  return { pair: { n: 둘.length, rookery: b((e) => e.predictedPass), machine: b((e) => e.basePredicted!) } };
}

const VERSION = process.env.ROOKERY_TEST_VERSION || "0.5.7";   // 시험용 덮어쓰기: 낡은 판인 척해서 새 판 알림을 본다
/** 받는 곳 — 공개 저장소의 한 경로(늘 최신으로 덮어쓴다). 브라우저 확장으로는 10MB 넘는 파일을 Releases 에 못 올려 저장소 파일로 둔다(12-03). */
const RELEASES = "https://github.com/az51826295-sys/rookery-director/raw/main/download/Rookery-windows.zip";
/** **새 판 알림** (12-03 사장님 "업데이트는 어캐해?") — 켤 때 한 번 npm 의 최신 번호만 묻는다(우리 서버 없음, 손님 정보 안 보냄). */
let 새판: string | null = null;
const 번호 = (v: string) => v.split(".").map((x) => Number.parseInt(x, 10) || 0);
const 더새것 = (a: string, b: string) => { const [x, y] = [번호(a), 번호(b)]; for (let i = 0; i < 3; i++) { if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); } return false; };
fetch("https://registry.npmjs.org/rookery-director/latest", { signal: AbortSignal.timeout(5000) })
  .then((r) => r.json()).then((j: { version?: string }) => { if (j.version && 더새것(j.version, VERSION)) 새판 = j.version; }).catch(() => { /* 오프라인이면 조용히 */ });
if (process.argv.includes("--version")) { console.log(`rookery-agent ${VERSION}`); process.exit(0); }
const HOME = process.env.ROOKERY_AGENT_HOME || join(homedir(), ".rookery", "agent");
const RUNS = join(HOME, "runs");
mkdirSync(RUNS, { recursive: true });
const db = store(HOME);
const TOKEN = randomBytes(16).toString("hex");

type Mode = "every" | "risky" | "auto";
type Run = { id: string; task: string; folder: string; at: string; after?: string; afterTask?: string; events: { type: string; data: unknown }[]; subs: Set<http.ServerResponse>;
  waits: Map<string, (ok: boolean) => void>; planWait?: (p: Plan | null) => void; okCmds: Set<string>; allowAll: boolean; stopped: boolean; done: boolean;
  result?: { passed: boolean; met?: number; total?: number } };
const runs = new Map<string, Run>();

/* ── 명령의 위험도 ── 지우기·밖으로 보내기·시스템 바꾸기·받아서 깔기. 틀리게 안전으로 보느니 위험으로 본다. */
const 아주위험 = /\b(rm|rmdir|rd|del|erase|format|mkfs|shutdown|reboot|git\s+push|scp|rsync|reg\s+(add|delete)|Remove-Item|sudo|chmod|chown|diskpart)\b|>\s*\/dev\/|\|\s*(sh|bash|iex)\b/i;
const 위험 = /\b(curl|wget|Invoke-WebRequest|iwr|npm\s+(i|install|add|publish)|npx\s+(?!tsc|tsx|eslint|prettier|vitest|jest)|yarn\s+add|pnpm\s+(add|install)|pip3?\s+install|winget|choco|brew|apt(-get)?|mv|move|ren|rename|setx|git\s+(reset|clean|checkout)|kill|taskkill|Start-Process)\b/i;
export function 위험도(cmd: string): "danger" | "risky" | "safe" { return 아주위험.test(cmd) ? "danger" : 위험.test(cmd) ? "risky" : "safe"; }

function 보내기(r: Run, type: string, data: unknown) {
  const ev = { type, data, at: Date.now() };
  r.events.push(ev);
  for (const s of r.subs) s.write(`data: ${JSON.stringify(ev)}\n\n`);
  if (type === "done") { const d = data as { passed: boolean; met?: number; total?: number }; r.result = { passed: d.passed, met: d.met, total: d.total }; }
  if (type !== "delta") 저장(r);   // 12-03 멈춘 자리를 나중에 볼 수 있게 — 단계마다 남긴다
}
function 저장(r: Run) {
  try { writeFileSync(join(RUNS, `${r.id}.json`), JSON.stringify({ id: r.id, task: r.task, folder: r.folder, at: r.at, after: r.after, afterTask: r.afterTask, result: r.result, done: r.done, events: r.events })); } catch { /* 디스크 */ }
}
/** 12-03 이어서 시키기 — 앞 일의 부탁·결과·요약을 다음 일에 건넨다(메모리에 없으면 파일에서) */
function 앞일(id: string): { task: string; folder: string; earlier: string } | null {
  const 살아 = runs.get(id);
  let v: { task: string; folder: string; events: { type: string; data: unknown }[] } | null = 살아 ? { task: 살아.task, folder: 살아.folder, events: 살아.events } : null;
  if (!v) { const f = join(RUNS, `${id.replace(/[^a-f0-9]/g, "")}.json`); if (existsSync(f)) try { v = JSON.parse(readFileSync(f, "utf8")); } catch { v = null; } }
  if (!v) return null;
  const 요약 = [...v.events].reverse().find((e) => e.type === "summary")?.data as { text?: string } | undefined;
  const 끝 = [...v.events].reverse().find((e) => e.type === "done")?.data as { passed?: boolean; met?: number; total?: number; results?: { what: string; pass: boolean }[] } | undefined;
  const 떨 = (끝?.results ?? []).filter((x) => !x.pass).map((x) => `- failed: ${x.what}`).join("\n");
  const 검 = [...v.events].reverse().find((e) => e.type === "review")?.data as { findings?: { severity: string; title: string; file: string; line: number; detail: string; fix: string }[] } | undefined;
  const 검토글 = 검?.findings?.length ? `Review findings:\n${검.findings.map((f) => `- [${f.severity}] ${f.title} (${f.file}${f.line ? `:${f.line}` : ""}): ${f.detail}${f.fix ? ` Fix: ${f.fix}` : ""}`).join("\n")}` : "";
  return { task: v.task, folder: v.folder, earlier: [`Earlier request: ${v.task}`, 끝 ? `Result: ${끝.passed ? "passed" : "not passed"} ${끝.met ?? 0}/${끝.total ?? 0}` : "", 요약?.text ? `What was done: ${요약.text}` : "", 떨, 검토글].filter(Boolean).join("\n").slice(0, 6000) };
}
function 지난일(): { id: string; task: string; folder?: string; at: string; result?: Run["result"]; done: boolean; stopped?: boolean; waiting?: boolean; after?: string; upd?: number }[] {
  const 들 = readdirSync(RUNS).filter((f) => f.endsWith(".json")).map((f) => { try { const v = JSON.parse(readFileSync(join(RUNS, f), "utf8")); return { id: v.id, task: v.task, folder: v.folder, at: v.at, result: v.result, done: !!v.done, stopped: !v.done, after: v.after, upd: statSync(join(RUNS, f)).mtimeMs }; } catch { return null; } })
    .filter(Boolean) as { id: string; task: string; folder?: string; at: string; result?: Run["result"]; done: boolean; stopped?: boolean; waiting?: boolean; after?: string; upd?: number }[];
  for (const r of runs.values()) { const i = 들.findIndex((x) => x.id === r.id); const v = { id: r.id, task: r.task, folder: r.folder, at: r.at, result: r.result, done: r.done, waiting: !r.done && (!!r.planWait || r.waits.size > 0), after: r.after, upd: i >= 0 ? 들[i].upd : Date.now() }; if (i >= 0) 들[i] = v; else 들.push(v); }
  return 들.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 60);
}
/** 12-02 **값 받는 문** — 판단 엔진(MCP)과 같은 문(license.ts). 이번 달(UTC) 맡긴 **일** 수로 센다(다시 하는 판은 안 센다).
    무료 PLAN.freePerMonth 개 뒤엔 Pro 키(Polar, $PLAN.proUsdPerMonth/월). 키 확인은 결제사의 공개 주소로만 간다. */
function 이번달일(): number {
  const 달 = new Date().toISOString().slice(0, 7);
  return 지난일().filter((r) => String(r.at).slice(0, 7) === 달).length;
}
const 열쇠 = () => (db.config() as { license?: string }).license || process.env.ROOKERY_LICENSE || undefined;
async function 문(): Promise<{ ok: boolean; why: string; used: number }> {
  const used = 이번달일();
  const g = await gate(HOME, used, 열쇠(), {});
  return { ok: g.ok, why: g.ok ? g.why : g.message, used };
}
const json = (res: http.ServerResponse, code: number, v: unknown) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(v)); };
async function body(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let s = ""; for await (const c of req) { s += c; if (s.length > 400_000) break; }
  try { return JSON.parse(s || "{}"); } catch { return {}; }
}
function 안(root: string, p: string): string | null { const f = resolve(root, p); const r = resolve(root); return f === r || f.startsWith(r + sep) ? f : null; }
/** 폴더 고르기 — 운영체제 창을 띄운다(Windows: PowerShell 폴더 창, macOS: osascript). */
function 폴더고르기(): Promise<string | null> {
  return new Promise((res) => {
    if (platform() === "win32") {
      const ps = "Add-Type -AssemblyName System.Windows.Forms; $f = New-Object System.Windows.Forms.FolderBrowserDialog; $f.ShowNewFolderButton = $true; if ($f.ShowDialog() -eq 'OK') { [Console]::OutputEncoding = [Text.Encoding]::UTF8; Write-Output $f.SelectedPath }";
      execFile("powershell.exe", ["-NoProfile", "-STA", "-Command", ps], { windowsHide: false }, (e, out) => res(e ? null : out.trim() || null));
    } else if (platform() === "darwin") {
      execFile("osascript", ["-e", 'POSIX path of (choose folder with prompt "Work folder")'], (e, out) => res(e ? null : out.trim() || null));
    } else res(null);
  });
}
function 열기(p: string) {
  const [c, a] = platform() === "win32" ? ["explorer.exe", [p]] : platform() === "darwin" ? ["open", [p]] : ["xdg-open", [p]];
  spawn(c as string, a as string[], { detached: true, stdio: "ignore" }).unref();
}
const 이스 = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
/** **확인서 한 장** — 작업 폴더의 .rookery/ 에 혼자 열리는 HTML 로 남긴다(서버 없이 공유된다). */
function 확인서(r: Run): string | null {
  const d = [...r.events].reverse().find((e) => e.type === "done")?.data as Record<string, any> | undefined;
  const 잠금 = [...r.events].reverse().find((e) => e.type === "locked" || e.type === "plan")?.data as Record<string, any> | undefined;
  if (!d) return null;
  const 파일 = [...new Set(r.events.filter((e) => e.type === "tool" && (e.data as any).name === "write").map((e) => (e.data as any).path as string))];
  const 줄 = (d.results ?? []).map((x: any) => `<tr><td class="${x.pass ? "p" : "f"}">${x.pass ? "✓" : "✗"}</td><td>${이스(x.what)}<div class="w">${이스(x.why)}</div></td><td class="k">${x.kind === "ai" ? "AI review" : x.kind === "page" ? "browser" : "machine"}</td></tr>`).join("");
  const 마지막판 = d.round ?? 1;
  const 사진 = r.events.filter((e) => e.type === "shot" && (e.data as any).round === 마지막판).map((e) => `<figure style="margin:14px 0"><img src="${이스(String((e.data as any).file).replace(".rookery/", ""))}" style="width:100%;border:1px solid #2a2a35;border-radius:8px"><figcaption class="s">${이스((e.data as any).page)}</figcaption></figure>`).join("");
  const html = `<!doctype html><meta charset="utf-8"><title>Rookery receipt</title><style>body{font:15px/1.55 system-ui,"Malgun Gothic",sans-serif;background:#111115;color:#ecebf2;max-width:720px;margin:40px auto;padding:0 20px}
h1{font-size:40px;margin:4px 0;color:${d.passed ? "#5fc27a" : "#ef6f6c"}}.s{color:#8e8c9c;font-size:13px}table{width:100%;border-collapse:collapse;margin-top:14px}td{border-bottom:1px solid #2a2a35;padding:8px 6px;vertical-align:top}
.p{color:#5fc27a}.f{color:#ef6f6c}.w{color:#8e8c9c;font-size:12.5px}.k{color:#8e8c9c;font-size:12px;white-space:nowrap}.g{display:grid;grid-template-columns:auto 1fr;gap:4px 16px;margin-top:12px;font-size:14px}</style>
<div class="s">Rookery receipt · ${이스(new Date(r.at).toLocaleString())}</div><h1>${d.met ?? 0} / ${d.total ?? 0} ${d.passed ? "passed" : "not passed"}</h1>
<div>${이스(r.task)}</div><div class="g"><span class="s">Checks</span><span>locked before any work (${(잠금?.commands?.length ?? 0) + (잠금?.files?.length ?? 0) + (잠금?.pages?.length ?? 0)} machine · ${잠금?.criteria?.length ?? 0} AI review)</span>
<span class="s">Rookery predicted</span><span>${Math.round((d.predicted ?? 0) * 100)}%</span><span class="s">AI</span><span>${이스(d.seat)} · round ${d.round ?? 1}</span>
<span class="s">Cost</span><span>$${Number(d.usd ?? 0).toFixed(4)}</span><span class="s">Time</span><span>${d.sec ?? "?"}s</span><span class="s">Files</span><span>${파일.map(이스).join(", ") || "—"}</span></div>
<table>${줄}</table>${사진}<p class="s">Made with Rookery — AI makes. Machines check. Rookery decides.</p>`;
  const 곳 = join(r.folder, ".rookery"); mkdirSync(곳, { recursive: true });
  const f = join(곳, `receipt-${r.id}.html`); writeFileSync(f, html);
  return f;
}

/* ── 미리보기 (12-03, Cursor 의 오른쪽 칸) ──────────────────────────────────────────────
   AI 가 만든 페이지를 앱 안에서 띄운다. **다른 포트(다른 출처)** 의 따로 선 서버로만 내준다 — 같은 출처면 그 페이지의 스크립트가
   부모 화면의 표(token)를 읽어 명령 API 를 부를 수 있다. 미리보기 서버는 파일만 읽어 주고, 표도 따로(PREVIEW_TOKEN)다.
   그 일의 폴더 밖은 못 읽는다(안()). */
const PREVIEW_TOKEN = randomBytes(12).toString("hex");
let 미리보기포트 = 0;
const 종류: Record<string, string> = { ".html": "text/html; charset=utf-8", ".htm": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json; charset=utf-8", ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".gif": "image/gif",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".ico": "image/x-icon", ".wav": "audio/wav", ".mp3": "audio/mpeg", ".ogg": "audio/ogg", ".txt": "text/plain; charset=utf-8", ".woff2": "font/woff2" };
const 미리보기 = http.createServer((req, res) => {
  const m = /^\/p\/([a-f0-9]+)\/([a-f0-9]+)\/(.*)$/.exec(decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname));
  if (!m || m[1] !== PREVIEW_TOKEN) { res.writeHead(403); res.end(); return; }
  const r = runs.get(m[2]) ?? (() => { try { return JSON.parse(readFileSync(join(RUNS, `${m[2]}.json`), "utf8")); } catch { return null; } })();
  const fp = r ? 안(r.folder, m[3] || "index.html") : null;
  if (!fp || !existsSync(fp)) { res.writeHead(404, { "content-type": "text/plain; charset=utf-8" }); res.end("not found"); return; }
  const ext = (fp.match(/\.[a-z0-9]+$/i)?.[0] ?? "").toLowerCase();
  res.writeHead(200, { "content-type": 종류[ext] ?? "application/octet-stream", "cache-control": "no-store" });
  res.end(readFileSync(fp));
});
미리보기.listen(0, "127.0.0.1", () => { 미리보기포트 = (미리보기.address() as { port: number }).port; });

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://127.0.0.1");
  if (url.pathname === "/" && req.method === "GET") {
    if (url.searchParams.get("t") !== TOKEN) { res.writeHead(403); res.end("Open Rookery from the app window."); return; }
    res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
    res.end((UI as string).replace("__TOKEN__", TOKEN).replace("__VERSION__", VERSION));
    return;
  }
  // 모든 API 는 표가 있어야 한다(SSE 는 주소에, 나머지는 머리에)
  const 표 = req.headers["x-rookery-token"] ?? url.searchParams.get("t");
  if (표 !== TOKEN) { json(res, 403, { error: "token" }); return; }

  if (url.pathname === "/api/state") {
    const c = db.config();
    const 판 = 이번달일(), pro = !!열쇠();
    json(res, 200, { used: 판, free: PLAN.freePerMonth, pro, price: PLAN.proUsdPerMonth, buyUrl: SALE.buyUrl, hasKey: !!(c.key || c.anthropicKey), keyTail: c.key ? c.key.slice(-4) : "", aKeyTail: c.anthropicKey ? c.anthropicKey.slice(-4) : "", recent: c.recent ?? [], lang: c.lang ?? "", mode: (c as { mode?: Mode }).mode ?? "risky", ui: (c as { ui?: unknown }).ui ?? {},
      seats: db.seats(), card: { ...db.scorecard(), ...두예측(db.ledger()), learnN: 배움개수(HOME) }, runs: 지난일(), home: HOME, version: VERSION, update: 새판, preview: 미리보기포트 ? `http://127.0.0.1:${미리보기포트}/p/${PREVIEW_TOKEN}` : null, zip: /[\\/]app[\\/]rookery-agent\.cjs$/.test(process.argv[1] ?? "") });
    return;
  }
  if (url.pathname === "/api/key" && req.method === "POST") {
    const b = await body(req); const key = String(b.key ?? "").trim();
    if (!/^sk-[A-Za-z0-9_\-]{20,}$/.test(key)) { json(res, 400, { error: "bad-key" }); return; }
    // 12-03 열쇠 모양으로 회사를 가른다: sk-ant- 는 Anthropic, 나머지 sk- 는 OpenAI. 둘 다 넣으면 로키가 일마다 둘 중에서 고른다.
    const 앤트 = key.startsWith("sk-ant-");
    // 열쇠가 살아 있나 한 번 두드린다(모델 목록 — 값 0)
    try { const r = 앤트 ? await fetch("https://api.anthropic.com/v1/models", { headers: { "x-api-key": key, "anthropic-version": "2023-06-01" } })
        : await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
      if (r.status === 401) { json(res, 400, { error: "key-401" }); return; } } catch { /* 오프라인이면 저장만 */ }
    db.saveConfig(앤트 ? { anthropicKey: key } : { key }); json(res, 200, { ok: true, provider: 앤트 ? "anthropic" : "openai" }); return;
  }
  if (url.pathname === "/api/license" && req.method === "POST") {
    const b = await body(req); const key = String(b.key ?? "").trim();
    if (!key) { db.saveConfig({ license: "" }); json(res, 200, { ok: true }); return; }
    const g = await gate(HOME, Number.MAX_SAFE_INTEGER, key, {});   // 무료 몫을 다 쓴 셈 치고 키만 본다
    if (!g.ok) { json(res, 400, { error: "license-bad" }); return; }
    db.saveConfig({ license: key }); json(res, 200, { ok: true }); return;
  }
  if (url.pathname === "/api/update" && req.method === "POST") { 열기(RELEASES); json(res, 200, { ok: true }); return; }
  if (url.pathname === "/api/buy" && req.method === "POST") { if (SALE.buyUrl) 열기(SALE.buyUrl); json(res, 200, { ok: true }); return; }
  if (url.pathname === "/api/settings" && req.method === "POST") {
    const b = await body(req); const c: Record<string, unknown> = {};
    if (typeof b.lang === "string") c.lang = b.lang;
    if (b.mode === "every" || b.mode === "risky" || b.mode === "auto") c.mode = b.mode;
    if (b.ui && typeof b.ui === "object") { // 12-03 화면 설정 — 보관·읽음·정렬·묶기·촘촘하게(알려진 칸만 받는다)
      const u = b.ui as Record<string, unknown>, n: Record<string, unknown> = { ...((db.config() as { ui?: Record<string, unknown> }).ui ?? {}) };
      const 목록 = (x: unknown) => (Array.isArray(x) ? x.filter((y) => typeof y === "string").slice(-500) : undefined);
      if (목록(u.archived)) n.archived = 목록(u.archived); if (목록(u.seen)) n.seen = 목록(u.seen);
      if (u.sort === "updated" || u.sort === "created") n.sort = u.sort; if (u.group === "folder" || u.group === "none") n.group = u.group;
      for (const k of ["compact", "triedPal", "modeSet", "gsHide"]) if (typeof u[k] === "boolean") n[k] = u[k];
      if (u.theme === "dark" || u.theme === "light") n.theme = u.theme; // 12-03 어둡게가 기본
      c.ui = n;
    }
    db.saveConfig(c); json(res, 200, { ok: true }); return;
  }
  if (url.pathname === "/api/pick-folder") { json(res, 200, { folder: await 폴더고르기() }); return; }
  if (url.pathname === "/api/run" && req.method === "POST") {
    const b = await body(req); const 검토 = b.kind === "review";
    const task = String(b.task ?? "").trim() || (검토 ? (String(b.lang ?? (db.config() as { lang?: string }).lang ?? "") === "en" ? "Review the changes" : "바뀐 코드 검토") : "");
    const 앞 = b.after ? 앞일(String(b.after)) : null;
    const folder = String(b.folder ?? 앞?.folder ?? "").trim();
    const c = db.config();
    if (!c.key && !c.anthropicKey) { json(res, 400, { error: "key" }); return; }
    if (!task || !folder) { json(res, 400, { error: "task-folder" }); return; }
    if (!existsSync(folder)) { json(res, 400, { error: "no-folder" }); return; }
    const 들어감 = await 문();
    if (!들어감.ok) { json(res, 402, { error: "license", used: 들어감.used, free: PLAN.freePerMonth, price: PLAN.proUsdPerMonth }); return; }
    db.saveConfig({ recent: [folder, ...(c.recent ?? []).filter((x) => x !== folder)].slice(0, 6) });
    const r: Run = { id: randomBytes(5).toString("hex"), task, folder: resolve(folder), at: new Date().toISOString(), events: [], subs: new Set(), waits: new Map(),
      okCmds: new Set(), allowAll: false, stopped: false, done: false, ...(앞 ? { after: String(b.after), afterTask: 앞.task } : {}) };
    runs.set(r.id, r);
    json(res, 200, { run: r.id });
    보내기(r, "task", { task, folder: r.folder, ...(검토 ? { kind: "review" } : {}), ...(앞 ? { after: r.after, afterTask: 앞.task } : {}) });
    const 말 = String(b.lang ?? c.lang ?? "");
    (검토 ? reviewTask : runTask)({ task, folder, home: HOME, ...(앞 ? { earlier: 앞.earlier } : {}), key: c.key, anthropicKey: c.anthropicKey, brain: c.brain, lang: 말 === "ko" ? "Korean" : 말 === "en" ? "English" : undefined,
      emit: (type, data) => 보내기(r, type, data),
      stopped: () => r.stopped,
      confirmPlan: (plan) => new Promise((ok) => { r.planWait = ok; }),
      ask: (command) => new Promise((ok) => {
        const mode = ((db.config() as { mode?: Mode }).mode ?? "risky") as Mode, 등급 = 위험도(command);
        const 묻기 = 등급 === "danger" || mode === "every" ? 등급 === "danger" || (!r.okCmds.has(command) && !r.allowAll)
          : mode === "risky" ? 등급 === "risky" && !r.okCmds.has(command) && !r.allowAll : false;
        if (!묻기) { 보내기(r, "auto", { command, level: 등급 }); ok(true); return; }
        const id = randomBytes(4).toString("hex");
        r.waits.set(id, (yes) => { if (yes) r.okCmds.add(command); ok(yes); });
        보내기(r, "approve", { id, command, level: 등급 });
      }),
    }).catch((e) => 보내기(r, "error", { message: String((e as Error).message ?? e).slice(0, 400) }))
      .finally(() => { r.done = true; 보내기(r, "end", {}); });
    return;
  }
  if (url.pathname === "/api/plan" && req.method === "POST") {
    const b = await body(req); const r = runs.get(String(b.run ?? "")); if (!r?.planWait) { json(res, 404, { error: "run" }); return; }
    const w = r.planWait; r.planWait = undefined;
    w(b.ok ? (b.plan as Plan) : null);
    json(res, 200, { ok: true }); return;
  }
  if (url.pathname === "/api/events") {
    const id = url.searchParams.get("run") ?? "";
    const r = runs.get(id);
    if (!r) { // 지난 일 — 파일에서 그대로 다시 튼다
      const f = join(RUNS, `${id.replace(/[^a-f0-9]/g, "")}.json`);
      if (!existsSync(f)) { json(res, 404, { error: "run" }); return; }
      const v = JSON.parse(readFileSync(f, "utf8"));
      res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" });
      for (const ev of v.events) res.write(`data: ${JSON.stringify(ev)}\n\n`);
      if (!v.events.some((e: { type: string }) => e.type === "end")) res.write(`data: ${JSON.stringify({ type: "end", data: { replay: true } })}\n\n`);
      res.end(); return;
    }
    res.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", connection: "keep-alive" });
    for (const ev of r.events) res.write(`data: ${JSON.stringify(ev)}\n\n`);
    r.subs.add(res); req.on("close", () => r.subs.delete(res));
    return;
  }
  if (url.pathname === "/api/approve" && req.method === "POST") {
    const b = await body(req); const r = runs.get(String(b.run ?? "")); if (!r) { json(res, 404, { error: "run" }); return; }
    if (b.all) r.allowAll = true;
    const f = r.waits.get(String(b.id ?? "")); if (f) { r.waits.delete(String(b.id)); f(!!b.ok); 보내기(r, "approved", { id: b.id, ok: !!b.ok }); }
    json(res, 200, { ok: true }); return;
  }
  if (url.pathname === "/api/stop" && req.method === "POST") {
    const b = await body(req); const r = runs.get(String(b.run ?? ""));
    if (r) { r.stopped = true; for (const f of r.waits.values()) f(false); r.waits.clear(); if (r.planWait) { const w = r.planWait; r.planWait = undefined; w(null); } }
    json(res, 200, { ok: true }); return;
  }
  if (url.pathname === "/api/file") { // 바뀐 파일 보기 — 그 일의 폴더 안에서만
    const id = url.searchParams.get("run") ?? ""; const r = runs.get(id) ?? (() => { try { return JSON.parse(readFileSync(join(RUNS, `${id.replace(/[^a-f0-9]/g, "")}.json`), "utf8")); } catch { return null; } })();
    const f = r ? 안(r.folder, url.searchParams.get("path") ?? "") : null;
    if (!f || !existsSync(f)) { json(res, 404, { error: "file" }); return; }
    json(res, 200, { path: relative(r.folder, f), text: readFileSync(f, "utf8").slice(0, 200_000) }); return;
  }
  if (url.pathname === "/api/shot") { // 화면 사진 — 그 일의 폴더 .rookery/shots 안에서만
    const id = url.searchParams.get("run") ?? ""; const r = runs.get(id) ?? (() => { try { return JSON.parse(readFileSync(join(RUNS, `${id.replace(/[^a-f0-9]/g, "")}.json`), "utf8")); } catch { return null; } })();
    const p = url.searchParams.get("file") ?? "";
    const f = r && p.startsWith(".rookery/shots/") && p.endsWith(".png") ? 안(r.folder, p) : null;
    if (!f || !existsSync(f)) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { "content-type": "image/png", "cache-control": "no-store" }); res.end(readFileSync(f)); return;
  }
  if (url.pathname === "/api/open" && req.method === "POST") {
    const b = await body(req); const id = String(b.run ?? ""); const r = runs.get(id) ?? (() => { try { return JSON.parse(readFileSync(join(RUNS, `${id.replace(/[^a-f0-9]/g, "")}.json`), "utf8")); } catch { return null; } })();
    if (!r) { json(res, 404, { error: "run" }); return; }
    if (b.what === "receipt") { const f = 확인서(r); if (!f) { json(res, 400, { error: "not-done" }); return; } 열기(f); json(res, 200, { path: f }); return; }
    열기(r.folder); json(res, 200, { ok: true }); return;
  }
  json(res, 404, { error: "not found" });
});

/** 앱 창 — Edge/Chrome 의 --app 창(주소창 없는 창). 없으면 기본 브라우저. 창 전용 프로필이라 손님 브라우저와 안 섞인다. */
function 창열기(u: string) {
  const 후보 = platform() === "win32"
    ? [`${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
       `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env["ProgramFiles(x86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
       `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`]
    : platform() === "darwin" ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"];
  const exe = 후보.find((p) => p && existsSync(p));
  if (exe) { spawn(exe, [`--app=${u}`, "--window-size=1320,860", `--user-data-dir=${join(HOME, "window")}`, "--no-first-run"], { detached: true, stdio: "ignore" }).unref(); return; }
  const cmd = platform() === "win32" ? ["cmd", ["/c", "start", "", u]] : platform() === "darwin" ? ["open", [u]] : ["xdg-open", [u]];
  spawn(cmd[0] as string, cmd[1] as string[], { detached: true, stdio: "ignore" }).unref();
}

const PORT = Number(process.env.ROOKERY_AGENT_PORT || 0);
server.listen(PORT, "127.0.0.1", () => {
  const port = (server.address() as { port: number }).port;
  const u = `http://127.0.0.1:${port}/?t=${TOKEN}`;
  console.log(`Rookery Agent ${VERSION} — ${u}\n(close this window to quit)`);
  if (!process.argv.includes("--no-open")) 창열기(u);
});
