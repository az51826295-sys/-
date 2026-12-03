// v10 — Devin 세션 화면(작업 기록 왼쪽 · 고른 단계 오른쪽 · 타임라인)을 눌러 보며 찍는다(값 0)
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
const home = process.env.RKHOME ?? join(tmpdir(), "rk-home-QI084P");
const OUT = "engine/work/agent/v10" + (process.env.TAG ?? ""); mkdirSync(OUT, { recursive: true });
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1536, height: 900 } });
const 쉬 = (ms: number) => new Promise((z) => setTimeout(z, ms));
let n = 0; const 없음: string[] = [];
try {
  const p = await b.newPage(); const 오류: string[] = []; p.on("pageerror", (e) => 오류.push(String(e)));
  await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => 'ko-KR' });`);
  const 찍 = async (이름: string) => { await p.screenshot({ path: `${OUT}/${String(++n).padStart(2, "0")}-${이름}.png` }); };
  const 눌 = async (sel: string, 이름?: string, ms = 350) => { const e = await p.$(sel); if (!e) { 없음.push(sel); return false; } await e.click(); await 쉬(ms); if (이름) await 찍(이름); return true; };
  await p.goto(주소, { waitUntil: "networkidle0" });
  await 눌(".item[data-run]", "지난일", 2000);
  const 줄수 = await p.$$eval("[data-step]", (x) => x.length).catch(() => 0); console.log("단계 줄:", 줄수);
  await 눌('[data-step="1"]', "단계-맡김");
  await 눌('[data-kd="write"]', "단계-씀");
  await 눌('[data-kd="run"]', "단계-실행");
  await 눌('[data-kd="shot"]', "단계-화면");
  await 눌('[data-kd="check"]', "단계-확인");
  await 눌("#stPrev", "이전");
  await 눌("#stNext", "다음");
  await 눌('[data-tab="shell"]', "탭-셸");
  await 눌('[data-tab="files"]', "탭-코드");
  await 눌('.file[data-file]', "탭-코드-파일", 800);
  await 눌('[data-tab="preview"]', "탭-브라우저", 800);
  await 눌('[data-tab="receipt"]', "탭-결과");
  await 눌('[data-tab="prog"]', "탭-진행");
  await 눌("[data-fold]", "접기");
  await 눌("#wsClose", "패널닫음");
  const fu = await p.$("#fu"); if (fu) { await fu.click(); await p.keyboard.type("다음엔 버튼 색을 바꿔 줘"); await 찍("이어서-입력"); }
  // 일하는 중인 척(화면만): 아래 입력이 열려 있고, 보내면 줄 서는지
  await p.evaluate(`R.ended=false;R.done=null;stepSel=null;wsOpen=true;tab="prog";paint()`); await 쉬(300); await 찍("일하는중");
  const fu2 = await p.$("#fu"); if (fu2) { await fu2.click(); await p.keyboard.type("끝나면 버튼 색도 바꿔 줘"); await 눌("#fuGo", "줄섬"); console.log("줄 선 말:", await p.evaluate(`JSON.stringify(fuQ)`)); await 눌("#fuQx", "줄취소"); console.log("취소 뒤:", await p.evaluate(`[JSON.stringify(fuQ), document.querySelector("#fu").value]`)); }
  const 잰 = await p.evaluate(`(()=>{const q=s=>document.querySelector(s);const r=s=>{const e=q(s);if(!e)return null;const b=e.getBoundingClientRect();return [Math.round(b.left),Math.round(b.top),Math.round(b.width),Math.round(b.height)]};return {chat:r('.chat'),ws:r('#ws'),flow:r('#flow'),fu:r('.cmd.fu'),stat:r('.fuSt')}})()`);
  console.log("자리:", JSON.stringify(잰));
  console.log("화면 오류:", 오류.length ? 오류 : "없음", "· 못 찾은 단추:", 없음.length ? 없음 : "없음", "· 사진", n);
} finally { await b.close(); app.kill(); }
