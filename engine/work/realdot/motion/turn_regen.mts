// 11-28 4방향 다시 뽑기 — 최신 makeMotion("turn") 은 그림 AI 가 작게 그리면 큰 원본을 **더 촘촘한 격자로 다시 읽는다**(11-27).
// 팩4 는 그 전 그림이라 fitTurn 이 1.1~1.24배 nearest 로 키워 무늬 두 줄 11.7%(기본 1%, LPC 0.6%). 정말 줄어드나 잰다.
//   npx tsx engine/tools/rookery_env.mts engine/work/realdot/motion/turn_regen.mts priest merchant skeleton [--knight]
// 결과 → 두근도트-스레드/itch-pack5/<이름>/ (front.png · turn-raw.png(그림 AI 원본) · turn-cut-1x.png(키 맞추기 전) · turn-1x.png · turn.gif)
// --knight: 기사 기본 그림을 예전 모습(회색 철 갑옷·얼굴 가린 투구·빨간 깃털·검·금 십자 방패)으로 **정면**에서 다시 그린 뒤 4방향까지.
import { readFileSync, writeFileSync, mkdirSync, existsSync } from "node:fs";
import sharp from "sharp";
process.env.PIXEL_CREATE_MOCK = ""; process.env.PIXEL_MOTION_MOCK = "";
const D = "C:/Users/az518/Desktop/두근도트-스레드", OUT = `${D}/itch-pack5`;
const { makeMotion, sheetOf, gifOf } = await import("../../../../src/lib/pixel/motion");
const { fitTurn } = await import("../../../../src/lib/pixel/fitturn");
const { makeCharacter } = await import("../../../../src/lib/pixel/create");
const names = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (process.argv.includes("--knight")) names.unshift("knight");
// 11-28 사장님 "사제 대각선임" — 팩2 그림이 사선인 것들(팩3 에서 안 다시 그린 것). --redraw=이름 이면 정면으로 다시 그린 뒤 4방향.
const REDRAW: Record<string, string> = {
  knight: "a knight in plain grey steel plate armour, a closed helmet with a visor slit that hides the face, a red feather plume on top of the helmet, a steel sword in the right hand, a kite shield with a gold cross in the left hand, not colourful",
  priest: "a priest in a plain white robe with small gold trim, holding a wooden staff, calm face, not colourful",
};
const redraw = new Set([...(process.argv.includes("--knight") ? ["knight"] : []), ...process.argv.filter((a) => a.startsWith("--redraw=")).map((a) => a.slice(9))]);
for (const r of redraw) if (!names.includes(r)) names.unshift(r);
let total = 0;
for (const n of names) {
  const t0 = Date.now(); mkdirSync(`${OUT}/${n}`, { recursive: true });
  let front: Buffer;
  if (redraw.has(n)) {
    const c = await makeCharacter(REDRAW[n], 64, { game: [readFileSync(`${D}/itch-pack2/archer/front.png`)] });
    total += c.usd;
    console.log(`${n} 기본 그림 ${c.ok ? "ok" : "실패"} $${c.usd.toFixed(4)} · ${c.facts.slice(0, 3).join(" | ")}`);
    if (!c.ok) continue;
    front = c.png;
  } else front = readFileSync(existsSync(`${D}/itch-pack3/${n}/front.png`) ? `${D}/itch-pack3/${n}/front.png` : `${D}/itch-pack4/${n}/front.png`);
  writeFileSync(`${OUT}/${n}/front.png`, front);
  const m = await makeMotion(front, "turn"); total += m.usd;
  if (m.raw) writeFileSync(`${OUT}/${n}/turn-raw.png`, m.raw);
  if (!m.ok) { console.log(`${n} 4방향 실패 · ${m.reason} · $${m.usd.toFixed(4)}`); continue; }
  const cut = await sheetOf(m.cuts, m.set); writeFileSync(`${OUT}/${n}/turn-cut-1x.png`, cut);
  const ft = await fitTurn(front, cut, m.set.frames.length);
  const set = { frames: [], cellW: ft.cellW, cellH: ft.cellH, bg: null, how: "grid" as const };
  const sheet = await sharp({ create: { width: ft.cellW * 4, height: ft.cellH, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(ft.frames.map((input, i) => ({ input, raw: { width: ft.cellW, height: ft.cellH, channels: 4 as const }, left: i * ft.cellW, top: 0 }))).png().toBuffer();
  writeFileSync(`${OUT}/${n}/turn-1x.png`, sheet); writeFileSync(`${OUT}/${n}/turn-orig-1x.png`, cut);
  writeFileSync(`${OUT}/${n}/turn.gif`, await gifOf(ft.frames, set, { scale: Math.max(1, Math.floor(512 / ft.cellH)), ms: 500 }));
  console.log(`${n} 4방향 ok 판${m.tries} $${m.usd.toFixed(4)} ${((Date.now() - t0) / 1000).toFixed(0)}초 · ${ft.facts.join(" · ")} · ${m.check.facts.slice(0, 4).join(" | ")}`);
}
console.log(`합계 $${total.toFixed(4)}`);
