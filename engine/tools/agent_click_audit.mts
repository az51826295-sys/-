/**
 * **눌러도 아무 일 없는 단추 찾기** (12-03). 로키 앱의 화면마다 눌리는 것을 전부 하나씩 누른다 — 값 0.
 *   npx tsx engine/tools/agent_click_audit.mts            → engine/work/agent/click-audit.json
 * 단추 하나마다 페이지를 새로 연다(흔적 위에서 재지 않는다). 돈·바깥에 닿는 요청(/api/run·buy·key·license·stop·approve·plan·pick-folder·open)은
 * 페이지 안에서 가로채 "그 요청을 보냈을 것" 으로만 센다. 새 창(window.open)도 센다.
 * 판정: 화면(DOM)이 바뀌었거나 · 요청을 보냈거나 · 새 창을 열었으면 "움직임". 셋 다 없으면 "죽은 단추".
 * 집 폴더는 복사본을 쓴다(설정이 원본에 남지 않게).
 */
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer, { type Page } from "puppeteer-core";
const 원본 = process.env.RKHOME ?? join(tmpdir(), "rk-home-QI084P");
const home = mkdtempSync(join(tmpdir(), "rk-audit-")); cpSync(원본, home, { recursive: true });
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const 쉬 = (ms: number) => new Promise((z) => setTimeout(z, ms));
const 막을 = ["/api/run", "/api/buy", "/api/key", "/api/license", "/api/stop", "/api/approve", "/api/plan", "/api/pick-folder", "/api/open"];
const 덫 = `(()=>{window.__log=[];const f=window.fetch;window.fetch=async(u,o)=>{const p=String(u).replace(location.origin,"").split("?")[0],m=(o&&o.method)||"GET";
  if(m!=="GET"||p==="/api/file"){window.__log.push(m+" "+p);if(${JSON.stringify(막을)}.includes(p))return new Response("{}",{headers:{"content-type":"application/json"}})}return f(u,o)};
  window.open=(u)=>{window.__log.push("OPEN "+u);return null};})()`;
