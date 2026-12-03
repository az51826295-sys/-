/**
 * **로키 에이전트 — 일 한 건** (12-02 사장님 "로키 AI 에이전트 앱으로 만들자": PC 앱 · 뭐든(로키가 나눔) · 자기 열쇠).
 *
 * 한 건의 고리:
 *   ① **계획** — 판단자가 일의 종류와 **확인 방법을 먼저 잠근다**(명령·있어야 할 파일·읽어서 볼 기준). 일한 뒤에 정하면 일한 걸 통과시키는 자가 된다.
 *   ② **자리** — 판단 엔진(decide)이 어느 AI 가, 얼마나 공들여 할지 정하고 통과 확률을 잠근다.
 *   ③ **일** — 그 AI 가 고른 폴더 **안에서만** 읽고 쓰고, 명령은 **사람이 허락해야** 돈다.
 *   ④ **확인** — 기계 먼저(명령 exit 0 · 파일 있음), 그다음 판단자가 결과를 읽고 기준마다 맞음/아님.
 *   ⑤ **배우기** — 떨어지면 learnFor: AI 를 바꾸나(seat) · 같은 AI 에 하나만 바꿔 다시(design) · 그만(stop). 교훈은 장부에.
 * 장부·자리 파일은 손님 컴퓨터(~/.rookery/agent). 손님 열쇠는 OpenAI 로만 간다.
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync, renameSync, cpSync, rmSync, appendFileSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { randomBytes } from "node:crypto";
import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { z } from "zod";
import { decide, escalate, learnFor, roundsOf, scorecard, normalizeEntry, type Seat, type LedgerEntry } from "../../../src/lib/director/index";
import { makeOpenAIBrain } from "../../../src/lib/director/openaiBrain";
import { makeAnthropicBrain } from "../../../src/lib/director/anthropicBrain";
import { costOf, isPriced } from "../../../src/lib/costs/pricing";
import { 화면보기, 브라우저경로, type PageCheck } from "./browser";

export type Row = LedgerEntry & { id: string };
export type Emit = (type: string, data: Record<string, unknown>) => void;

/* ─────────── 손님 파일 ─────────── */
export const SEATS_OPENAI: Seat[] = [
  { id: "gpt-5.6-luna", outPerMTok: 1.2, sees: true, note: "Cheapest. Reading, small edits, simple writing." },
  { id: "gpt-5-mini", outPerMTok: 2, sees: true, note: "Cheap. Everyday tasks." },
  { id: "gpt-5", outPerMTok: 10, sees: true, note: "Strong general work; follows formats well." },
  { id: "gpt-5.3-codex", outPerMTok: 14, note: "Code only. Best for multi-file programming." },
];
/** 12-03 Anthropic 열쇠가 있으면 같이 앉는다. 값은 pricing.ts 에 적힌 것만(값 모르는 모델은 장부가 조용히 틀린다). */
export const SEATS_CLAUDE: Seat[] = [
  { id: "claude-haiku-4-5", outPerMTok: 5, sees: true, note: "Anthropic. Fast and cheap; reading, small edits." },
  { id: "claude-sonnet-5", outPerMTok: 10, sees: true, note: "Anthropic. Strong coding agent; careful multi-step tool use." },
  { id: "claude-opus-5", outPerMTok: 25, sees: true, note: "Anthropic. Hardest tasks; most expensive." },
];
const 회사 = (seat: string) => (seat.startsWith("claude") ? "anthropic" : "openai");
function 읽기<T>(f: string, 기본: T): T { try { return existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : 기본; } catch { return 기본; } }
function 쓰기(f: string, v: unknown) { mkdirSync(dirname(f), { recursive: true }); const t = `${f}.tmp`; writeFileSync(t, JSON.stringify(v, null, 1)); renameSync(t, f); }
export function store(home: string) {
  const 자리파일 = join(home, "seats.json"), 장부파일 = join(home, "ledger.json"), 설정파일 = join(home, "config.json");
  return {
    seats(): Seat[] {
      if (!existsSync(자리파일)) 쓰기(자리파일, [...SEATS_OPENAI, ...SEATS_CLAUDE]);
      const s = 읽기<Seat[]>(자리파일, SEATS_OPENAI), 있는 = Array.isArray(s) && s.length ? s : SEATS_OPENAI;
      // 옛 파일(OpenAI 만)에 Claude 자리를 덧붙인다 — 손님이 고친 자리는 그대로
      return [...있는, ...SEATS_CLAUDE.filter((c) => !있는.some((x) => x.id === c.id))];
    },
    ledger(): Row[] { return 읽기<Row[]>(장부파일, []).map(normalizeEntry); },
    saveLedger(rows: Row[]) { 쓰기(장부파일, rows); },
    config(): { key?: string; anthropicKey?: string; brain?: string; recent?: string[]; lang?: string } { return 읽기(설정파일, {}); },
    saveConfig(c: Record<string, unknown>) { 쓰기(설정파일, { ...this.config(), ...c }); },
    scorecard() { return scorecard(this.ledger(), { seats: this.seats() }); },
  };
}

/* ─────────── 배우는 자(12-03) ───────────
 * 일 하나 = 한 줄(learn.jsonl, 이 컴퓨터에만). 무엇을 시켰고 · 어떻게 계획했고 · 어느 AI 가 · 몇 판 만에 · 무엇이 떨어졌고 · 무슨 교훈을 남겼나.
 * **아직 학습은 하지 않는다** — 나중에 작은 모델을 가르칠 재료를 모으는 것뿐. 파일 내용·열쇠는 안 적는다(이름만). 어디로도 안 보낸다. */
export function 배움기록(home: string, 줄: Record<string, unknown>) {
  try { mkdirSync(home, { recursive: true }); appendFileSync(join(home, "learn.jsonl"), JSON.stringify(줄) + "\n"); } catch { /* 기록 실패가 일을 막지 않는다 */ }
}
export function 배움개수(home: string): number {
  try { const f = join(home, "learn.jsonl"); return existsSync(f) ? readFileSync(f, "utf8").split("\n").filter(Boolean).length : 0; } catch { return 0; }
}

