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