const 고를 = `button,a,select,input[type=radio],input[type=checkbox],input[type=range],[data-run],[data-step],[data-nt],[data-qs],.chip,[data-file],[data-seg],[data-fold],[data-pop],[data-pi],[data-inb],[data-set],[data-gs]`;
// 화면 = 이름 + 그 화면으로 가는 손
const 화면: [string, (p: Page) => Promise<void>][] = [
  ["처음", async () => {}],
  ["처음·종류메뉴", async (p) => { await p.click("#kindB"); }],
  ["처음·자율메뉴", async (p) => { await p.click("#modeB"); }],
  ["지난일·진행", async (p) => { await p.click(".item[data-run]"); await 쉬(1200); await p.evaluate(`tab="prog";wsOpen=true;paint()`); }],
  ["지난일·셸", async (p) => { await p.click(".item[data-run]"); await 쉬(1200); await p.evaluate(`tab="shell";wsOpen=true;paint()`); }],
  ["지난일·코드", async (p) => { await p.click(".item[data-run]"); await 쉬(1200); await p.evaluate(`tab="files";wsOpen=true;paint()`); }],
  ["지난일·브라우저", async (p) => { await p.click(".item[data-run]"); await 쉬(1200); await p.evaluate(`tab="preview";wsOpen=true;paint()`); }],
  ["지난일·결과", async (p) => { await p.click(".item[data-run]"); await 쉬(1200); await p.evaluate(`tab="receipt";wsOpen=true;paint()`); }],
  ["알림함", async (p) => { await p.click("#inbB"); }],
  ["보기메뉴", async (p) => { await p.click("#moreB"); }],
  ["도움메뉴", async (p) => { await p.click("#railHelp"); }],
  ["계정메뉴", async (p) => { const e = await p.$('[data-pop="acct"]') ?? await p.$(".acct"); if (e) await e.click(); }],
  ["찾기창", async (p) => { await p.keyboard.down("Control"); await p.keyboard.press("k"); await p.keyboard.up("Control"); }],
  ...["pref", "keys", "kbd", "plan", "stats", "about"].map((k) => [`설정·${k}`, async (p: Page) => { await p.evaluate(`openSet(${JSON.stringify(k)})`); }] as [string, (p: Page) => Promise<void>]),
];
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1536, height: 900 } });
const 보고: { 화면: string; 단추: string; 결과: string }[] = [];
try {
  const p = await b.newPage(); const 오류: string[] = []; p.on("pageerror", (e) => 오류.push(String(e))); p.on("dialog", (d) => d.dismiss());
  await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });` + 덫);
  const 새로 = async (go: (p: Page) => Promise<void>) => { cpSync(join(원본, "config.json"), join(home, "config.json")); await p.goto(주소, { waitUntil: "networkidle0" }); await 쉬(250); await go(p); await 쉬(350); };
  const 목록 = () => p.evaluate(`[...document.querySelectorAll(${JSON.stringify(고를)})].filter(e=>e.getClientRects().length&&!e.disabled&&!e.closest("[disabled]")).map(e=>{const r=e.getBoundingClientRect();return {tag:e.tagName.toLowerCase(),t:(e.getAttribute("title")||e.textContent||e.value||"").trim().replace(/\\s+/g," ").slice(0,40),id:e.id,cls:e.className&&String(e.className).slice(0,30),d:[...e.attributes].filter(a=>a.name.startsWith("data-")).map(a=>a.name+"="+a.value).join(" ").slice(0,50),x:Math.round(r.x),y:Math.round(r.y)}})`) as Promise<any[]>;
  for (const [이름, go] of 화면) {
    await 새로(go); const 처음 = await 목록(); console.log(`── ${이름}: ${처음.length}개`);
    for (let i = 0; i < 처음.length; i++) {
      await 새로(go); const 지금 = await 목록(); const e0 = 처음[i], e = 지금[i];
      const 이름표 = `${e0.tag}${e0.id ? "#" + e0.id : ""} ${e0.d} “${e0.t}”`.trim();
      if (!e || e.t !== e0.t || e.id !== e0.id) { 보고.push({ 화면: 이름, 단추: 이름표, 결과: "못 잼(다시 열면 자리가 달라짐)" }); continue; }
      const 오류전 = 오류.length;
      await p.evaluate(`window.__snap=document.body.innerHTML+[...document.querySelectorAll("input,textarea,select")].map(e=>e.type==="radio"||e.type==="checkbox"?e.checked:e.value).join("|");window.__log=[];window.__sx=[...document.querySelectorAll("*")].reduce((s,x)=>s+x.scrollTop,0);window.__ae=document.activeElement`);
      const 고른 = await p.evaluate(`(()=>{const els=[...document.querySelectorAll(${JSON.stringify(고를)})].filter(e=>e.getClientRects().length&&!e.disabled&&!e.closest("[disabled]"));const e=els[${i}];return !!(e.classList.contains("on")||e.checked||e.getAttribute("aria-selected")==="true")})()`);
      const 결과 = await p.evaluate(`(async()=>{const els=[...document.querySelectorAll(${JSON.stringify(고를)})].filter(e=>e.getClientRects().length&&!e.disabled&&!e.closest("[disabled]"));const e=els[${i}];
        if(e.tagName==="SELECT"){const o=[...e.options].find(o=>!o.selected);if(!o)return "골라 볼 다른 칸 없음";e.value=o.value;e.dispatchEvent(new Event("change",{bubbles:true}));return "바꿈"}
        if(e.type==="range"){e.value=String(Math.max(0,+e.value-1));e.dispatchEvent(new Event("input",{bubbles:true}));return "끎"}
        if(e.tagName==="A"&&e.href&&!e.onclick&&/^https?:/.test(e.getAttribute("href")||"")){window.__log.push("LINK "+e.href);return "링크"}
        e.click();return "누름"})()`);
      await 쉬(450);
      const [바뀜, 로그, 스크롤] = await p.evaluate(`[document.body.innerHTML+[...document.querySelectorAll("input,textarea,select")].map(e=>e.type==="radio"||e.type==="checkbox"?e.checked:e.value).join("|")!==window.__snap, window.__log, [...document.querySelectorAll("*")].reduce((s,x)=>s+x.scrollTop,0)!==window.__sx||document.activeElement!==window.__ae]`) as [boolean, string[], boolean];
      const 새오류 = 오류.slice(오류전);
      const 판 = 새오류.length ? `오류: ${새오류[0].slice(0, 80)}` : 바뀜 || 로그.length || 스크롤 ? `움직임${로그.length ? " · " + 로그.join(", ") : ""}${!바뀜 && !로그.length ? " · 스크롤·포커스만" : ""}` : 결과 === "골라 볼 다른 칸 없음" ? 결과 : 고른 ? "이미 고른 것(그대로가 맞음)" : "죽은 단추";
      보고.push({ 화면: 이름, 단추: 이름표, 결과: 판 });
      if (판.startsWith("죽은") || 판.startsWith("오류")) console.log(`   ✗ ${이름표} → ${판}`);
    }
  }
  writeFileSync("engine/work/agent/click-audit.json", JSON.stringify(보고, null, 1));
  const 죽음 = 보고.filter((x) => x.결과.startsWith("죽은")), 틀 = 보고.filter((x) => x.결과.startsWith("오류")), 못 = 보고.filter((x) => x.결과.startsWith("못"));
  console.log(`\n누른 것 ${보고.length} · 움직임 ${보고.length - 죽음.length - 틀.length - 못.length} · 죽은 단추 ${죽음.length} · 오류 ${틀.length} · 못 잼 ${못.length}`);
} finally { await b.close(); app.kill(); }