/* ─────────── 폴더 안에서만 ─────────── */
function 안(root: string, p: string): string {
  const full = resolve(root, p || ".");
  const r = resolve(root);
  if (full !== r && !full.startsWith(r + sep)) throw new Error(`outside the work folder: ${p}`);
  return full;
}
const 건너뜀 = new Set(["node_modules", ".git", ".next", "dist", "build", "__pycache__", ".venv"]);
function 목록(root: string, p: string, 깊이 = 2): string[] {
  const out: string[] = [];
  const 걷기 = (d: string, n: number) => {
    for (const name of readdirSync(d)) {
      if (out.length > 300) return;
      const f = join(d, name), rel = relative(root, f).split(sep).join("/");
      let st; try { st = statSync(f); } catch { continue; }
      if (st.isDirectory()) { out.push(rel + "/"); if (n > 1 && !건너뜀.has(name)) 걷기(f, n - 1); }
      else out.push(`${rel} (${st.size}B)`);
    }
  };
  걷기(안(root, p), 깊이);
  return out;
}
export function 명령돌리기(cmd: string, cwd: string, ms = 120_000): Promise<{ code: number | null; out: string }> {
  return new Promise((res) => {
    const ch = spawn(cmd, { cwd, shell: true, windowsHide: true, env: { ...process.env, OPENAI_API_KEY: "" } });
    let out = "";
    const 받기 = (b: Buffer) => { out += b.toString(); if (out.length > 20_000) out = out.slice(-20_000); };
    ch.stdout.on("data", 받기); ch.stderr.on("data", 받기);
    const t = setTimeout(() => { ch.kill(); out += `\n[stopped after ${ms / 1000}s]`; }, ms);
    ch.on("close", (code) => { clearTimeout(t); res({ code, out: out.slice(-8000) }); });
    ch.on("error", (e) => { clearTimeout(t); res({ code: -1, out: String(e) }); });
  });
}

/* ─────────── ① 계획 — 확인 방법을 먼저 잠근다 ─────────── */
const planSchema = z.object({
  kind: z.string().describe("ONE lowercase English word for the kind of task (e.g. code, game, docs, data, writing, fix, research). Reuse a word from the known kinds when it fits."),
  brief: z.string().describe("Clear instructions for the AI that will do the work: goal, files to create or change, constraints. 3-10 lines."),
  commands: z.array(z.string()).describe("Shell commands that exit 0 only if the work is right (run a test, run the script, build). Empty if nothing can be run. Max 3."),
  files: z.array(z.string()).describe("Paths (relative to the work folder) that must exist when done. Max 8."),
  criteria: z.array(z.string()).describe("1-5 checks a reviewer can decide by READING the result files (and looking at page screenshots). Concrete, not vague."),
  pages: z.array(z.object({
    path: z.string().describe("HTML file in the work folder, relative path"),
    script: z.string().describe("Body of an async JS function run INSIDE the loaded page. Interact (click, type, dispatch events) and return true only if the behavior is right. Empty string to only check it loads without errors."),
    afterReload: z.string().describe("Body of an async JS function run after reloading the page (localStorage persists). Return true if right. Empty string if not needed."),
  })).describe("Browser checks for web pages/games made in the folder: opened in a real browser, page errors are counted, scripts must return true, a screenshot is taken. [] if there is no web page. Max 2."),
});
const PLAN_SYS = `You plan one task for an AI agent that works inside ONE folder on the user's computer.
Write the brief for the worker, and LOCK how the result will be checked BEFORE any work is done.
Prefer machine checks (commands, files, browser page checks) — they cost nothing and cannot be talked into passing.
If the task makes a web page or browser game, ALWAYS add a page check that really interacts with it (e.g. type into the input, click add, check the list grew; afterReload: check it is still there).
Page checks run IN ORDER on the same page and storage: \`script\`, then a reload, then \`afterReload\` — afterReload sees exactly the state the script left behind.
Make them consistent: if afterReload expects an item to persist, the script must NOT delete it (test deleting with a second item instead). Read your checks once more and make sure ONE correct implementation can pass ALL of them.

Write the brief and criteria in the same language as the task.
Commands run in the work folder on {OS} with its default shell. Only use tools that surely exist there (node/python only if the folder or task implies them).
Never plan anything that deletes files outside the folder, installs system software, or touches credentials.`;

/* ─────────── ④ 확인 — 읽어서 보는 기준 ─────────── */
const judgeSchema = z.object({
  results: z.array(z.object({ criterion: z.string(), pass: z.boolean(), why: z.string() })),
  request: z.object({ pass: z.boolean(), why: z.string(), missing: z.array(z.string()) }).describe("Separately from the criteria: did the result do what the user's TASK asked?"),
});
/** 12-03 **부탁 심판자**(ask-judge, 8/8 이었던 것): 기준과 따로 "사람이 부탁한 걸 다 했나" 를 본다. 약속 밖이라 통과/실패엔 안 센다 — 사람에게 보이는 경고. */
const JUDGE_SYS = `You review the result of a task against fixed criteria. You see the files the agent wrote or changed (with how many lines were added/removed), and screenshots of its pages if any.
Write each "why" and the request fields in the same language as the task.
For EACH criterion answer pass true/false with one short reason. Be strict: if you cannot see evidence, it fails.
Then, separately, judge the REQUEST: re-read the user's task word by word. pass=false if anything the user clearly asked for is missing or done differently (list each in "missing"). Do not invent requirements the user did not ask for.`;

/** 12-03 **기계 예측**(루프의 식, 모델 안 부름): 같은 종류 첫 판들의 (통과+1)/(판+2). */
export function 기계예측(ledger: { kind: string; parent?: string; passed?: boolean }[], kind: string): { p: number; n: number } {
  const 첫 = ledger.filter((e) => e.kind === kind && !e.parent && typeof e.passed === "boolean");
  return { p: (첫.filter((e) => e.passed).length + 1) / (첫.length + 2), n: 첫.length };
}

/** 12-03 **이빨**(심판대에서 가져옴): 통과한 확인이 진짜 고장을 잡는지. 폴더 **사본**(작업 폴더/.rookery/teeth — 사람 파일은 안 건드린다,
 *  위로 올라가며 찾는 node_modules 도 그대로 보인다)에서 쓴 코드 파일을 하나씩 비우고 **기계 확인만** 다시 돌린다(AI 안 부름, 값 0).
 *  비웠는데 아무 확인도 안 떨어지면 그 파일에 대해 확인은 이빨이 없다 — 통과를 믿을 근거가 약하다는 뜻. */
