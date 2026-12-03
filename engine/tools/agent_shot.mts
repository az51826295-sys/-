/**
 * **로키 에이전트 앱 화면 사진** (12-02, UI v1). 앱을 --no-open 으로 띄우고 헤드리스로 화면에서 일을 하나 맡겨 끝까지 찍는다.
 *   npx tsx engine/tools/agent_shot.mts [en]  → engine/work/agent/{1-처음,2-약속,3-끝}.png   (값: 판단자+일 AI 한 판, 보통 $0.01 아래)
 * 허락 단추는 `node ` 명령만 누른다. 약속 단계에서 기준 하나를 **사람처럼 더해** 고치기가 실제로 잠기는지도 본다.
 */
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import puppeteer from "puppeteer-core";
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && /^[A-Z_]+$/.test(l.slice(0, i))) process.env[l.slice(0, i)] ??= l.slice(i + 1).replace(/^"|"$/g, ""); }
const 영어 = process.argv.includes("en");
const OUT = "engine/work/agent"; mkdirSync(OUT, { recursive: true });
const home = mkdtempSync(join(tmpdir(), "rk-home-")), 폴더 = mkdtempSync(join(tmpdir(), "rk-work-"));
const app = spawn(process.execPath, ["packages/agent/dist/agent.mjs", "--no-open"], { env: { ...process.env, ROOKERY_AGENT_HOME: home, OPENAI_API_KEY: "" } });
const 주소 = await new Promise<string>((res) => app.stdout.on("data", (b) => { const m = /http:\/\/127\.0\.0\.1:\d+\/\?t=\w+/.exec(String(b)); if (m) res(m[0]); }));
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, defaultViewport: { width: 1320, height: 860, deviceScaleFactor: 1 } });
const 쉼 = (ms: number) => new Promise((r) => setTimeout(r, ms));
try {
  const p = await b.newPage();
  p.on("pageerror", (e) => console.log("화면 오류:", String(e).slice(0, 200)));
  await p.evaluateOnNewDocument(`globalThis.__name = (f) => f; Object.defineProperty(navigator, 'language', { get: () => '${영어 ? "en-US" : "ko-KR"}' });`);
  await p.goto(주소, { waitUntil: "networkidle0" });
  await p.screenshot({ path: `${OUT}/1-처음.png` });
  await p.type("#key", process.env.OPENAI_API_KEY!); await p.click("#saveKey"); await 쉼(2500);
  await p.evaluate(`folderNow = ${JSON.stringify(폴더)}; paint();`);
  await p.screenshot({ path: `${OUT}/1b-첫화면.png` });
  await p.type("#task", 영어 ? "Make a to-do list web page here (index.html + app.js). Add and delete items, keep them in localStorage. Also write test.js that checks the core functions with node:assert."
    : "이 폴더에 할 일 목록 웹페이지(index.html + app.js)를 만들어 줘. 항목 추가·삭제가 되고 localStorage 에 남아야 해. 핵심 함수는 test.js 로 node:assert 시험도 만들어.");
  await p.click("#go");
  // ② 약속 — 기준 하나를 더해 본다
  for (let i = 0; i < 120 && !(await p.$("#startPlan")); i++) await 쉼(1000);
  const 더할 = await p.$('[data-add="criteria"]');
  if (더할) { await 더할.click(); await 쉼(200); const 칸 = await p.$$('[data-k="criteria"]'); await 칸[칸.length - 1].type(영어 ? "Each item has its own delete button" : "항목마다 삭제 단추가 있다"); }
  await p.screenshot({ path: `${OUT}/2-약속.png` });
  await p.click("#startPlan");
  await 쉼(9000); await p.screenshot({ path: `${OUT}/2b-일.png` });
  let 앞단계 = "";
  for (let i = 0; i < 600; i++) {
    await 쉼(1000);
    const 단계 = await p.evaluate("(document.querySelector('.pill')?.textContent ?? '') + ' | ' + ([...document.querySelectorAll('.step')].map(x=>x.textContent).find(x=>x) ?? '')") as string;
    const 짧 = 단계.replace(/[0-9]+분 ?[0-9]*초|[0-9]+초|약 [0-9]+원/g, "").trim();
    if (짧 !== 앞단계) { console.log(i + "s", 짧); 앞단계 = 짧; }
    for (const 단추 of await p.$$('[data-ap$=":1"]')) {
      const 카드 = await 단추.evaluateHandle((x) => x.closest(".ask"));
      const 명령 = await (카드 as any).$eval("pre", (e: Element) => e.textContent ?? "");
      if (await 단추.evaluate((x) => (x as HTMLButtonElement).disabled)) continue;
      if (/^node\s/.test(명령)) await 단추.click(); else await (await (카드 as any).$('[data-ap$=":0"]')).click();
    }
    if (await p.$("#openR")) break;
  }
  await 쉼(800);
  await p.screenshot({ path: `${OUT}/3-끝.png` });
  await p.click('[data-tab="preview"]'); await 쉼(2500);
  await p.screenshot({ path: `${OUT}/4-미리보기.png` });
  const 잠긴기준 = await p.$$eval(".chk", (xs) => xs.map((x) => x.textContent ?? "").join(" | "));
  console.log("더한 기준이 잠겼나:", /삭제 단추|delete button/.test(잠긴기준));
  // 12-03 **이어서 맡기기** — 끝난 일 아래 입력창에서 바로 다음 부탁(같은 폴더, 앞 일 맥락이 건너간다)
  if (process.argv.includes("follow")) {
    await p.type("#fu", 영어 ? "Make the add button green." : "추가 버튼을 초록색으로 바꿔 줘.");
    await p.click("#fuGo");
    for (let i = 0; i < 120 && !(await p.$("#startPlan")); i++) await 쉼(1000);
    await 쉼(4000); await p.screenshot({ path: `${OUT}/5-이어서-약속.png` });
    console.log("왼쪽 '기다리는 중':", await p.$$eval(".wt", (xs) => xs.length));
    await p.click("#startPlan");
    for (let i = 0; i < 600; i++) {
      await 쉼(1000);
      for (const 단추 of await p.$$('[data-ap$=":1"]')) {
        if (await 단추.evaluate((x) => (x as HTMLButtonElement).disabled)) continue;
        const 카드 = await 단추.evaluateHandle((x) => x.closest(".ask"));
        const 명령 = await (카드 as any).$eval("pre", (e: Element) => e.textContent ?? "");
        if (/^node\s/.test(명령)) await 단추.click(); else await (await (카드 as any).$('[data-ap$=":0"]')).click();
      }
      if (await p.$("#openR")) break;
    }
    await 쉼(800); await p.screenshot({ path: `${OUT}/6-이어서-끝.png` });
    console.log("이어서 표시:", await p.$$eval(".aft", (xs) => xs.map((x) => x.textContent).join("|")));
    console.log("결과:", await p.$eval(".pill", (x) => x.textContent).catch(() => "?"));
  }
  console.log("사진:", OUT);
} finally { await b.close(); app.kill(); }
