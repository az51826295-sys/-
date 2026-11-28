// 11-28 차별점 A — **우리 코드 걷기 엔진 v1**(돈 0). 사장님 "차별점 만들자 · 해보자 일단".
//   npx tsx engine/work/realdot/motion/walk_engine.mts
// 보고 배운 것(화가 걷기를 옆에 놓고, 11-28 12:1x): 앞으로 나간 발은 **아래로**(카메라 쪽) 1~2칸 내려오고, 뒤 발은 **위로** 올라가 몸 뒤에 가려진다. 팔이 흔들린다.
// 지금 꼭두각시는 발을 위로만 든다 → 제자리 콩콩. 점수도 가만히 서 있기와 같다(79.5 vs 79.6).
// 엔진 v1: 8장, 한 발씩 [뻗기 ext · 들기 lift], 팔 띠 위아래 arm, 몸 좌우 sway.
// **값 찾기는 5명(배우는 쪽)으로만, 판정은 남은 5명(시험 쪽)** — 시험 캐릭터에 맞추면 점수가 부푼다.
// **잠근 판정(숫자 보기 전, 11-28 12:20)**: 시험 쪽 평균이 가만히 서 있기보다 **+2.0점 이상**이면 "움직임이 화가 쪽으로 갔다". 아니면 실패.
// LPC 는 재는 기준으로만 — 상품에 들어가는 건 이 코드(값 몇 개)뿐, LPC 칸은 안 들어간다.
import sharp from "sharp";
import { readdirSync, writeFileSync, mkdirSync } from "node:fs";
const { findLegs } = await import("../../../../src/lib/pixel/rigwalk");
const { teacher } = await import("./codewalk_bench_lib.mts");
const CH = "C:/Users/az518/Desktop/두근도트-스레드/selflearn/chars";
type Img = { data: Buffer; w: number; h: number };
const load = async (p: string): Promise<Img> => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const cellsOf = (s: Img, n: number) => Array.from({ length: n }, (_, k) => { const W = s.w / n, b = Buffer.alloc(W * s.h * 4); for (let y = 0; y < s.h; y++) s.data.copy(b, y * W * 4, (y * s.w + k * W) * 4, (y * s.w + (k + 1) * W) * 4); return b; });
export type P = { ext: number; lift: number; arm: number; sway: number; stance?: number; bob?: number };
// v2(11-28 12:3x): 화가 3명의 발 자리를 숫자로 뽑아 보니 ① 걸을 때 두 발이 몸 가운데로 2~3칸 모인다(서기는 벌린 자세) ② 뒷발이 가장 높을 때 몸이 1칸 내려앉는다.
//   → stance(다리를 가운데로, 엉덩이 0 → 발 끝까지) · bob(가장 든 장에서 윗몸 아래로). 걷기 일반 원리 — LPC 칸은 안 쓴다.

export function walkV1(base: Img, p: P): Buffer[] {
  const { data: src, w: W, h: H } = base;
  let top = -1, bot = -1, l = W, r = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (src[(y * W + x) * 4 + 3]) { if (top < 0) top = y; bot = y; l = Math.min(l, x); r = Math.max(r, x); }
  const legs = findLegs(src, W, H);
  const bh = bot - top + 1;
  const hip = legs ? legs.hip : top + Math.round(bh * 0.72);
  const c = legs ? (legs.Lx[1] + legs.Rx[0]) / 2 : (l + r) / 2;
  // 팔 띠: 엉덩이 위 키의 30% ~ 엉덩이 + 2줄, 몸 바깥쪽 가장자리 폭 ⌈키/14⌉ 칸
  const armTop = hip - Math.round(bh * 0.3), armBot = Math.min(bot, hip + 2), aw = Math.max(2, Math.ceil(bh / 14));
  const rowL = (y: number) => { for (let x = 0; x < W; x++) if (src[(y * W + x) * 4 + 3]) return x; return -1; };
  const rowR = (y: number) => { for (let x = W - 1; x >= 0; x--) if (src[(y * W + x) * 4 + 3]) return x; return -1; };
  const part = (x: number, y: number): 0 | 1 | 2 | 3 | 4 => { // 0 몸 · 1 왼다리 · 2 오른다리 · 3 왼팔 · 4 오른팔
    if (y > hip) return x < c ? 1 : 2;
    if (y >= armTop && y <= armBot) { const a = rowL(y), b = rowR(y); if (a >= 0 && x < a + aw && x < c - aw) return 3; if (b >= 0 && x > b - aw && x > c + aw) return 4; }
    return 0;
  };
  const frames: Buffer[] = [];
  // 8장: 0 디딤(가운데) · 1 왼발 앞 반 · 2 왼발 앞 · 3 왼발 앞 반 · 4 디딤 · 5 오른발 앞 반 · 6 오른발 앞 · 7 오른발 앞 반
  const amt = [0, 0.5, 1, 0.5, 0, 0.5, 1, 0.5], lead = [0, 1, 1, 1, 0, 2, 2, 2];
  for (let k = 0; k < 8; k++) {
    const o = Buffer.alloc(W * H * 4), a = amt[k], f = lead[k];
    const ext = Math.round(p.ext * a), lift = Math.round(p.lift * a), arm = Math.round(p.arm * a), sway = f === 0 ? 0 : f === 1 ? -p.sway : p.sway;
    const st = p.stance ?? 0, bob = a >= 1 ? (p.bob ?? 0) : 0;
    const put = (x: number, y: number, i: number) => { if (x < 0 || y < 0 || x >= W || y >= H) return; const j = (y * W + x) * 4; src.copy(o, j, i, i + 4); };
    // 뒤 발(들린 발)을 먼저 — 몸·앞 발이 덮는다
    const order: (0 | 1 | 2 | 3 | 4)[] = f === 1 ? [2, 0, 3, 4, 1] : f === 2 ? [1, 0, 3, 4, 2] : [1, 2, 0, 3, 4];
    for (const want of order) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4; if (!src[i + 3] || part(x, y) !== want) continue;
      let dx = want === 0 || want >= 3 ? sway : 0, dy = want === 0 || want >= 3 ? bob : 0;
      if (want === 1 || want === 2) {
        const front = (want === 1 && f === 1) || (want === 2 && f === 2), back = (want === 1 && f === 2) || (want === 2 && f === 1);
        const t = (y - hip) / Math.max(1, bot - hip); // 엉덩이 0 → 발 1
        dx = Math.round(st * (0.5 + 0.5 * t)) * (want === 1 ? 1 : -1); // 다리를 가운데로
        if (front) { dy = Math.round(ext * t); if (ext && t > 0) for (let e = 1; e <= Math.round(ext * t); e++) put(x + dx, y + e - 1, i); } // 늘이며 아래로(빈칸 메우기)
        if (back) dy = -Math.round(lift * t);
      }
      if (want === 3) dy = f === 2 ? -arm : f === 1 ? arm : 0; // 왼팔: 왼발이 앞이면 뒤로(위), 오른발이 앞이면 앞으로(아래)
      if (want === 4) dy = f === 1 ? -arm : f === 2 ? arm : 0;
      put(x + dx, y + dy, i);
    }
    frames.push(o);
  }
  return frames;
}