const 심을파일 = /\.(m?js|cjs|jsx?|tsx?|py|html?)$/i;
export async function 이빨(root: string, 쓴: string[], 계획: Plan, ask: (c: string) => Promise<boolean>, stopped: () => boolean):
  Promise<{ planted: number; caught: number; items: { file: string; caught: boolean; by?: string }[]; unmeasured?: string }> {
  const 빈 = { planted: 0, caught: 0, items: [] as { file: string; caught: boolean; by?: string }[] };
  if (!계획.commands.length && !계획.pages.length) return { ...빈, unmeasured: "no-machine-checks" };
  // 시험 파일 자체는 안 비운다 — 비운 시험은 0 으로 끝나 "안 잡혔다" 로 잘못 센다(자를 망가뜨리는 건 일을 망가뜨리는 게 아니다)
  const 명령속 = 계획.commands.join(" ");
  const 시험파일 = (f: string) => /(^|[\\/._-])(tests?|specs?)([\\/._-]|$)/i.test(f) || 명령속.includes(f.split("/").pop()!);
  const 대상 = [...new Set(쓴)].filter((f) => 심을파일.test(f) && !시험파일(f)).slice(0, 4);
  if (!대상.length) return { ...빈, unmeasured: "no-code-files" };
  // 사본 크기 — node_modules·.git·.rookery 빼고 30MB 넘으면 안 한다
  let 크기 = 0; const 빼기 = new Set(["node_modules", ".git", ".rookery"]);
  const 재기 = (d: string) => { for (const n of readdirSync(d)) { if (빼기.has(n)) continue; const f = join(d, n); const s = statSync(f); if (s.isDirectory()) 재기(f); else 크기 += s.size; if (크기 > 30e6) return; } };
  재기(root); if (크기 > 30e6) return { ...빈, unmeasured: "folder-too-big" };
  const 사본 = join(root, ".rookery", "teeth", randomBytes(3).toString("hex"));
  try {
    // 폴더 통째 cpSync 는 "자기 안으로 복사" 라 거절된다 → 맨 위 칸마다 따로(.rookery·node_modules·.git 빼고)
    mkdirSync(사본, { recursive: true });
    for (const n of readdirSync(root)) if (!빼기.has(n)) cpSync(join(root, n), join(사본, n), { recursive: true });
    for (const f of 대상) {
      if (stopped()) break;
      const 파일 = join(사본, f); if (!existsSync(파일)) continue;
      const 원래 = readFileSync(파일);
      writeFileSync(파일, "");
      let by: string | undefined;
      for (const cmd of 계획.commands) { if (by) break; if (!(await ask(cmd))) continue; const x = await 명령돌리기(cmd, 사본, 60_000); if (x.code !== 0) by = cmd; }
      for (const pc of 계획.pages) {
        if (by) break;
        const pr = await 화면보기(사본, pc);
        if (pr.unmeasured) continue;
        if (!pr.loaded || pr.errors.length) by = `${pc.path} (errors)`; else if (pc.script?.trim() && !pr.script?.pass) by = `${pc.path} (script)`; else if (pc.afterReload?.trim() && !pr.reload?.pass) by = `${pc.path} (after reload)`;
      }
      writeFileSync(파일, 원래);
      빈.items.push({ file: f, caught: !!by, ...(by ? { by } : {}) });
    }
  } finally { try { rmSync(사본, { recursive: true, force: true }); } catch { /* 다음에 */ } }
  빈.planted = 빈.items.length; 빈.caught = 빈.items.filter((x) => x.caught).length;
  return 빈;
}

/* ─────────── ③ 일 — 도구 ─────────── */
const WORK_TOOLS = [
  { type: "function" as const, name: "list_files", description: "List files and folders under a path in the work folder (2 levels).", strict: false,
    parameters: { type: "object", properties: { path: { type: "string" } }, required: [] } },
  { type: "function" as const, name: "read_file", description: "Read a text file in the work folder (up to 40KB).", strict: false,
    parameters: { type: "object", properties: { path: { type: "string" } }, required: ["path"] } },
  { type: "function" as const, name: "write_file", description: "Create or overwrite a text file in the work folder. Write the WHOLE file content.", strict: false,
    parameters: { type: "object", properties: { path: { type: "string" }, content: { type: "string" } }, required: ["path", "content"] } },
  { type: "function" as const, name: "run_command", description: "Run a shell command in the work folder. The user must approve it. Use it to test your work.", strict: false,
    parameters: { type: "object", properties: { command: { type: "string" } }, required: ["command"] } },
  { type: "function" as const, name: "check_page", description: "Open an HTML file of the work folder in a real headless browser. Returns page errors, the result of your script (body of an async function that should return true) and the visible text. Use it to test web pages/games.", strict: false,
    parameters: { type: "object", properties: { path: { type: "string" }, script: { type: "string" }, afterReload: { type: "string" } }, required: ["path"] } },
  { type: "function" as const, name: "done", description: "Call when the task is complete. The summary is shown to the person who asked, who may not be a programmer: 1-2 short plain sentences on what they can now do and how to open or use it. No code identifiers, CSS selectors, function or variable names.", strict: false,
    parameters: { type: "object", properties: { summary: { type: "string" } }, required: ["summary"] } },
];
const WORK_SYS = `You are a careful agent working inside ONE folder on the user's computer ({OS}). Use the tools to do the task.
Rules: stay inside the folder · write whole files · test your work with run_command when it can be run · never touch credentials, never install system software, never delete things you did not create.
When finished, call done with a short plain-language summary for a non-programmer (what they can now do, how to open it; no code names). Your work will be checked by fixed checks you can see below — make them pass honestly.`;

export type Plan = { kind: string; brief: string; commands: string[]; files: string[]; criteria: string[]; pages: PageCheck[] };
export type RunInput = { task: string; folder: string; home: string; key?: string; anthropicKey?: string; /** 12-03 이어서 시키기 — 같은 폴더에서 앞서 한 일(사람이 이어서 고쳐 달라는 중) */ earlier?: string; brain?: string; maxRounds?: number; lang?: string;
  ask: (command: string) => Promise<boolean>; emit: Emit; stopped: () => boolean;
  /** 12-02 **약속 잠그기 전 사람 차례** — 사람이 기준을 고쳐서 돌려주거나(null 이면 그만). 없으면 그대로 간다. */
  confirmPlan?: (plan: Plan) => Promise<Plan | null> };

