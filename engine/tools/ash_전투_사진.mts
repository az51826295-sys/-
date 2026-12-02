/**
 * **전투 장면 사진** (12-02 사장님 "장면이 작다 · 효과가 싸구려" → 갈아엎음). 모델 0 · 값 0.
 *   ASH_URL=http://127.0.0.1:8124/ash/index.html npx tsx engine/tools/ash_전투_사진.mts [층=1]
 *   → engine/work/ash-전투/<층>층-<n>.png (폰 폭 390, 전투가 흐르는 중 여러 장)
 * 사람 눈에 보일 것을 남기는 자리다 — "좋아 보인다" 는 판정이 아니다. 손맛 숫자는 ash_손맛 이 잰다.
 */
import { mkdirSync } from "node:fs";
import { openHeadless } from "../../src/lib/video/headless";
import { 이름헬퍼 } from "./ash_공통.mjs";
const 주소 = process.env.ASH_URL ?? "http://127.0.0.1:8124/ash/index.html";
const 층 = Number(process.argv[2] ?? 1);
const OUT = "engine/work/ash-전투";
mkdirSync(OUT, { recursive: true });
const 창 = await openHeadless({ width: 390, height: 844 });
if (!창) process.exit(1);
try {
  const page = await 창.browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 3 });
  await 이름헬퍼(page);
  await page.goto(주소, { waitUntil: "networkidle2", timeout: 60_000 });
  await new Promise((r) => setTimeout(r, 1500));
  await page.evaluate((층: number) => {
    const w = window as any;
    if (층 > 1) {
      w.S.최고층 = 층; for (let f = 1; f < 층; f++) w.S.깸[f] = 99;
      for (const c of w.S.대원) c.레벨 = Math.min(층 + 2, 60);
      for (const k of ["철검", "가죽갑옷", "대검", "강철갑옷"]) {
        if (w.레시피[k].열림 > 층) continue;
        for (const c of w.S.대원) { const t = { id: Date.now() + Math.random(), 키: k, 누구: c.id, 등급: "희귀", 옵션: [], 강화: 3 }; w.S.가방.장비.push(t); w.장착(t.id, c.id); }
      }
    }
    w.S.층 = 층; w.S.사냥층 = 층;
    (document.querySelector('[data-t="run"]') as HTMLElement)?.click();
    w.S.진행 = true; w.전투준비(); w.적만들기(); w.맵그리기?.(); w.화면();
  }, 층);
  for (let i = 1; i <= 6; i++) {
    await new Promise((r) => setTimeout(r, i === 1 ? 900 : 700));
    await page.screenshot({ path: `${OUT}/${층}층-${i}.png` });
  }
  console.log("사진:", OUT);
} finally { await 창.browser.close(); await 창.close?.(); }
