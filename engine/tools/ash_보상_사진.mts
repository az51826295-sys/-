/**
 * **보상 카드·대장간(강화·분해) 사진** (12-02 장비·보상 갈아엎음). 모델 0 · 값 0.
 *   ASH_URL=http://127.0.0.1:8124/ash/index.html npx tsx engine/tools/ash_보상_사진.mts [en]
 *   → engine/work/ash-보상/{카드,강화,분해}.png
 * 사진만 찍고 "괜찮다" 고 적지 않는다 — 넘침·빈 그림은 ash_글자_시험·ash_그림_빠짐 이 센다. 이건 사람 눈에 보일 것.
 */
import { mkdirSync } from "node:fs";
import { openHeadless } from "../../src/lib/video/headless";
import { 이름헬퍼 } from "./ash_공통.mjs";
const 주소 = process.env.ASH_URL ?? "http://127.0.0.1:8124/ash/index.html";
const 영어 = process.argv.includes("en");
const OUT = "engine/work/ash-보상";
mkdirSync(OUT, { recursive: true });
const 창 = await openHeadless({ width: 390, height: 844 });
if (!창) process.exit(1);
try {
  const page = await 창.browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2 });
  await 이름헬퍼(page);
  await page.goto(주소, { waitUntil: "networkidle2", timeout: 60_000 });
  await new Promise((r) => setTimeout(r, 1500));
  if (영어) await page.evaluate(() => { const w = window as any; w.말바꾸기?.("en"); });
  // 장비 몇 점을 떨군다(등급이 고루 보이게 난수를 정한다)
  await page.evaluate(() => {
    const w = window as any;
    w.S.진행 = false; w.S.최고층 = 12; w.S.금화 = 54_000; w.S.가방.파편 = 140;
    const 원 = Math.random;
    const 차례 = [0.99, 0.6, 0.2, 0.9, 0.1, 0.5, 0.97, 0.3, 0.7, 0.4, 0.8, 0.15, 0.65, 0.35, 0.05, 0.55, 0.25, 0.75, 0.45, 0.85];
    let i = 0; Math.random = () => 차례[i++ % 차례.length];
    for (const 층 of [3, 7, 8, 10, 12]) w.장비떨굼(층, true);
    Math.random = 원;
    const 장 = w.S.가방.장비;
    w.장착(장[3].id, w.S.대원[0].id); 장[3].강화 = 4;
    w.장착(장[1].id, w.S.대원[1].id); 장[1].강화 = 1;
    w.윗줄();
  });
  // ① 보상 카드 — 전투 탭에서
  await page.evaluate(() => {
    const w = window as any;
    (document.querySelector('[data-t="run"]') as HTMLElement)?.click();
    w.S.진행 = true; w.맵그리기?.(); w.화면();
    const 템 = w.S.가방.장비[4];
    w.보상카드([{ 종류: "금화", 수: 2240 }, { 종류: "파편", 수: 10 }, { 종류: "장비", 템 }, { 종류: "별가루", 수: 50 }]);
  });
  await new Promise((r) => setTimeout(r, 500));
  await page.screenshot({ path: `${OUT}/카드.png`, clip: { x: 0, y: 0, width: 390, height: 260 } });
  // ② 대장간 강화 · ③ 분해
  for (const [갈래, 이름] of [["강화", "강화"], ["분해", "분해"]] as const) {
    await page.evaluate((g: string) => { const w = window as any; w.S.대장갈래 = g; (document.querySelector('[data-t="forge"]') as HTMLElement)?.click(); w.칸(); }, 갈래);
    await new Promise((r) => setTimeout(r, 400));
    await page.screenshot({ path: `${OUT}/${이름}${영어 ? "-en" : ""}.png` });
  }
  console.log("사진:", OUT);
} finally { await 창.browser.close(); await 창.close?.(); }
