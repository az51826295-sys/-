// **검토 판 자** (12-03) — 심은 버그 둘(기계가 잡을 JSON 깨짐 · AI 가 잡을 off-by-one)을 잡는지 실제 한 판(약 10원). CLEAN=1 이면 버그 없는 대조군(심각 0 이어야).
import { spawn, execSync } from "node:child_process";
import { mkdtempSync, writeFileSync, readFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && /^[A-Z_]+$/.test(l.slice(0, i))) process.env[l.slice(0, i)] ??= l.slice(i + 1).replace(/^"|"$/g, ""); }
const OUT = "engine/work/agent/review" + (process.env.CLEAN ? "-clean" : ""); mkdirSync(OUT, { recursive: true });
const home = mkdtempSync(join(tmpdir(), "rk-home-")), 폴더 = mkdtempSync(join(tmpdir(), "rk-rev-"));
const 깃 = (c: string) => execSync(`git ${c}`, { cwd: 폴더, stdio: "pipe" });
깃("init -q"); 깃("config user.email t@t"); 깃("config user.name t");
writeFileSync(join(폴더, "cart.js"), `// 장바구니 합계\nfunction total(items) {\n  let sum = 0;\n  for (let i = 0; i < items.length; i++) sum += items[i].price * items[i].qty;\n  return sum;\n}\nmodule.exports = { total };\n`);
writeFileSync(join(폴더, "config.json"), `{ "currency": "KRW", "tax": 0.1 }\n`);
깃("add -A"); 깃("commit -qm init");
// 안 올린 변경: off-by-one(마지막 물건을 빼먹음) + 깨진 JSON
writeFileSync(join(폴더, "cart.js"), `// 장바구니 합계 (할인 추가)\nfunction total(items, discount = 0) {\n  let sum = 0;\n  for (let i = 0; i < items.length${process.env.CLEAN ? "" : " - 1"}; i++) sum += items[i].price * items[i].qty;\n  return sum - sum * discount;\n}\nmodule.exports = { total };\n`);
writeFileSync(join(폴더, "config.json"), `{ "currency": "KRW", "tax": 0.1${process.env.CLEAN ? "" : ","} }\n`);
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const 밑 = new URL(주소), T = 밑.searchParams.get("t")!;
const api = async (p: string, b?: unknown) => (await fetch(밑.origin + p, { method: b ? "POST" : "GET", headers: { "x-rookery-token": T, "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined })).json() as Promise<any>;
const t0 = Date.now();
try {
  const st0 = await api("/api/state");
  if (!st0.hasKey) { const k = await api("/api/key", { key: process.env.OPENAI_API_KEY }); if (k.error) throw new Error("key " + k.error); }
  const r = await api("/api/run", { task: "", folder: 폴더, lang: "ko", kind: "review" });
  if (r.error) throw new Error(r.error);
  for (let i = 0; i < 240; i++) { await new Promise((z) => setTimeout(z, 1000)); const s = await api("/api/state"); if (s.runs.find((x: any) => x.id === r.run)?.done) break; }
  const v = JSON.parse(readFileSync(join(home, "runs", `${r.run}.json`), "utf8"));
  const rv = v.events.find((e: any) => e.type === "review")?.data, dn = v.events.find((e: any) => e.type === "done")?.data, er = v.events.find((e: any) => e.type === "error")?.data;
  if (er) console.log("오류:", er.message);
  console.log("범위:", rv?.scope, "· 파일:", rv?.files, "· 읽은 AI:", rv?.seat, "· 값 $", dn?.usd, "· 초", dn?.sec);
  for (const f of rv?.findings ?? []) console.log(` [${f.severity}]${f.machine ? "(기계)" : ""} ${f.file}:${f.line} ${f.title}`);
  const 잡음 = { json: (rv?.findings ?? []).some((f: any) => /config\.json/.test(f.file)), offbyone: (rv?.findings ?? []).some((f: any) => /cart\.js/.test(f.file) && /(마지막|length\s*-\s*1|빠|누락|last|off)/i.test(f.title + f.detail)) };
  console.log("심은 버그 잡음:", 잡음);
  const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1536, height: 900 } });
  const p = await b.newPage(); await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });`);
  await p.goto(주소, { waitUntil: "networkidle0" }); await p.click(`.item[data-run="${r.run}"]`); await new Promise((z) => setTimeout(z, 2000));
  await p.screenshot({ path: `${OUT}/1-검토결과.png` });
  const 단추 = await p.$("#rvFixAll"); if (단추) { await 단추.click(); await new Promise((z) => setTimeout(z, 400)); await p.screenshot({ path: `${OUT}/2-고쳐맡기기.png` }); console.log("이어서 칸:", (await p.$eval("#fu", (x) => (x as HTMLTextAreaElement).value)).slice(0, 200)); }
  await b.close();
  console.log("걸린 시간", Math.round((Date.now() - t0) / 1000), "초");
} finally { app.kill(); }
