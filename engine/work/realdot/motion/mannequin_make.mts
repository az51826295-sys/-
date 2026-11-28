// 11-28 사장님 "에초에 따로 만들면 안돼 → B(5~6등신)" — 기준 마네킹. 두 장 뽑고 자로 고른다(약 60원).
//   npx tsx engine/tools/rookery_env.mts engine/work/realdot/motion/mannequin_make.mts
// 자(잠금, 숫자 보기 전 12:3x): ① 등신 = 키 / 머리 높이(목 = 머리 아래 가장 좁은 줄) 5.0~6.5 ② 팔 틈 = 몸통 줄 중 덩어리가 3개 이상(팔-몸-팔)인 줄 비율 ≥ 50%
//   ③ 다리 틈 = 키 60%~발 줄 중 덩어리가 2개 이상인 줄 비율 ≥ 60%. 셋 다 맞는 것 중 ②+③ 이 큰 쪽.
import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";
process.env.PIXEL_CREATE_MOCK = "";
const { makeCharacter } = await import("../../../../src/lib/pixel/create");
const OUT = "C:/Users/az518/Desktop/두근도트-스레드/mannequin";
mkdirSync(OUT, { recursive: true });
const DESC = "a plain featureless mannequin body used as a base for clothing: bald smooth head with no hair, no face details except two small eyes, plain light grey skin, simple dark grey shorts only, barefoot. Standing in an A-pose: arms held straight down but clearly away from the body with a visible gap between each arm and the torso, legs slightly apart with a visible gap between them. Slim realistic proportions, about 5.5 heads tall, NOT chibi, NOT big-headed.";
function measure(d: Buffer, W: number, H: number) {
  const on = (x: number, y: number) => d[(y * W + x) * 4 + 3] > 0;
  let top = -1, bot = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (on(x, y)) { if (top < 0) top = y; bot = y; }
  const runs = (y: number) => { const r: [number, number][] = []; let s = -1; for (let x = 0; x <= W; x++) { const o = x < W && on(x, y); if (o && s < 0) s = x; if (!o && s >= 0) { r.push([s, x - 1]); s = -1; } } return r; };
  const h = bot - top + 1;
  const width = (y: number) => { const r = runs(y); return r.length ? r[r.length - 1][1] - r[0][0] + 1 : 0; };
  let neck = top + Math.round(h * 0.12), nw = 1e9;
  for (let y = top + Math.round(h * 0.1); y < top + Math.round(h * 0.3); y++) { const w = width(y); if (w && w < nw) { nw = w; neck = y; } }
  const heads = h / Math.max(1, neck - top);
  const t0 = neck + Math.round(h * 0.08), t1 = top + Math.round(h * 0.5);
  let armRows = 0; for (let y = t0; y <= t1; y++) if (runs(y).length >= 3) armRows++;
  const l0 = top + Math.round(h * 0.6), l1 = bot - 1;
  let legRows = 0; for (let y = l0; y <= l1; y++) if (runs(y).length >= 2) legRows++;
  return { h, neck, heads: +heads.toFixed(2), arm: +(armRows / Math.max(1, t1 - t0 + 1)).toFixed(2), leg: +(legRows / Math.max(1, l1 - l0 + 1)).toFixed(2) };
}
let usd = 0;
const cand: { k: number; m: ReturnType<typeof measure>; ok: boolean }[] = [];
for (let k = 1; k <= 2; k++) {
  const c = await makeCharacter(DESC, 64);
  usd += c.usd;
  if (!c.ok) { console.log(`${k}판 실패 · ${c.reason}`); continue; }
  writeFileSync(`${OUT}/cand${k}.png`, c.png);
  writeFileSync(`${OUT}/cand${k}-raw.png`, c.raw);
  const { data, info } = await sharp(c.png).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const m = measure(data, info.width, info.height), ok = m.heads >= 5 && m.heads <= 6.5 && m.arm >= 0.5 && m.leg >= 0.6;
  cand.push({ k, m, ok });
  console.log(`${k}판 ${info.width}×${info.height} · 키 ${m.h}칸 · ${m.heads}등신 · 팔 틈 ${m.arm} · 다리 틈 ${m.leg} → ${ok ? "통과" : "불통과"} · $${c.usd.toFixed(4)} · ${c.facts.slice(0, 2).join(" | ")}`);
}
const pick = cand.filter((c) => c.ok).sort((a, b) => b.m.arm + b.m.leg - a.m.arm - a.m.leg)[0];
console.log(pick ? `고름: ${pick.k}판` : "둘 다 불통과 — 고르지 않음", `· 합계 $${usd.toFixed(4)}`);
writeFileSync(`${OUT}/pick.json`, JSON.stringify({ at: new Date().toISOString(), cand, pick: pick?.k ?? null, usd }, null, 1));
