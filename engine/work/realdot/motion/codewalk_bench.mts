// 11-28 차별점 A "우리 코드 움직임 엔진" — 첫 판(돈 0): 지금 코드 걷기들이 화가 걷기(LPC)에 비해 몇 점인가.
//   npx tsx engine/work/realdot/motion/codewalk_bench.mts
// 점수 = selflearn2 와 같은 잠근 선생 점수(11-27 19:55): ½·모양 겹침 + ½·색 가까움, ±1칸, 앞뒤 양쪽 가장 닮은 장 평균, 아랫몸·윗몸 평균. 진짜 = 100.
// LPC 는 재는 기준으로만 쓴다(GPL/CC-BY-SA — 움직임을 베껴 상품에 넣지 않는다).
import sharp from "sharp";
import { readdirSync, writeFileSync } from "node:fs";
const { findLegs, rigWalk } = await import("../../../../src/lib/pixel/rigwalk");
const { puppetWalk } = await import("../../../../src/lib/pixel/puppet");
const CH = "C:/Users/az518/Desktop/두근도트-스레드/selflearn/chars";
type Img = { data: Buffer; w: number; h: number };
const load = async (p: string): Promise<Img> => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const cellsOf = (s: Img, n: number) => Array.from({ length: n }, (_, k) => { const W = s.w / n, b = Buffer.alloc(W * s.h * 4); for (let y = 0; y < s.h; y++) s.data.copy(b, y * W * 4, (y * s.w + k * W) * 4, (y * s.w + (k + 1) * W) * 4); return b; });
function sim(a: Buffer, b: Buffer, W: number, y0: number, y1: number) {
  let best = 0;
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
    let inter = 0, uni = 0, close = 0;
    for (let y = y0; y < y1; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4, X = x + dx, Y = y + dy, inB = X >= 0 && Y >= 0 && X < W && Y < y1 + 1 && Y < b.length / 4 / W;
      const j = (Y * W + X) * 4, oa = a[i + 3] > 0, ob = inB && b[j + 3] > 0;
      if (oa || ob) uni++;
      if (oa && ob) { inter++; const d = Math.hypot(a[i] - b[j], a[i + 1] - b[j + 1], a[i + 2] - b[j + 2]); if (d < 48) close++; }
    }
    best = Math.max(best, uni ? 0.5 * inter / uni + 0.5 * (inter ? close / inter : 0) : 1);
  }
  return best;
}
export function teacher(base: Img, truth: Buffer[], ours: Buffer[]) {
  const W = base.w, H = base.h, hip = findLegs(base.data, W, H)?.hip ?? Math.round(H * 0.7);
  const part = (y0: number, y1: number) => {
    const fwd = truth.map((t) => Math.max(...ours.map((o) => sim(t, o, W, y0, y1)))), back = ours.map((o) => Math.max(...truth.map((t) => sim(o, t, W, y0, y1))));
    return 100 * 0.5 * (fwd.reduce((s, v) => s + v, 0) / fwd.length + back.reduce((s, v) => s + v, 0) / back.length);
  };
  const lo = part(hip, H), up = part(0, hip);
  return { total: +((lo + up) / 2).toFixed(1), lo: +lo.toFixed(1), up: +up.toFixed(1) };
}
const fitCanvas = (f: Buffer, fw: number, fh: number, W: number, H: number) => { if (fw === W && fh === H) return f; const o = Buffer.alloc(W * H * 4); const oy = H - fh; for (let y = 0; y < Math.min(fh, H); y++) for (let x = 0; x < Math.min(fw, W); x++) { const Y = y + oy; if (Y < 0 || Y >= H) continue; f.copy(o, (Y * W + x) * 4, (y * fw + x) * 4, (y * fw + x) * 4 + 4); } return o; };
const rows: Record<string, unknown>[] = [];
const sum: Record<string, number[]> = {};
for (const n of readdirSync(CH).filter((x) => !x.startsWith("_"))) {
  const base = await load(`${CH}/${n}/front.png`), truth = cellsOf(await load(`${CH}/${n}/truth-1x.png`), 8);
  const cand: Record<string, Buffer[]> = { still: Array(6).fill(base.data) };
  const p = puppetWalk(base); if (p.frames.length) cand.puppet = p.frames;
  try { const r = await rigWalk(await sharp(base.data, { raw: { width: base.w, height: base.h, channels: 4 } }).png().toBuffer()); if (r.frames.length) cand.rig = r.frames.map((f) => fitCanvas(f, r.cellW, r.cellH, base.w, base.h)); } catch (e) { /* 다리 못 찾음 */ }
  const sc: Record<string, number> = { truth: teacher(base, truth, truth).total };
  for (const [k, fr] of Object.entries(cand)) sc[k] = teacher(base, truth, fr).total;
  for (const [k, v] of Object.entries(sc)) (sum[k] ??= []).push(v);
  rows.push({ n, ...sc });
  console.log(`${n.padEnd(8)} ${Object.entries(sc).map(([k, v]) => `${k} ${v}`).join(" · ")}`);
}
console.log("\n평균 " + Object.entries(sum).map(([k, v]) => `${k} ${(v.reduce((a, b) => a + b, 0) / v.length).toFixed(1)}(${v.length})`).join(" · "));
writeFileSync("engine/work/realdot/motion/codewalk_bench-result.json", JSON.stringify({ at: new Date().toISOString(), rows }, null, 1));
