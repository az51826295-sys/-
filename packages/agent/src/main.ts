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
 *  · 명령은 **사람이 허락해야** 돈다(이 일 동안 전부 허락도 사람이 고른다).
 */
import http from "node:http";
import { homedir, platform } from "node:os";
import { join } from "node:path";
import { existsSync } from "node:fs";
import { spawn, execFile } from "node:child_process";
import { randomBytes } from "node:crypto";
import { runTask, store } from "./run";
// @ts-expect-error esbuild 가 글로 묶는다(--loader:.html=text)
import UI from "./ui.html";

const VERSION = "0.1.0";
if (process.argv.includes("--version")) { console.log(`rookery-agent ${VERSION}`); process.exit(0); }
const HOME = process.env.ROOKERY_AGENT_HOME || join(homedir(), ".rookery", "agent");
const db = store(HOME);
const TOKEN = randomBytes(16).toString("hex");

type Run = { id: string; events: { type: string; data: unknown }[]; subs: Set<http.ServerResponse>; waits: Map<string, (ok: boolean) => void>;
  allowAll: boolean; stopped: boolean; done: boolean };
const runs = new Map<string, Run>();

function 보내기(r: Run, type: string, data: unknown) {
  const ev = { type, data };
  r.events.push(ev);
  for (const s of r.subs) s.write(`data: ${JSON.stringify(ev)}\n\n`);
}
const json = (res: http.ServerResponse, code: number, v: unknown) => { res.writeHead(code, { "content-type": "application/json; charset=utf-8" }); res.end(JSON.stringify(v)); };
async function body(req: http.IncomingMessage): Promise<Record<string, unknown>> {
  let s = ""; for await (const c of req) { s += c; if (s.length > 200_000) break; }
  try { return JSON.parse(s || "{}"); } catch { return {}; }
}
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
    json(res, 200, { hasKey: !!c.key, keyTail: c.key ? c.key.slice(-4) : "", recent: c.recent ?? [], lang: c.lang ?? "",
      seats: db.seats(), card: db.scorecard(), ledger: db.ledger().slice(-30).reverse(), home: HOME });
    return;
  }
  if (url.pathname === "/api/key" && req.method === "POST") {
    const b = await body(req); const key = String(b.key ?? "").trim();
    if (!/^sk-[A-Za-z0-9_\-]{20,}$/.test(key)) { json(res, 400, { error: "That does not look like an OpenAI key (sk-…)." }); return; }
    // 열쇠가 살아 있나 한 번 두드린다(모델 목록 — 값 0)
    try { const r = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
      if (r.status === 401) { json(res, 400, { error: "OpenAI says this key is wrong (401)." }); return; } } catch { /* 오프라인이면 저장만 */ }
    db.saveConfig({ key }); json(res, 200, { ok: true }); return;
  }
  if (url.pathname === "/api/lang" && req.method === "POST") { const b = await body(req); db.saveConfig({ lang: String(b.lang ?? "") }); json(res, 200, { ok: true }); return; }
  if (url.pathname === "/api/pick-folder") { json(res, 200, { folder: await 폴더고르기() }); return; }
  if (url.pathname === "/api/run" && req.method === "POST") {
    const b = await body(req); const task = String(b.task ?? "").trim(), folder = String(b.folder ?? "").trim();
    const c = db.config();
    if (!c.key) { json(res, 400, { error: "key" }); return; }
    if (!task || !folder) { json(res, 400, { error: "task and folder" }); return; }
    if (!existsSync(folder)) { json(res, 400, { error: `folder not found: ${folder}` }); return; }
    db.saveConfig({ recent: [folder, ...(c.recent ?? []).filter((x) => x !== folder)].slice(0, 6) });
    const r: Run = { id: randomBytes(5).toString("hex"), events: [], subs: new Set(), waits: new Map(), allowAll: false, stopped: false, done: false };
    runs.set(r.id, r);
    json(res, 200, { run: r.id });
    runTask({ task, folder, home: HOME, key: c.key, brain: c.brain,
      emit: (type, data) => 보내기(r, type, data),
      stopped: () => r.stopped,
      ask: (command) => new Promise((ok) => {
        if (r.allowAll) { ok(true); return; }
        const id = randomBytes(4).toString("hex");
        r.waits.set(id, ok);
        보내기(r, "approve", { id, command });
      }),
    }).catch((e) => 보내기(r, "error", { message: String((e as Error).message ?? e).slice(0, 400) }))
      .finally(() => { r.done = true; 보내기(r, "end", {}); });
    return;
  }
  if (url.pathname === "/api/events") {
    const r = runs.get(url.searchParams.get("run") ?? ""); if (!r) { json(res, 404, { error: "run" }); return; }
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
    const b = await body(req); const r = runs.get(String(b.run ?? "")); if (r) { r.stopped = true; for (const f of r.waits.values()) f(false); r.waits.clear(); }
    json(res, 200, { ok: true }); return;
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
  if (exe) { spawn(exe, [`--app=${u}`, "--window-size=1120,820", `--user-data-dir=${join(HOME, "window")}`, "--no-first-run"], { detached: true, stdio: "ignore" }).unref(); return; }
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