const names = readdirSync(CH).filter((x) => !x.startsWith("_")).sort();
const TRAIN = names.filter((_, i) => i % 2 === 0), TEST = names.filter((_, i) => i % 2 === 1);
const data = new Map<string, { base: Img; truth: Buffer[] }>();
for (const n of names) data.set(n, { base: await load(`${CH}/${n}/front.png`), truth: cellsOf(await load(`${CH}/${n}/truth-1x.png`), 8) });
const score = (n: string, fr: Buffer[]) => teacher(data.get(n)!.base, data.get(n)!.truth, fr).total;
const still = (n: string) => score(n, Array(8).fill(data.get(n)!.base.data));
const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / a.length;
const t0 = Date.now();
const grid: P[] = [];
for (const ext of [0, 1, 2]) for (const lift of [0, 1, 2, 3]) for (const arm of [0, 1]) for (const stance of [0, 1, 2, 3, 4]) for (const bob of [0, 1]) grid.push({ ext, lift, arm, sway: 0, stance, bob });
let best = { p: grid[0], s: -1 };
const trainStill = avg(TRAIN.map(still));
for (const p of grid) { const s = avg(TRAIN.map((n) => score(n, walkV1(data.get(n)!.base, p)))); if (s > best.s) best = { p, s }; }
console.log(`배우는 쪽 ${TRAIN.join(",")} · 가만히 ${trainStill.toFixed(1)} → 찾은 값 ${JSON.stringify(best.p)} ${best.s.toFixed(1)} (${grid.length}가지 · ${((Date.now() - t0) / 1000).toFixed(0)}초)`);
const testStill = TEST.map(still), testOurs = TEST.map((n) => score(n, walkV1(data.get(n)!.base, best.p)));
const d = avg(testOurs) - avg(testStill);
for (const [i, n] of TEST.entries()) console.log(`  시험 ${n.padEnd(8)} 가만히 ${testStill[i]} → 엔진 ${testOurs[i]} (${(testOurs[i] - testStill[i]).toFixed(1)})`);
console.log(`시험 쪽 평균 가만히 ${avg(testStill).toFixed(1)} → 엔진 v2 ${avg(testOurs).toFixed(1)} · 차이 ${d >= 0 ? "+" : ""}${d.toFixed(1)} → ${d >= 2 ? "화가 쪽으로 갔다(통과)" : "실패"}`);
mkdirSync("C:/Users/az518/Desktop/두근도트-스레드/selflearn/engine-v2", { recursive: true });
for (const n of TEST) { const fr = walkV1(data.get(n)!.base, best.p); const sh = await sharp({ create: { width: 64 * 8, height: 64, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(fr.map((input, i) => ({ input, raw: { width: 64, height: 64, channels: 4 as const }, left: i * 64, top: 0 }))).png().toBuffer(); writeFileSync(`C:/Users/az518/Desktop/두근도트-스레드/selflearn/engine-v2/${n}-1x.png`, sh); }
writeFileSync("engine/work/realdot/motion/walk_engine-result.json", JSON.stringify({ at: new Date().toISOString(), TRAIN, TEST, best, testStill, testOurs, delta: d }, null, 1));
