// 11-28 사장님 "선이 보인다 해야 하나 색이 다르다고 해야 하나" — 돈 0 자 셋.
//   npx tsx engine/work/realdot/motion/seam_color_ruler.mts [팩 폴더=itch-pack4] [--sabotage]
// ① 남의 색: 칠한 칸 중 기본 그림(front)에 없는 색의 비율. 정면 칸은 기본 그림이라 0 이어야(자 점검).
// ② 두 번 찍힌 줄: 이웃한 두 줄(가로/세로)이 칸 단위로 똑같은 비율 — 정수배가 아닌 확대가 남기는 굵은 선. 기본 그림의 값이 기준.
// ③ 이음 줄 튐: 줄과 줄 사이 바뀐 칸 비율이, 기본 그림 같은 자리보다 얼마나 큰가(걷기 칸만) — 가장 크게 튄 줄과 그 값.
// --sabotage: 정면 칸을 1.2배 nearest 로 키우고 색을 8 밀어 넣는다 → ①②가 올라가야 자가 산 것.
import sharp from "sharp";
import { readdirSync, existsSync } from "node:fs";
const D = `C:/Users/az518/Desktop/두근도트-스레드/${process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "itch-pack4"}`;
const SAB = process.argv.includes("--sabotage");
type Img = { d: Buffer; w: number; h: number };
const load = async (p: string): Promise<Img> => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height }; };
const cells = (s: Img, W: number) => Array.from({ length: Math.floor(s.w / W) }, (_, k) => { const b = Buffer.alloc(W * s.h * 4); for (let y = 0; y < s.h; y++) s.d.copy(b, y * W * 4, (y * s.w + k * W) * 4, (y * s.w + (k + 1) * W) * 4); return b; });
const key = (d: Buffer, i: number) => (d[i] << 16) | (d[i + 1] << 8) | d[i + 2];
function foreign(f: Buffer, pal: Set<number>) { let n = 0, o = 0; for (let i = 0; i < f.length; i += 4) if (f[i + 3] > 0) { n++; if (!pal.has(key(f, i))) o++; } return n ? o / n : 0; }
function doubled(f: Buffer, W: number, H: number) {
  const px = (x: number, y: number) => { const i = (y * W + x) * 4; return f[i + 3] ? key(f, i) : -1; };
  let same = 0, tot = 0;
  for (let y = 0; y + 1 < H; y++) { let on = 0, eq = 0; for (let x = 0; x < W; x++) { const a = px(x, y), b = px(x, y + 1); if (a < 0 && b < 0) continue; on++; if (a === b) eq++; } if (on >= 3) { tot++; if (eq === on) same++; } }
  for (let x = 0; x + 1 < W; x++) { let on = 0, eq = 0; for (let y = 0; y < H; y++) { const a = px(x, y), b = px(x + 1, y); if (a < 0 && b < 0) continue; on++; if (a === b) eq++; } if (on >= 3) { tot++; if (eq === on) same++; } }
  return tot ? same / tot : 0;
}
function rowChange(f: Buffer, W: number, H: number) { const r: number[] = []; for (let y = 0; y + 1 < H; y++) { let on = 0, ch = 0; for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, j = ((y + 1) * W + x) * 4; const a = f[i + 3] ? key(f, i) : -1, b = f[j + 3] ? key(f, j) : -1; if (a < 0 && b < 0) continue; on++; if (a !== b) ch++; } r.push(on ? ch / on : 0); } return r; }
function scale12(f: Buffer, W: number, H: number) { const o = Buffer.alloc(f.length); const r = 1.2; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const sx = Math.floor((x - W / 2) / r + W / 2), sy = Math.floor((y - H) / r + H); if (sx < 0 || sy < 0 || sx >= W || sy >= H) continue; const i = (sy * W + sx) * 4; if (!f[i + 3]) continue; f.copy(o, (y * W + x) * 4, i, i + 4); o[(y * W + x) * 4] = Math.min(255, o[(y * W + x) * 4] + 8); } return o; }
const pct = (v: number) => `${(v * 100).toFixed(0)}%`.padStart(4);
console.log(`${D.split("/").pop()}${SAB ? " (심은 고장)" : ""}\n이름       | 기본 두줄 | 걷기 남의색 두줄 이음튐(줄)      | 4방향 남의색(옆/뒤/옆) 두줄`);
const sum = { wf: 0, wd: 0, tf: 0, td: 0, bd: 0, n: 0 };
for (const n of readdirSync(D).filter((x) => existsSync(`${D}/${x}/front.png`))) {
  const base = await load(`${D}/${n}/front.png`), W = base.w, H = base.h;
  const pal = new Set<number>(); for (let i = 0; i < base.d.length; i += 4) if (base.d[i + 3]) pal.add(key(base.d, i));
  const bd = doubled(base.d, W, H), bRows = rowChange(base.d, W, H);
  let walk = existsSync(`${D}/${n}/walk-1x.png`) ? cells(await load(`${D}/${n}/walk-1x.png`), W) : [];
  let turn = existsSync(`${D}/${n}/turn-1x.png`) ? cells(await load(`${D}/${n}/turn-1x.png`), W) : [];
  if (SAB) { walk = walk.map((f) => scale12(f, W, H)); turn = turn.map((f) => scale12(f, W, H)); }
  const avg = (a: number[]) => (a.length ? a.reduce((s, v) => s + v, 0) / a.length : 0);
  const wf = avg(walk.map((f) => foreign(f, pal))), wd = avg(walk.map((f) => doubled(f, W, H)));
  let jump = 0, jy = -1; for (const f of walk) rowChange(f, W, H).forEach((v, y) => { const d = v - bRows[y]; if (d > jump) { jump = d; jy = y; } });
  const tfs = turn.slice(1).map((f) => foreign(f, pal)), td = avg(turn.slice(1).map((f) => doubled(f, W, H)));
  const t0 = turn.length ? foreign(turn[0], pal) : 0;
  console.log(`${n.padEnd(10)} | ${pct(bd)}      | ${pct(wf)}    ${pct(wd)}  ${pct(jump)}(${String(jy).padStart(2)})      | ${tfs.map(pct).join("/")}${t0 > 0 ? ` (정면 ${pct(t0)}!)` : ""}  ${pct(td)}`);
  Object.assign(sum, { wf: sum.wf + wf, wd: sum.wd + wd, tf: sum.tf + avg(tfs), td: sum.td + td, bd: sum.bd + bd, n: sum.n + 1 });
}
const k = sum.n || 1;
console.log(`\n평균: 기본 두줄 ${pct(sum.bd / k)} · 걷기 남의색 ${pct(sum.wf / k)} 두줄 ${pct(sum.wd / k)} · 4방향 남의색 ${pct(sum.tf / k)} 두줄 ${pct(sum.td / k)}`);
