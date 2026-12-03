/**
 * **손님처럼 써 보기** (12-03) — 앱을 처음부터 끝까지 눌러 보며 단계마다 사진을 찍는다. UI 를 내 눈으로 점검할 때.
 *   npx tsx engine/tools/agent_walk.mts [replay]   → engine/work/agent/walk/NN-이름.png
 * replay 면 AI 를 안 부르고(값 0) 가장 최근 rk-home-* 기록으로 끝난 화면들만 돈다. 아니면 실제 일 한 판(약 70원).
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && /^[A-Z_]+$/.test(l.slice(0, i))) process.env[l.slice(0, i)] ??= l.slice(i + 1).replace(/^"|"$/g, ""); }
const 다시 = process.argv.includes("replay");
const OUT = "engine/work/agent/walk"; rmSync(OUT, { recursive: true, force: true }); mkdirSync(OUT, { recursive: true });
const home = 다시 ? readdirSync(tmpdir()).filter((x) => x.startsWith("rk-home-")).map((x) => join(tmpdir(), x)).sort((a, b) => statSync(b).mtimeMs - statSync(a).mtimeMs)[0] : mkdtempSync(join(tmpdir(), "rk-home-"));
const 폴더 = mkdtempSync(join(tmpdir(), "rk-work-"));
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1440, height: 900, deviceScaleFactor: 1 } });
const 쉼 = (ms: number) => new Promise((r) => setTimeout(r, ms));
let n = 0;
const p = await b.newPage();
const 찍 = async (이름: string) => { n++; await p.screenshot({ path: `${OUT}/${String(n).padStart(2, "0")}-${이름}.png` }); console.log(`${n} ${이름}`); };
const 오류: string[] = [];
p.on("pageerror", (e) => 오류.push(String(e).slice(0, 200)));
try {
  await p.evaluateOnNewDocument(`Object.defineProperty(navigator, 'language', { get: () => '${process.argv.includes("en") ? "en-US" : "ko-KR"}' });`);
  await p.goto(주소, { waitUntil: "networkidle0" });
  await 찍("처음");
  if (!다시) {
    await p.type("#key", process.env.OPENAI_API_KEY!); await 찍("열쇠-입력"); await p.click("#saveKey"); await 쉼(2500);
    await 찍("열쇠-저장후");
    await p.evaluate(`folderNow = ${JSON.stringify(폴더)}; paint();`);
    await p.type("#task", "이 폴더에 메모장 웹페이지(index.html + app.js) 만들어 줘. 메모 추가·삭제, localStorage 저장.");
    await 찍("일-입력");
    await p.click("#go");
    for (let i = 0; i < 60 && !(await p.$("#startPlan")); i++) { await 쉼(1000); if (i === 3) await 찍("계획-중"); }
    await 찍("약속");
    await p.click("#startPlan");
    const 본 = new Set<string>();
    for (let i = 0; i < 420; i++) {
      await 쉼(1000);
      for (const 단추 of await p.$$('[data-ap$=":1"]')) {
        if (await 단추.evaluate((x) => (x as HTMLButtonElement).disabled)) continue;
        await 찍("허락-묻기");
        const 카드 = await 단추.evaluateHandle((x) => x.closest(".ask"));
        const 명령 = await (카드 as any).$eval("pre", (e: Element) => e.textContent ?? "");
        if (/^node\s/.test(명령)) await 단추.click(); else await (await (카드 as any).$('[data-ap$=":0"]')).click();
      }
      const 단계 = await p.evaluate("document.querySelector('.pill')?.textContent ?? ''") as string;
      const 열쇠 = 단계.replace(/[0-9]+/g, "").slice(0, 12);
      if (단계 && !본.has(열쇠) && 본.size < 8) { 본.add(열쇠); await 찍(`도는중-${본.size}`); }
      if (await p.$("#doneR")) break;
    }
    await 쉼(1200);
    await 찍("끝");
  } else {
    await (await p.$$(".item[data-run]"))[0].click(); await 쉼(2500); await 찍("지난-일");
  }
  // 오른쪽 창 탭들
  for (const k of ["preview", "files", "receipt"]) { const 탭 = await p.$(`[data-tab="${k}"]`); if (탭) { await 탭.click(); await 쉼(1800); await 찍(`탭-${k}`); } }
  const 파일 = await p.$("[data-file]"); if (파일) { await p.click('[data-tab="files"]'); await 쉼(500); await (await p.$("[data-file]"))!.click(); await 쉼(1200); await 찍("파일-열기"); }
  await p.click('[data-tab="receipt"]'); await 쉼(800);
  const 접 = await p.$('[data-o="rl"] > summary'); if (접) { await 접.click(); await 쉼(500); await 찍("확인목록-펼침"); }
  const 닫 = await p.$("#wsClose"); if (닫) { await 닫.click(); await 쉼(800); await 찍("결과창-닫음"); }
  const 열 = await p.$("#hPanel"); if (열) { await 열.click(); await 쉼(800); await 찍("결과창-다시"); }
  const 줄들 = await p.$$("#flow details.ln > summary"); for (const s of 줄들.slice(0, 3)) await s.click(); await 쉼(500); await 찍("단계줄-펼침");
  await p.type("#fu", "버튼 색을 초록으로"); await 찍("이어서-입력");
  await p.click("#railSet"); await 쉼(500); await 찍("설정");
  await p.click("#railNew"); await 쉼(800); await 찍("새-일");
  await p.setViewport({ width: 1100, height: 760 }); await (await p.$$(".item[data-run]"))[0].click(); await 쉼(2500); await 찍("좁은-창");
  console.log("화면 오류:", 오류.length ? 오류 : "없음");
} finally { await b.close(); app.kill(); }
