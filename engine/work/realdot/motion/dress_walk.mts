// 11-28 옷 입힌 그림 → 마네킹 부위에 붙여 같은 걷기 자세로(돈 0).
//   npx tsx engine/work/realdot/motion/dress_walk.mts [입힌 그림=mannequin/dress-1x.png] [이름=knight]
// 칸마다 가장 가까운 마네킹 부위(8방향 거리)를 붙인다 — 마네킹 밖으로 나온 칼·방패도 가장 가까운 손·팔에 붙는다.
// 그리는 차례 = 마네킹과 같다(뒤 다리 → 다리 → 몸 → 팔 → 머리). 부위가 벌어져 생긴 빈칸은 같은 부위 위쪽 칸으로 메운다(1칸까지).
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const { gifOf } = await import("../../../../src/lib/pixel/frames");
const D = "C:/Users/az518/Desktop/두근도트-스레드/mannequin";
const src = process.argv[2] ?? `${D}/dress-1x.png`, name = process.argv[3] ?? "knight";
const M = JSON.parse(readFileSync(`${D}/parts.json`, "utf8")) as { W: number; H: number; parts: { name: string; z: number; cells: number[] }[]; poses: { pose: Record<string, [number, number]>; back: string | null }[] };
const { W, H } = M;
const img = await sharp(src).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const dress = img.data;
// 마네킹 칸 → 부위 번호, 그다음 다중 출발 BFS 로 모든 칸에 가장 가까운 부위
const label = new Int16Array(W * H).fill(-1);
M.parts.forEach((p, i) => { for (const k of p.cells) label[k] = i; });
const near = Int16Array.from(label); const q: number[] = [];
for (let k = 0; k < W * H; k++) if (near[k] >= 0) q.push(k);
for (let h = 0; h < q.length; h++) { const k = q[h], x = k % W, y = (k / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const r = Y * W + X; if (near[r] < 0) { near[r] = near[k]; q.push(r); } } }
// 11-28 사장님 "방패가 실룩샐룩" — 방패 칸이 손·아래팔·위팔·몸통 넷에 나뉘어 붙어 부위마다 달리 움직였다.
// → **단단한 장비는 한 덩어리로**: 마네킹(1칸 넓힌) 밖으로 나온 칸 덩어리(6칸 이상)를 씨앗으로, 씨앗 색과 같은 색인 이웃 칸을
//    씨앗 상자 ±3칸 안에서 넓혀 한 물건으로 묶고, 물건 전체를 가장 많이 닿은 부위 **하나**에 붙인다.
const manMask = new Uint8Array(W * H); for (const p of M.parts) for (const k of p.cells) manMask[k] = 1;
const dil = new Uint8Array(W * H); for (let k = 0; k < W * H; k++) if (manMask[k]) { const x = k % W, y = (k / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) dil[Y * W + X] = 1; } }
const col = (k: number) => (dress[k * 4] << 16) | (dress[k * 4 + 1] << 8) | dress[k * 4 + 2];
const seen = new Uint8Array(W * H); const items: { cells: number[]; anchor: string }[] = [];
for (let s = 0; s < W * H; s++) {
  if (seen[s] || !dress[s * 4 + 3] || dil[s]) continue;
  const seed: number[] = [s]; seen[s] = 1;
  for (let h = 0; h < seed.length; h++) { const k = seed[h], x = k % W, y = (k / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const r = Y * W + X; if (!seen[r] && dress[r * 4 + 3] && !dil[r]) { seen[r] = 1; seed.push(r); } } }
  if (seed.length < 6) continue;
  const pal = new Set(seed.map(col));
  let x0 = W, x1 = -1, y0 = H, y1 = -1; for (const k of seed) { const x = k % W, y = (k / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const cells = [...seed], inItem = new Set(cells);
  for (let h = 0; h < cells.length; h++) { const k = cells[h], x = k % W, y = (k / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < x0 - 3 || X > x1 + 3 || Y < y0 - 3 || Y > y1 + 3 || X < 0 || Y < 0 || X >= W || Y >= H) continue; const r = Y * W + X; if (!inItem.has(r) && dress[r * 4 + 3] && pal.has(col(r))) { inItem.add(r); cells.push(r); } } }
  // 붙을 부위: 물건이 마네킹 칸을 덮는 곳의 부위 중 가장 많은 것(팔·손 우선), 없으면 가장 가까운 부위
  const vote = new Map<number, number>(); for (const k of cells) if (manMask[k]) vote.set(label[k], (vote.get(label[k]) ?? 0) + 1);
  const limb = [...vote].filter(([i]) => /Arm|hand/.test(M.parts[i].name)).sort((a, b) => b[1] - a[1])[0] ?? [...vote].sort((a, b) => b[1] - a[1])[0];
  const anchor = limb ? limb[0] : near[seed[0]];
  for (const k of cells) near[k] = anchor;
  items.push({ cells, anchor: M.parts[anchor].name });
}
// 둘째 판: 방패가 위팔(35칸)·아래팔(60칸) 두 물건으로 갈렸다 → 서로 닿는 물건은 하나로 합치고, 붙을 부위는 큰 쪽 것
for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) {
  const A = new Set(items[i].cells);
  const touch = items[j].cells.some((k) => { const x = k % W, y = (k / W) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (A.has((y + dy) * W + x + dx)) return true; return false; }); // 2칸 안이면 같은 물건(팔 선이 사이에 끼어 1칸 떨어진다)
  if (!touch) continue;
  const big = items[i].cells.length >= items[j].cells.length ? items[i] : items[j], idx = M.parts.findIndex((p) => p.name === big.anchor);
  items[i] = { cells: [...items[i].cells, ...items[j].cells], anchor: big.anchor };
  for (const k of items[i].cells) near[k] = idx;
  items.splice(j, 1); j = i;
}
console.log(`단단한 장비 ${items.length}개: ${items.map((it) => `${it.cells.length}칸→${it.anchor}`).join(" · ")}`);
const counts = new Map<string, number>();
for (let k = 0; k < W * H; k++) if (dress[k * 4 + 3]) { const n = M.parts[near[k]].name; counts.set(n, (counts.get(n) ?? 0) + 1); }
const frames: Buffer[] = [];
for (const { pose, back } of M.poses) {
  const o = Buffer.alloc(W * H * 4);
  const order = M.parts.map((p, i) => ({ p, i })).sort((a, b) => (a.p.z - b.p.z) || ((back && a.p.name.endsWith(back) ? -1 : 0) - (back && b.p.name.endsWith(back) ? -1 : 0)));
  for (const { p, i } of order) {
    const [dx, dy] = pose[p.name] ?? [0, 0];
    for (let k = 0; k < W * H; k++) {
      if (near[k] !== i || !dress[k * 4 + 3]) continue;
      const x = (k % W) + dx, y = ((k / W) | 0) + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue;
      dress.copy(o, (y * W + x) * 4, k * 4, k * 4 + 4);
      // 아래로 내려간 부위(dy>0)는 원래 자리 위 칸이 비면 메운다(허리·무릎이 벌어지지 않게)
      if (dy > 0 && y - 1 >= 0 && !o[((y - 1) * W + x) * 4 + 3]) dress.copy(o, ((y - 1) * W + x) * 4, k * 4, k * 4 + 4);
    }
  }
  frames.push(o);
}
await sharp({ create: { width: W * 8, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(frames.map((input, i) => ({ input, raw: { width: W, height: H, channels: 4 as const }, left: i * W, top: 0 }))).png().toFile(`${D}/${name}-walk-1x.png`);
writeFileSync(`${D}/${name}-walk.gif`, await gifOf(frames, { frames: [], cellW: W, cellH: H, bg: null, how: "grid" } as never, { scale: 6, ms: 120 }));
console.log(`${name}: 부위별 칸 ${[...counts].map(([k, v]) => `${k} ${v}`).join(" · ")}`);