export async function runTask(inp: RunInput): Promise<{ passed: boolean; usd: number }> {
  const { emit } = inp;
  /** 기계 확인 글 — 사람 말로(12-02: 한국어 화면에 "exists" 가 섞여 있었다) */
  const ko = inp.lang === "Korean";
  const 글 = (k: string) => (ko ? ({ exists: "있음", missing: "없음", deny: "허락받지 못해 못 돌림", opens: "오류 없이 열린다", inter: "눌러 보는 시험", reload: "새로고침 뒤", zero: "오류 0", noload: "안 열림", notrun: "안 돌림", tru: "true 를 돌려줌" } as Record<string, string>)[k]
    : ({ exists: "exists", missing: "missing", deny: "not allowed to run", opens: "opens without errors", inter: "interaction test", reload: "after reload", zero: "0 errors", noload: "did not load", notrun: "not run", tru: "returned true" } as Record<string, string>)[k]) ?? k;
  const db = store(inp.home);
  const OS = process.platform === "win32" ? "Windows (cmd.exe)" : process.platform === "darwin" ? "macOS (zsh)" : "Linux (sh)";
  // 판단자: OpenAI 열쇠가 있으면 luna(제일 쌈), Anthropic 만 있으면 haiku
  const brain = inp.key ? makeOpenAIBrain(inp.brain || "gpt-5.6-luna", inp.key) : inp.anthropicKey ? makeAnthropicBrain("claude-haiku-4-5", inp.anthropicKey) : null;
  if (!brain) throw new Error("no API key");
  const meter = (u: { model: string; inputTokens: number; outputTokens: number }) =>
    isPriced(u.model) ? costOf({ backend: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens }) : 0;
  const client = inp.key ? new OpenAI({ apiKey: inp.key, maxRetries: 2, timeout: 180_000 }) : null;
  const aclient = inp.anthropicKey ? new Anthropic({ apiKey: inp.anthropicKey, maxRetries: 2, timeout: 180_000 }) : null;
  const root = resolve(inp.folder);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`folder not found: ${root}`);
  let 총 = 0;

  // ① 계획
  emit("stage", { stage: "plan" });
  const seats = db.seats().filter((x) => (회사(x.id) === "anthropic" ? !!aclient : !!client));
  const 아는종류 = [...new Set(db.ledger().map((e) => e.kind))].slice(0, 20);
  const 앞목록 = 목록(root, ".", 2).slice(0, 120).join("\n") || "(empty folder)";
  const p = await brain.generateStructuredOutput({
    systemInstructions: PLAN_SYS.replace("{OS}", OS),
    input: [`## Task\n${inp.task}`, ...(inp.earlier ? [`## Earlier work in this folder (the user is following up on it — plan only what this new request asks; keep what already works)\n${inp.earlier}`] : []), `## Known kinds\n${아는종류.join(", ") || "(none yet)"}`, `## Work folder now\n${앞목록}`].join("\n\n"),
    schema: planSchema as never, schemaName: "agent_plan", maxTokens: 16000, tier: "judgment",
  } as never) as { output: z.infer<typeof planSchema>; model: string; inputTokens: number; outputTokens: number };
  let 계획: Plan = p.output; 총 += meter(p);
  계획.commands = 계획.commands.slice(0, 3); 계획.files = 계획.files.slice(0, 8); 계획.criteria = 계획.criteria.slice(0, 5);
  계획.pages = (계획.pages ?? []).filter((x) => x?.path).slice(0, 2);
  if (계획.pages.length && !브라우저경로()) { emit("note", { text: "no-browser" }); 계획.pages = []; }
  emit("plan", { kind: 계획.kind, brief: 계획.brief, commands: 계획.commands, files: 계획.files, criteria: 계획.criteria, pages: 계획.pages, usd: 총 });
  if (inp.confirmPlan) {
    emit("stage", { stage: "confirm" });
    const 고친 = await inp.confirmPlan(계획);
    if (!고친 || inp.stopped()) { emit("done", { passed: false, stopped: "cancel", usd: 총 }); return { passed: false, usd: 총 }; }
    const 깎기 = (a: unknown, n: number) => (Array.isArray(a) ? a.map(String).map((x) => x.trim()).filter(Boolean).slice(0, n) : []);
    const 쪽 = Array.isArray(고친.pages) ? 고친.pages.filter((x) => x && typeof x.path === "string" && x.path.trim()).map((x) => ({ path: String(x.path).trim(), script: String(x.script ?? ""), afterReload: String(x.afterReload ?? "") })).slice(0, 3) : [];
    계획 = { ...계획, commands: 깎기(고친.commands, 5), files: 깎기(고친.files, 12), criteria: 깎기(고친.criteria, 8), pages: 쪽 };
    emit("locked", { commands: 계획.commands, files: 계획.files, criteria: 계획.criteria, pages: 계획.pages });
  }
  const 시작 = Date.now();
  let 마지막: { results: { what: string; pass: boolean; why: string; kind: string }[]; met: number; total: number; seat: string; predicted: number; round: number } | null = null;
  const 모든파일 = new Set<string>(), 교훈: string[] = [];
  const 끝내기 = (passed: boolean, extra: Record<string, unknown> = {}) => {
    배움기록(inp.home, { at: new Date().toISOString(), task: inp.task, kind: 계획.kind, brief: 계획.brief, plan: { commands: 계획.commands, criteria: 계획.criteria, pages: 계획.pages.map((x) => x.path) },
      files: [...모든파일].slice(0, 40), seat: 마지막?.seat, rounds: 마지막?.round ?? 0, passed, met: 마지막?.met, total: 마지막?.total,
      failed: (마지막?.results ?? []).filter((x) => !x.pass).map((x) => `${x.what} — ${x.why}`).slice(0, 8), lessons: 교훈,
      predicted: 마지막?.predicted, base: 기계, usd: Math.round(총 * 1e5) / 1e5, stopped: extra.stopped, teeth: extra.teeth ? { planted: (extra.teeth as { planted: number }).planted, caught: (extra.teeth as { caught: number }).caught } : undefined,
      requestMet: (extra.request as { pass?: boolean } | undefined)?.pass });
    emit("done", { passed, usd: 총, sec: Math.round((Date.now() - 시작) / 1000), base: 기계, ...(마지막 ?? {}), ...extra });
    return { passed, usd: 총 };
  };

  // ② 자리
  const 기계 = 기계예측(db.ledger(), 계획.kind);
  let d = await decide(brain, { task: inp.task, kind: 계획.kind, seats, ledger: db.ledger(), lang: inp.lang }, meter);
  총 += d.usd;
  const 끝판 = Math.min(inp.maxRounds ?? 4, roundsOf(d.effort));
  let parent: string | undefined, 덧말 = "", 앞실패 = "";
  /** 12-03 **약속끼리 안 맞는가** — 판마다 떨어지는 확인이 서로 바뀌기만 하면(앞 판에 넘은 게 이번엔 떨어지고, 앞에 떨어진 게 이번엔 넘고)
      일이 아니라 약속이 모순일 가능성이 크다. 데모 판에서 "추가했다 지운다" 시험과 "새로고침 뒤 남아 있다" 확인이 맞붙어 3판을 태웠다.
      그럴 땐 AI 에게 또 시키지 않고 사람에게 돌린다. */
  let 앞떨어진: Set<string> | null = null;
  for (let 판 = 1; 판 <= 끝판; 판++) {
    if (inp.stopped()) break;
    const row: Row = { id: randomBytes(4).toString("hex"), at: new Date().toISOString(), task: inp.task.slice(0, 2000), kind: 계획.kind,
      seat: d.seat, effort: d.effort, predictedPass: d.predictedPass, via: 판 === 1 ? d.via : "learn", judgeUsd: d.usd, ...(parent ? { parent } : {}),
      ...(판 === 1 ? { basePredicted: 기계.p } : {}) };
    db.saveLedger([...db.ledger(), row]);
    emit("decide", { round: 판, of: 끝판, seat: d.seat, effort: d.effort, predicted: d.predictedPass, why: d.why, risk: d.risk, via: row.via, id: row.id, ...(판 === 1 ? { base: 기계 } : {}) });

    // ③ 일
    emit("stage", { stage: "work", round: 판 });
    const t0 = Date.now();
    const 쓴파일 = new Set<string>(), 줄수 = new Map<string, { a: number; r: number }>();
    let 일값 = 0, 요약 = "";
    const 확인글 = [계획.commands.length ? `Commands that must exit 0:\n${계획.commands.map((c) => `- ${c}`).join("\n")}` : "",
      계획.files.length ? `Files that must exist:\n${계획.files.map((f) => `- ${f}`).join("\n")}` : "",
      계획.pages.length ? `Browser checks (the page is opened, page errors must be 0, scripts must return true):\n${계획.pages.map((p) => `- ${p.path}${p.script ? `\n  script: ${p.script}` : ""}${p.afterReload ? `\n  after reload: ${p.afterReload}` : ""}`).join("\n")}` : "",
      `Reviewer criteria:\n${계획.criteria.map((c) => `- ${c}`).join("\n")}`].filter(Boolean).join("\n\n");
    const 첫글 = [`## Task\n${inp.task}`, ...(inp.earlier ? [`## Earlier work in this folder (follow-up — change only what the new task asks; keep what already works)\n${inp.earlier}`] : []), `## Brief\n${계획.brief}${덧말 ? `\n\n## Change for this attempt\n${덧말}` : ""}`,
      앞실패 ? `## The previous attempt FAILED these checks\n${앞실패}` : "", `## How it will be checked\n${확인글}`, `## Folder now\n${목록(root, ".", 2).slice(0, 120).join("\n") || "(empty)"}`].filter(Boolean).join("\n\n");
    let 끝 = false;
    /** 도구 한 번 — OpenAI·Anthropic 이 같이 쓴다(두 벌로 베끼면 한쪽만 고친다) */
    const 도구 = async (name: string, a: Record<string, string>): Promise<string> => {
      try {
        if (name === "list_files") { emit("tool", { name: "list", path: a.path ?? "." }); return 목록(root, a.path ?? ".", 2).join("\n") || "(empty)"; }
        if (name === "read_file") { const f = 안(root, a.path); emit("tool", { name: "read", path: a.path }); return readFileSync(f, "utf8").slice(0, 40_000); }
        if (name === "write_file") {
          const f = 안(root, a.path); mkdirSync(dirname(f), { recursive: true });
          // 12-03 바뀐 줄 수(+/−) — 앞 내용과 줄 단위로 견준다(순서 무시, 같은 줄은 짝지어 지운다)
          const 앞 = existsSync(f) ? readFileSync(f, "utf8").split("\n") : [], 뒤 = (a.content ?? "").split("\n");
          const 남 = new Map<string, number>(); for (const l of 앞) 남.set(l, (남.get(l) ?? 0) + 1);
          let 더함 = 0; for (const l of 뒤) { const n = 남.get(l) ?? 0; if (n > 0) 남.set(l, n - 1); else 더함++; }
          const 뺌 = [...남.values()].reduce((x, y) => x + y, 0);
          writeFileSync(f, a.content ?? ""); 쓴파일.add(relative(root, f)); 모든파일.add(relative(root, f).split(sep).join("/"));
          { const k = relative(root, f), o = 줄수.get(k) ?? { a: 0, r: 0 }; o.a += 더함; o.r += 뺌; 줄수.set(k, o); }
          emit("tool", { name: "write", path: a.path, bytes: (a.content ?? "").length, added: 더함, removed: 뺌, isNew: !앞.length });
          return "written";
        }
        if (name === "run_command") {
          emit("tool", { name: "run", command: a.command });
          if (!(await inp.ask(a.command))) return "The user did not allow this command.";
          const x = await 명령돌리기(a.command, root); emit("ran", { command: a.command, code: x.code, out: x.out.slice(-1500) }); return `exit ${x.code}\n${x.out}`;
        }
        if (name === "check_page") {
          emit("tool", { name: "page", path: a.path });
          const pr = await 화면보기(root, { path: a.path, script: a.script, afterReload: a.afterReload });
          return JSON.stringify({ loaded: pr.loaded, errors: pr.errors, script: pr.script, afterReload: pr.reload, text: pr.text.slice(0, 1500), unmeasured: pr.unmeasured, audit: pr.audit });
        }
        if (name === "done") { 요약 = a.summary ?? ""; 끝 = true; return "ok"; }
        return `unknown tool ${name}`;
      } catch (e) { return `error: ${(e as Error).message}`; }
    };
    if (회사(d.seat) === "anthropic" && aclient) {
      // Anthropic: 도구 결과를 user 차례의 tool_result 로 돌려준다. 생각 블록이 있으면 응답을 통째로 되돌려 보내야 해서 content 를 그대로 붙인다.
      const 도구들 = WORK_TOOLS.map((t) => ({ name: t.name, description: t.description, input_schema: t.parameters as never }));
      const msgs: Array<{ role: "user" | "assistant"; content: unknown }> = [{ role: "user", content: 첫글 }];
      for (let 걸음 = 0; 걸음 < 40 && !inp.stopped() && !끝; 걸음++) {
        const r = await aclient.messages.stream({ model: d.seat, max_tokens: 32000, system: WORK_SYS.replace("{OS}", OS), tools: 도구들, messages: msgs as never }).finalMessage();
        일값 += meter({ model: d.seat, inputTokens: (r.usage.input_tokens ?? 0) + (r.usage.cache_read_input_tokens ?? 0) + (r.usage.cache_creation_input_tokens ?? 0), outputTokens: r.usage.output_tokens ?? 0 });
        const 말 = r.content.filter((b) => b.type === "text").map((b) => (b as { text: string }).text).join("\n").trim();
        if (말) emit("say", { text: 말.slice(0, 1500) });
        const 부름 = r.content.filter((b) => b.type === "tool_use") as Array<{ id: string; name: string; input: Record<string, string> }>;
        msgs.push({ role: "assistant", content: r.content });
        if (!부름.length) { 요약 = 요약 || 말; break; }
        const 답: unknown[] = [];
        for (const c of 부름) 답.push({ type: "tool_result", tool_use_id: c.id, content: await 도구(c.name, c.input ?? {}) });
        msgs.push({ role: "user", content: 답 });
        emit("cost", { usd: 총 + 일값 });
      }
    } else if (client) {
      let input: unknown = [{ role: "user", content: 첫글 }];
      let prev: string | undefined;
      for (let 걸음 = 0; 걸음 < 40 && !inp.stopped(); 걸음++) {
        const r = await client.responses.create({ model: d.seat, instructions: WORK_SYS.replace("{OS}", OS), input: input as never, tools: WORK_TOOLS,
          ...(prev ? { previous_response_id: prev } : {}), max_output_tokens: 32000 });
        일값 += meter({ model: d.seat, inputTokens: r.usage?.input_tokens ?? 0, outputTokens: r.usage?.output_tokens ?? 0 });
        prev = r.id;
        const 부름 = r.output.filter((o) => o.type === "function_call") as Array<{ name: string; arguments: string; call_id: string }>;
        const 말 = r.output_text?.trim(); if (말) emit("say", { text: 말.slice(0, 1500) });
        if (!부름.length) { 요약 = 요약 || (말 ?? ""); break; }
        const 답: unknown[] = [];
        for (const c of 부름) { let a: Record<string, string> = {}; try { a = JSON.parse(c.arguments || "{}"); } catch { /* 빈 인자 */ } 답.push({ type: "function_call_output", call_id: c.call_id, output: await 도구(c.name, a) }); }
        input = 답;
        emit("cost", { usd: 총 + 일값 });
        if (끝) break;
      }
    } else throw new Error(`no API key for ${d.seat}`);
    if (요약) emit("summary", { text: 요약.slice(0, 2000) });

    // ④ 확인 — 기계 먼저
    emit("stage", { stage: "check", round: 판 });
    const 결과: { what: string; pass: boolean; why: string; kind: string }[] = [];
    for (const cmd of 계획.commands) {
      if (inp.stopped()) break;
      if (!(await inp.ask(cmd))) { 결과.push({ what: `\`${cmd}\``, pass: false, why: 글("deny"), kind: "machine" }); continue; }
      const x = await 명령돌리기(cmd, root);
      결과.push({ kind: "machine", what: `\`${cmd}\``, pass: x.code === 0, why: `exit ${x.code}${x.code === 0 ? "" : ` · ${x.out.trim().split("\n").slice(-3).join(" | ").slice(0, 300)}`}` });
    }
    for (const f of 계획.files) { let ok = false; try { ok = existsSync(안(root, f)); } catch { /* 밖 */ } 결과.push({ what: f, pass: ok, why: ok ? 글("exists") : 글("missing"), kind: "machine" }); }
    const 그림: string[] = [], 점검: Array<{ path: string } & NonNullable<Awaited<ReturnType<typeof 화면보기>>["audit"]>> = [];
    for (let k = 0; k < 계획.pages.length && !inp.stopped(); k++) {
      const pc = 계획.pages[k];
      const pr = await 화면보기(root, pc, join(root, ".rookery", "shots"), `${row.id}-${k}`);
      if (pr.unmeasured) { emit("note", { text: `page ${pc.path}: ${pr.unmeasured}` }); continue; }
      if (pr.audit) 점검.push({ path: pc.path, ...pr.audit });
      if (pr.shot) 그림.push(pr.shot);
      if (pr.shotFile) emit("shot", { page: pc.path, file: `.rookery/shots/${pr.shotFile}`, round: 판 });
      결과.push({ kind: "page", what: `${pc.path} — ${글("opens")}`, pass: pr.loaded && pr.errors.length === 0, why: pr.errors.length ? pr.errors.slice(0, 3).join(" | ") : pr.loaded ? 글("zero") : 글("noload") });
      if (pc.script?.trim()) 결과.push({ kind: "page", what: `${pc.path} — ${글("inter")}`, pass: !!pr.script?.pass, why: pr.script?.why === "returned true" ? 글("tru") : pr.script?.why ?? 글("notrun") });
      if (pc.afterReload?.trim()) 결과.push({ kind: "page", what: `${pc.path} — ${글("reload")}`, pass: !!pr.reload?.pass, why: pr.reload?.why === "returned true" ? 글("tru") : pr.reload?.why ?? 글("notrun") });
    }
    let 부탁: { pass: boolean; why: string; missing: string[] } | undefined;
    if (계획.criteria.length || 쓴파일.size) {
      const 볼것 = [...new Set([...쓴파일, ...계획.files.map((f) => f)])].filter((f) => { try { return existsSync(안(root, f)) && statSync(안(root, f)).isFile(); } catch { return false; } });
      let 글 = "", 남 = 60_000;
      for (const f of 볼것) { if (남 <= 0) break; const t = readFileSync(안(root, f), "utf8").slice(0, Math.min(남, 20_000)); 남 -= t.length; const n = 줄수.get(f); 글 += `\n### ${f}${n ? ` (+${n.a} −${n.r} lines this attempt)` : " (not changed this attempt)"}\n${t}\n`; }
      try {
        const j = await brain.generateStructuredOutput({ systemInstructions: JUDGE_SYS,
          input: `## Task (the user's own words)\n${inp.task}${inp.earlier ? `\n\n## Earlier work this follows up on\n${inp.earlier}` : ""}\n\n## Criteria\n${계획.criteria.map((c, i) => `${i + 1}. ${c}`).join("\n") || "(none — judge only the request)"}\n\n## Machine checks already run (facts — exit codes and file checks; trust these, do not fail a criterion for lack of evidence a machine check already shows)\n${결과.filter((x) => x.kind !== "ai").map((x) => `- ${x.pass ? "PASS" : "FAIL"} ${x.what}: ${x.why}`.slice(0, 300)).join("\n") || "(none)"}\n\n## Agent summary\n${요약 || "(none)"}\n\n## Files\n${글 || "(no files were written)"}`,
          ...(그림.length ? { images: 그림.slice(0, 2) } : {}),
          schema: judgeSchema as never, schemaName: "agent_judge", maxTokens: 16000, tier: "judgment" } as never) as { output: z.infer<typeof judgeSchema>; model: string; inputTokens: number; outputTokens: number };
        총 += meter(j);
        for (let i = 0; i < 계획.criteria.length; i++) { const r = j.output.results[i]; 결과.push({ what: 계획.criteria[i], pass: !!r?.pass, why: r?.why ?? "no answer", kind: "ai" }); }
        부탁 = j.output.request;
      } catch (e) { for (const c of 계획.criteria) 결과.push({ what: c, pass: false, why: `reviewer failed: ${(e as Error).message.slice(0, 80)}`, kind: "ai" }); }
    }
    const met = 결과.filter((x) => x.pass).length, passed = 결과.length > 0 && met === 결과.length;
    총 += 일값;
    const 장 = db.ledger(); const i = 장.findIndex((e) => e.id === row.id);
    const 떨어진것 = 결과.filter((x) => !x.pass).map((x) => `${x.what.slice(0, 80)} (${x.why.slice(0, 80)})`).join("; ").slice(0, 500);
    if (i >= 0) { 장[i] = { ...장[i], passed, score: { met, total: 결과.length }, usd: 일값, ...(떨어진것 ? { failedChecks: 떨어진것 } : {}), sec: Math.round((Date.now() - t0) / 1000),
      machine: 결과.some((x) => x.kind !== "ai") ? (결과.filter((x) => x.kind !== "ai").every((x) => x.pass) ? "pass" : "fail") : undefined,
      ...(부탁 ? { requestMet: 부탁.pass } : {}) }; db.saveLedger(장); }
    emit("checked", { round: 판, passed, met, total: 결과.length, results: 결과, usd: 총, ...(부탁 ? { request: 부탁 } : {}), ...(점검.length ? { audits: 점검 } : {}) });
    마지막 = { results: 결과, met, total: 결과.length, seat: d.seat, predicted: d.predictedPass, round: 판, ...(부탁 ? { request: 부탁 } : {}) };
    if (passed) {
      // ⑥ 이빨 — 통과를 믿어도 되나(값 0, 기계만)
      emit("stage", { stage: "teeth", round: 판 });
      const 이 = await 이빨(root, [...쓴파일].map((f) => f.split(sep).join("/")), 계획, inp.ask, inp.stopped);
      emit("teeth", 이);
      if (이.planted) { const 장3 = db.ledger(); const k = 장3.findIndex((e) => e.id === row.id); if (k >= 0) { 장3[k].teeth = { planted: 이.planted, caught: 이.caught }; db.saveLedger(장3); } }
      return 끝내기(true, { teeth: 이, ...(부탁 ? { request: 부탁 } : {}), ...(점검.length ? { audits: 점검 } : {}), ...(판 === 1 ? { base: 기계 } : {}) });
    }
    const 떨어진 = new Set(결과.filter((x) => !x.pass).map((x) => x.what));
    if (앞떨어진 && 앞떨어진.size && 떨어진.size && [...떨어진].every((w) => !앞떨어진!.has(w))) {
      emit("note", { text: "checks-conflict" });
      return 끝내기(false, { stopped: "conflict" });
    }
    앞떨어진 = 떨어진;
    if (inp.stopped()) break;

    // ⑤ 배우기 — **판이 남지 않아도** 교훈은 남긴다(다음 같은 종류 일의 판단자가 읽는다)
    emit("stage", { stage: "learn", round: 판 });
    const 떨 = db.ledger().find((e) => e.id === row.id)!;
    const L = await learnFor(brain, { seats, ledger: db.ledger(), failed: 떨, lang: inp.lang }, meter);
    if (L) { if (L.lesson) 교훈.push(L.lesson); 총 += L.usd; const 장2 = db.ledger(); const k = 장2.findIndex((e) => e.id === row.id); if (k >= 0) { 장2[k].lesson = L.lesson; db.saveLedger(장2); } }
    emit("learn", { change: L?.change ?? "seat", what: L?.what ?? "", lesson: L?.lesson ?? "", why: L?.why ?? "" });
    앞실패 = 결과.filter((x) => !x.pass).map((x) => `- ${x.what}: ${x.why}`).join("\n");
    if (판 >= 끝판) break;
    parent = row.id;
    if (L?.change === "stop") return 끝내기(false, { stopped: "learn" });
    if (L?.change === "design") { 덧말 = L.what; d = { ...d, predictedPass: L.predictedPass, usd: L.usd, why: L.why }; continue; }
    const 위 = escalate(seats, db.ledger(), 떨);
    if (!위) return 끝내기(false, { stopped: "top" });
    d = { ...위, usd: 0 };
  }
  return 끝내기(false, inp.stopped() ? { stopped: "user" } : {});
}

/* ─────────── 검토만 (12-03 Devin Review) — 고치지 않고 읽어서 문제 목록만. 기계가 먼저(문법·JSON), 애매한 건 AI ─────────── */
const reviewSchema = z.object({
  summary: z.string().describe("2-3 plain sentences: what the code or changes do and the overall verdict."),
  findings: z.array(z.object({
    file: z.string().describe("Path relative to the folder."),
    line: z.number().int().describe("Best line number in the current code, 0 if unknown."),
    severity: z.enum(["high", "medium", "low"]).describe("high = crash, wrong result, data loss or security hole. medium = likely bug in an edge case. low = minor risk."),
    title: z.string().describe("One short plain sentence naming the problem."),
    detail: z.string().describe("The concrete failure: what input or step goes wrong and what happens then."),
    fix: z.string().describe("How to fix it, 1-2 sentences."),
  })).describe("Real problems only, most serious first. No style, naming or formatting points. Empty when there is nothing real. Max 12."),
});
const REVIEW_SYS = `You are a careful code reviewer. You only read; you never change files.
Report real defects: crashes, wrong results, broken edge cases, security holes, data loss, and places where the code does not do what the user asked.
Do not report style, naming, formatting or "could be cleaner" points. Never invent problems to fill the list — an empty list is a good answer when the code is fine.
The machine checks are facts; trust them. Write every text field in {LANG}.`;
const 코드끝 = /\.(js|mjs|cjs|jsx|ts|tsx|py|html?|css|json|sh|ps1|go|rs|java|kt|cs|rb|php|vue|svelte|sql|ya?ml|toml)$/i;
export type Finding = { file: string; line: number; severity: "high" | "medium" | "low"; title: string; detail: string; fix: string; machine?: boolean };
export async function reviewTask(inp: RunInput): Promise<{ passed: boolean; usd: number }> {
  const { emit } = inp, 시작 = Date.now(), db = store(inp.home), ko = inp.lang === "Korean";
  const brain = inp.key ? makeOpenAIBrain(inp.brain || "gpt-5.6-luna", inp.key) : inp.anthropicKey ? makeAnthropicBrain("claude-haiku-4-5", inp.anthropicKey) : null;
  if (!brain) throw new Error("no API key");
  const meter = (u: { model: string; inputTokens: number; outputTokens: number }) => isPriced(u.model) ? costOf({ backend: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens }) : 0;
  const root = resolve(inp.folder);
  if (!existsSync(root) || !statSync(root).isDirectory()) throw new Error(`folder not found: ${root}`);
  let 총 = 0;
  // ① 무엇을 볼지 — git 이면 안 올린 변경, 없으면 마지막 커밋, git 이 아니면 폴더의 코드 파일
  emit("stage", { stage: "gather" });
  const 깃 = (args: string[]) => new Promise<{ code: number; out: string }>((res) => {
    const ch = spawn("git", ["-c", "core.quotepath=false", ...args], { cwd: root, windowsHide: true }); let out = "";
    const t = setTimeout(() => ch.kill(), 30_000);
    ch.stdout.on("data", (x: Buffer) => { if (out.length < 400_000) out += x.toString(); });
    ch.on("close", (c) => { clearTimeout(t); res({ code: c ?? -1, out }); }); ch.on("error", () => { clearTimeout(t); res({ code: -1, out: "" }); });
  });
  const 읽기파일 = (rel: string, 줄 = 400) => { try { const f = 안(root, rel), st = statSync(f); if (!st.isFile() || st.size > 200_000) return ""; return readFileSync(f, "utf8").split(/\r?\n/).slice(0, 줄).map((l, i) => `${i + 1}: ${l}`).join("\n"); } catch { return ""; } };
  const 글자 = 60_000;
  let scope: "changes" | "commit" | "folder" = "folder", 본문 = "", 파일: string[] = [];
  if ((await 깃(["rev-parse", "--is-inside-work-tree"])).code === 0) {
    const 상태 = (await 깃(["status", "--porcelain", "--untracked-files=all"])).out.split(/\r?\n/).filter((l) => l.trim());
    const 이름 = (l: string) => l.slice(3).trim().split(" -> ").pop()!.replace(/^"|"$/g, "");
    const 새것 = 상태.filter((l) => l.startsWith("??")).map(이름), 바뀐 = 상태.filter((l) => !l.startsWith("??")).map(이름);
    if (상태.length) {
      scope = "changes"; 파일 = [...바뀐, ...새것];
      const d = await 깃(["diff", "HEAD"]); 본문 = d.code === 0 ? d.out : "";
      if (d.code !== 0) for (const f of 바뀐.slice(0, 15)) { const x = 읽기파일(f); if (x) 본문 += `\n\n### ${f}\n${x}`; }
      for (const f of 새것.filter((x) => 코드끝.test(x)).slice(0, 15)) { const x = 읽기파일(f); if (x) 본문 += `\n\n### New file: ${f}\n${x}`; }
    } else if ((await 깃(["rev-parse", "HEAD"])).code === 0) {
      scope = "commit"; 파일 = (await 깃(["show", "--name-only", "--format=", "HEAD"])).out.split(/\r?\n/).map((x) => x.trim()).filter(Boolean);
      본문 = (await 깃(["show", "--format=%s%n%n%b", "--patch", "HEAD"])).out;
    }
  }
  if (scope === "folder") {
    파일 = 목록(root, ".", 4).filter((x) => !x.endsWith("/")).map((x) => x.replace(/ \(\d+B\)$/, "")).filter((x) => 코드끝.test(x) && !/(^|\/)(package-lock\.json|yarn\.lock|pnpm-lock\.yaml)$/.test(x));
    for (const f of 파일) { if (본문.length > 글자) break; const x = 읽기파일(f); if (x) 본문 += `\n\n### ${f}\n${x}`; }
  }
  if (본문.length > 글자) 본문 = 본문.slice(0, 글자) + "\n[... cut — too long]";
  if (!본문.trim()) {
    emit("review", { summary: ko ? "볼 코드가 없어요 — 폴더가 비었거나 바뀐 게 없어요." : "Nothing to review — the folder is empty or nothing changed.", findings: [], scope, files: [] });
    emit("done", { passed: true, met: 0, total: 0, usd: 0, sec: Math.round((Date.now() - 시작) / 1000), review: true, high: 0 });
    return { passed: true, usd: 0 };
  }
  // ② 기계 먼저 — 문법·JSON 은 AI 에게 묻지 않는다
  emit("stage", { stage: "machine" });
  const 기계: { file: string; ok: boolean; what: string; out?: string }[] = [];
  for (const f of 파일.slice(0, 30)) {
    let full: string; try { full = 안(root, f); } catch { continue; }
    if (!existsSync(full) || !statSync(full).isFile()) continue;
    if (/\.(js|mjs|cjs)$/i.test(f)) { const r = await 명령돌리기(`node --check "${full}"`, root, 20_000); 기계.push({ file: f, ok: r.code === 0, what: "node --check", ...(r.code ? { out: r.out.slice(0, 600) } : {}) }); }
    else if (/\.json$/i.test(f) && !/(^|\/)(tsconfig|jsconfig)[^/]*\.json$|(^|\/)\.vscode\//i.test(f)) {
      try { JSON.parse(readFileSync(full, "utf8").replace(/^\uFEFF/, "")); 기계.push({ file: f, ok: true, what: "JSON" }); }
      catch (e) { 기계.push({ file: f, ok: false, what: "JSON", out: String((e as Error).message).slice(0, 300) }); }
    }
  }
  emit("machine", { checks: 기계 });
  // ③ 누가 읽나 — 판단 엔진(decide)이 고른다(로키 판단을 믿는다)
  emit("stage", { stage: "decide" });
  const seats = db.seats().filter((x) => (회사(x.id) === "anthropic" ? !!inp.anthropicKey : !!inp.key));
  const d = await decide(brain, { task: `Code review only — read and list real bugs, no edits. ${inp.task}`, kind: "review", seats, ledger: db.ledger(), lang: inp.lang }, meter);
  총 += d.usd;
  emit("decide", { round: 1, of: 1, seat: d.seat, effort: d.effort, why: d.why, risk: d.risk, via: d.via, review: true });
  // ④ 읽기
  emit("stage", { stage: "work", round: 1 });
  const 입력 = [`## What the user asked\n${inp.task}`,
    `## What is being reviewed\n${scope === "changes" ? "Uncommitted changes (git diff against HEAD; new files are shown whole with line numbers)" : scope === "commit" ? "The last commit (there are no uncommitted changes)" : "The code files in the folder (not a git repository; line numbers on the left)"}`,
    `## Machine checks (facts)\n${기계.map((x) => `- ${x.file}: ${x.what} ${x.ok ? "OK" : `FAILED\n${x.out ?? ""}`}`).join("\n") || "(none applicable)"}`,
    `## Code\n${본문}`].join("\n\n");
  const 묻기 = async (뇌: NonNullable<ReturnType<typeof makeOpenAIBrain>>) => (await 뇌.generateStructuredOutput({ systemInstructions: REVIEW_SYS.replace("{LANG}", ko ? "Korean" : "English"), input: 입력, schema: reviewSchema as never, schemaName: "code_review", maxTokens: 16000, tier: "judgment" } as never)) as unknown as { output: z.infer<typeof reviewSchema>; model: string; inputTokens: number; outputTokens: number };
  let 답: Awaited<ReturnType<typeof 묻기>>, 읽은 = d.seat;
  try { 답 = await 묻기((회사(d.seat) === "anthropic" ? makeAnthropicBrain(d.seat, inp.anthropicKey!) : makeOpenAIBrain(d.seat, inp.key!)) as NonNullable<ReturnType<typeof makeOpenAIBrain>>); }
  catch (e) { emit("note", { text: `review-fallback: ${String((e as Error).message ?? e).slice(0, 160)}` }); 답 = await 묻기(brain as NonNullable<ReturnType<typeof makeOpenAIBrain>>); 읽은 = 답.model; }
  총 += meter(답);
  // 같은 파일을 기계와 AI 가 둘 다 짚었으면 하나로 — AI 쪽(고치는 법이 있다)에 "기계도 확인" 표시
  const AI찾음: Finding[] = 답.output.findings.slice(0, 12).map((f) => ({ ...f }));
  const 기계만: Finding[] = [];
  for (const x of 기계.filter((y) => !y.ok)) {
    const 짝 = AI찾음.find((f) => f.file === x.file && f.severity === "high");
    if (짝) 짝.machine = true;
    else 기계만.push({ file: x.file, line: 0, severity: "high", title: ko ? `${x.what} 검사에서 오류가 났어요` : `${x.what} check failed`, detail: x.out ?? "", fix: "", machine: true });
  }
  const 찾음: Finding[] = [...기계만, ...AI찾음];
  const 심각 = 찾음.filter((f) => f.severity === "high").length;
  emit("review", { summary: 답.output.summary, findings: 찾음, scope, files: 파일.slice(0, 40), seat: 읽은 });
  emit("done", { passed: 심각 === 0, met: 찾음.length - 심각, total: 찾음.length, usd: 총, sec: Math.round((Date.now() - 시작) / 1000), seat: 읽은, review: true, high: 심각 });
  return { passed: 심각 === 0, usd: 총 };
}
