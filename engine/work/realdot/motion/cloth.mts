// 11-28 옷 입힌 서기 그림 → 모션캡처 뼈를 따라 옷 칸을 옮긴다(돈 0).
//   npx tsx engine/work/realdot/motion/cloth.mts <이름=mocap-knight> [뷰=front,right]
// ① 서기 장(관절표 N번째)에서 옷 칸마다 가장 가까운 뼈 마디(캡슐 거리) ② 걷기 장마다 **거꾸로 찾기**: 그릴 칸 p 에서 가까운 뼈부터(깊이 순)
//    그 뼈 기준 좌표(뼈 방향 u·수직 d)를 서기 뼈로 되돌려 옷 칸을 가져온다 — 그 칸이 그 뼈 것이면 칠한다. 앞으로 뿌리는 방식과 달리 구멍이 안 난다.
//    뼈가 짧아 보이면(카메라 쪽으로 뻗음) u 는 길이 비율로 줄인다.
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
const { gifOf } = await import("../../../../src/lib/pixel/frames");
const D = "C:/Users/az518/Desktop/두근도트-스레드/mannequin", MO = `${D}/mocap`;
const name = process.argv[2] ?? "mocap-knight", views = (process.argv[3] ?? "front,right").split(",");
// 넷째 인자 = 장비 층 이름(equip_layer.mts 결과 <이름>-layer-<뷰>.png/json). 주면 옷 그림 안 "단단한 장비" 짐작은 끈다 — 장비는 층으로 따로.
const EQUIP = process.argv[4];
const JS = JSON.parse(readFileSync(`${MO}/joints.json`, "utf8")) as { W: number; H: number; N: number; J2: Record<string, Record<string, [number, number, number]>[]> };
const { W, H, N } = JS;
type Seg = { a: string; b: string; r: number };
const SEGS: Seg[] = [
  { a: "lhipjoint", b: "lfemur", r: 2.9 }, { a: "lfemur", b: "ltibia", r: 2.3 }, { a: "ltibia", b: "lfoot", r: 1.8 },
  { a: "rhipjoint", b: "rfemur", r: 2.9 }, { a: "rfemur", b: "rtibia", r: 2.3 }, { a: "rtibia", b: "rfoot", r: 1.8 },
  { a: "hipC", b: "lowerneck", r: 5.4 }, { a: "lhipjoint", b: "rhipjoint", r: 3.6 },
  { a: "lclavicle", b: "lhumerus", r: 2.1 }, { a: "lhumerus", b: "lradius", r: 1.8 }, { a: "lradius", b: "lhand", r: 1.9 },
  { a: "rclavicle", b: "rhumerus", r: 2.1 }, { a: "rhumerus", b: "rradius", r: 1.8 }, { a: "rradius", b: "rhand", r: 1.9 },
  { a: "upperneck", b: "head", r: 5.3 },
];
const jt = (j: Record<string, [number, number, number]>, k: string): [number, number, number] => k === "hipC" ? [(j.lhipjoint[0] + j.rhipjoint[0]) / 2, (j.lhipjoint[1] + j.rhipjoint[1]) / 2, (j.lhipjoint[2] + j.rhipjoint[2]) / 2] : j[k];
const segDist = (px: number, py: number, A: number[], B: number[]) => { const dx = B[0] - A[0], dy = B[1] - A[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - A[0]) * dx + (py - A[1]) * dy) / L)); return Math.hypot(px - (A[0] + t * dx), py - (A[1] + t * dy)); };
for (const view of views) {
  const img = await sharp(`${D}/${name}-${view}-1x.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const cloth = img.data, base = JS.J2[view][N];
  // 머리 마디: 그릴 때 머리는 목 위 5.4칸 원 — 뼈를 목→(목 위 10.8칸)으로 둔다
  const headFix = (j: Record<string, [number, number, number]>) => ({ ...j, head: [j.upperneck[0] + (j.head[0] - j.upperneck[0]) * 0.5, j.upperneck[1] - 10.8, j.upperneck[2]] as [number, number, number] });
  const B0 = headFix(base);
  const owner = new Int16Array(W * H).fill(-1);
  for (let k = 0; k < W * H; k++) {
    if (!cloth[k * 4 + 3]) continue; const px = (k % W) + 0.5, py = ((k / W) | 0) + 0.5;
    let best = -1, bd = Infinity, bz = Infinity;
    SEGS.forEach((s, i) => { const A = jt(B0, s.a), B = jt(B0, s.b), d = segDist(px, py, A, B) - s.r, z = (A[2] + B[2]) / 2; if (d < bd - 0.5 || (Math.abs(d - bd) <= 0.5 && z < bz)) { bd = d; best = i; bz = z; } });
    // 11-28 사장님 "옆모습 팔이 안 움직이네": 옆모습 서기는 팔이 몸통 위에 겹쳐 있어 '가장 가까운 뼈'로 고르면 굵은 몸통이 팔 칸을 다 가져갔다 → 팔이 몸통과 같이 붙어 다녔다.
    // → 마네킹을 그릴 때처럼 **깊이 순**: 칸이 들어가는 캡슐(반지름 +0.6) 가운데 카메라에 가장 가까운 뼈. 어느 캡슐에도 안 들면 위 규칙(가까운 뼈).
    { let zb = Infinity, bi = -1; SEGS.forEach((s, i) => { const A = jt(B0, s.a), B = jt(B0, s.b), z = (A[2] + B[2]) / 2; if (segDist(px, py, A, B) <= s.r + 0.6 && z < zb) { zb = z; bi = i; } }); if (bi >= 0) best = bi; }
    owner[k] = best;
  }
  // ── 단단한 장비(칼·방패): 마네킹(서기, 1칸 넓힌) 밖 칸 덩어리 → 같은 색 이웃으로 넓혀 한 물건 → 팔·손 뼈 하나에(dress_walk 와 같은 규칙)
  const st = await sharp(`${MO}/stand-${view}.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const man = new Uint8Array(W * H), dil = new Uint8Array(W * H);
  for (let k = 0; k < W * H; k++) if (st.data[k * 4 + 3]) man[k] = 1;
  for (let k = 0; k < W * H; k++) if (man[k]) { const x = k % W, y = (k / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < W && Y < H) dil[Y * W + X] = 1; } }
  const col = (k: number) => (cloth[k * 4] << 16) | (cloth[k * 4 + 1] << 8) | cloth[k * 4 + 2];
  const seen = new Uint8Array(W * H); let items: number[][] = [];
  for (let s0 = 0; s0 < W * H; s0++) {
    if (seen[s0] || !cloth[s0 * 4 + 3] || dil[s0]) continue;
    const seed = [s0]; seen[s0] = 1;
    for (let h = 0; h < seed.length; h++) { const k = seed[h], x = k % W, y = (k / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const r = Y * W + X; if (!seen[r] && cloth[r * 4 + 3] && !dil[r]) { seen[r] = 1; seed.push(r); } } }
    if (seed.length < 6) continue;
    const pal = new Set(seed.map(col)); let x0 = W, x1 = -1, y0 = H, y1 = -1; for (const k of seed) { const x = k % W, y = (k / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const cells = [...seed], inI = new Set(cells);
    for (let h = 0; h < cells.length; h++) { const k = cells[h], x = k % W, y = (k / W) | 0; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < x0 - 3 || X > x1 + 3 || Y < y0 - 3 || Y > y1 + 3 || X < 0 || Y < 0 || X >= W || Y >= H) continue; const r = Y * W + X; if (!inI.has(r) && cloth[r * 4 + 3] && pal.has(col(r))) { inI.add(r); cells.push(r); } } }
    // 넷째 판: 방패 속(어두운 회색)은 마네킹 몸 위라 씨앗도 아니고 씨앗 색도 아니었다 → 몸에 남아 방패만 움직이니 속이 비었다.
    // → 물건 테두리가 **둘러싼 칸**(상자 가장자리에서 물건 칸을 안 밟고 닿을 수 없는 칸)도 물건에 넣는다.
    { const bx0 = Math.max(0, x0 - 1), bx1 = Math.min(W - 1, x1 + 1), by0 = Math.max(0, y0 - 1), by1 = Math.min(H - 1, y1 + 1), bw = bx1 - bx0 + 1;
      const out = new Uint8Array(bw * (by1 - by0 + 1)), st2: number[] = [];
      const at = (x: number, y: number) => (y - by0) * bw + (x - bx0);
      for (let x = bx0; x <= bx1; x++) for (const y of [by0, by1]) if (!inI.has(y * W + x)) { out[at(x, y)] = 1; st2.push(x, y); }
      for (let y = by0; y <= by1; y++) for (const x of [bx0, bx1]) if (!inI.has(y * W + x) && !out[at(x, y)]) { out[at(x, y)] = 1; st2.push(x, y); }
      while (st2.length) { const y = st2.pop()!, x = st2.pop()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < bx0 || X > bx1 || Y < by0 || Y > by1 || out[at(X, Y)] || inI.has(Y * W + X)) continue; out[at(X, Y)] = 1; st2.push(X, Y); } }
      for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { const k = y * W + x; if (!out[at(x, y)] && !inI.has(k) && cloth[k * 4 + 3]) { inI.add(k); cells.push(k); } } }
    items.push(cells);
  }
  for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) { const A = new Set(items[i]); if (items[j].some((k) => { const x = k % W, y = (k / W) | 0; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (A.has((y + dy) * W + x + dx)) return true; return false; })) { items[i] = [...items[i], ...items[j]]; items.splice(j, 1); j = i; } }
  const ARMS = new Set(SEGS.map((s, i) => (/humerus|radius|hand/.test(s.b) ? i : -1)).filter((i) => i >= 0));
  const rigid = new Set<number>(), rigidSeg = new Set<number>();
  if (EQUIP) items = [];
  for (const cells of items) {
    const vote = new Map<number, number>(); for (const k of cells) if (owner[k] >= 0 && ARMS.has(owner[k])) vote.set(owner[k], (vote.get(owner[k]) ?? 0) + 1);
    const top = [...vote].sort((a, b) => b[1] - a[1])[0]; if (!top) continue;
    // 셋째 판: 방패가 어깨(짧은 쇄골 마디)에 붙어 아래쪽이 찾는 범위를 벗어나 속이 비었다 → 그 팔의 **아래팔**(radius→hand)에 붙인다
    const side = SEGS[top[0]].b[0], fore = SEGS.findIndex((s2) => s2.a === `${side}radius` && s2.b === `${side}hand`);
    for (const k of cells) { owner[k] = fore >= 0 ? fore : top[0]; rigid.add(k); }
    if (fore >= 0) rigidSeg.add(fore);
  }
  console.log(`  ${view}: 단단한 장비 ${items.length}개(${items.map((c) => c.length).join("/")}칸)`);
  // 옆모습 서기는 두 다리·두 팔이 겹쳐 뒤쪽 것엔 옷 칸이 없다 → **짝(L↔R) 뼈 칸도 빌려 쓴다**(뒤쪽이면 조금 어둡게)
  const twin = SEGS.map((s) => SEGS.findIndex((t) => t.a === (s.a.startsWith("l") ? "r" + s.a.slice(1) : s.a.startsWith("r") ? "l" + s.a.slice(1) : "") && t.b === (s.b.startsWith("l") ? "r" + s.b.slice(1) : s.b.startsWith("r") ? "l" + s.b.slice(1) : "")));
  const SIDE = view === "right" || view === "left";
  const EQ = EQUIP ? { ...(JSON.parse(readFileSync(`${D}/${EQUIP}-layer-${view}.json`, "utf8")) as { items: { cells: number; bone: string }[]; owner: number[] }), img: (await sharp(`${D}/${EQUIP}-layer-${view}.png`).ensureAlpha().raw().toBuffer()) } : null;
  // 확인용: 서기 장의 칸 주인 그림(뼈마다 색)
  { const o = Buffer.alloc(W * H * 4); for (let k = 0; k < W * H; k++) if (owner[k] >= 0) { const h = (owner[k] * 67) % 360, c = [Math.round(128 + 120 * Math.cos(h * Math.PI / 180)), Math.round(128 + 120 * Math.cos((h - 120) * Math.PI / 180)), Math.round(128 + 120 * Math.cos((h + 120) * Math.PI / 180))]; o[k * 4] = c[0]; o[k * 4 + 1] = c[1]; o[k * 4 + 2] = c[2]; o[k * 4 + 3] = rigid.has(k) ? 255 : 170; } mkdirSync(`${MO}/${name}`, { recursive: true }); await sharp(o, { raw: { width: W, height: H, channels: 4 } }).resize(384, 384, { kernel: "nearest" }).png().toFile(`${MO}/${name}/owner-${view}.png`); }
  const frames: Buffer[] = [], bladeCells: number[][] = [];
  for (let f = 0; f <= N; f++) { // f = N(서기)는 자 점검: 옷 그림이 그대로 나와야 한다
    const J = headFix(JS.J2[view][f]), o = Buffer.alloc(W * H * 4), paint = new Int16Array(W * H).fill(-1);
    const order = SEGS.map((s, i) => ({ i, z: (jt(J, s.a)[2] + jt(J, s.b)[2]) / 2 })).sort((a, b) => a.z - b.z); // 가까운 것 먼저
    for (let k = 0; k < W * H; k++) {
      const px = (k % W) + 0.5, py = ((k / W) | 0) + 0.5;
      for (const { i } of order) {
        const s = SEGS[i], A1 = jt(J, s.a), B1 = jt(J, s.b), A0 = jt(B0, s.a), Bz = jt(B0, s.b);
        if (!rigidSeg.has(i) && segDist(px, py, A1, B1) > s.r + (ARMS.has(i) ? 12 : 3)) continue; // 장비 든 아래팔은 범위 없음, 팔은 넓게, 나머지는 몸 가까이만
        const d1x = B1[0] - A1[0], d1y = B1[1] - A1[1], L1 = Math.hypot(d1x, d1y) || 1e-6, d0x = Bz[0] - A0[0], d0y = Bz[1] - A0[1], L0 = Math.hypot(d0x, d0y) || 1e-6;
        const ux = d1x / L1, uy = d1y / L1, u = (px - A1[0]) * ux + (py - A1[1]) * uy, v = -(px - A1[0]) * uy + (py - A1[1]) * ux;
        const ratio = rigidSeg.has(i) ? 1 : L0 / Math.max(L1, L0 * 0.3), u0 = u * ratio, vx = d0x / L0, vy = d0y / L0; // 장비 든 마디는 늘이지 않는다(단단한 물체)
        const qx = Math.floor(A0[0] + u0 * vx - v * vy), qy = Math.floor(A0[1] + u0 * vy + v * vx);
        if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
        const q = qy * W + qx; const own = owner[q] === i, borrow = !own && SIDE && twin[i] >= 0 && owner[q] === twin[i] && !rigid.has(q); // 빌리기는 옆모습만(앞모습에선 다리가 넷으로 보였다)
        if (!own && !borrow) continue;
        cloth.copy(o, k * 4, q * 4, q * 4 + 4);
        paint[k] = i;
        if (borrow) for (let c = 0; c < 3; c++) o[k * 4 + c] = Math.round(o[k * 4 + c] * 0.78); // 빌린 칸 = 뒤쪽 팔다리 → 어둡게
        break;
      }
    }
    // 11-28 "옆모습 팔이 안 움직이네": 팔과 몸통이 같은 회색이라 팔이 움직여도 안 보였다 → **몸통보다 앞에 있는 팔** 둘레의 몸통 칸을 어둡게(1칸 테두리)
    if (f < N) { const tz2 = (jt(J, "hipC")[2] + jt(J, "lowerneck")[2]) / 2, dark = new Uint8Array(W * H);
      for (let k = 0; k < W * H; k++) { const i = paint[k]; if (i < 0 || !ARMS.has(i)) continue; const s = SEGS[i]; if ((jt(J, s.a)[2] + jt(J, s.b)[2]) / 2 >= tz2) continue; const x = k % W, y = (k / W) | 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const r = Y * W + X; if (paint[r] >= 0 && !ARMS.has(paint[r])) dark[r] = 1; } }
      for (let k = 0; k < W * H; k++) if (dark[k]) for (let c = 0; c < 3; c++) o[k * 4 + c] = Math.round(o[k * 4 + c] * 0.55); }
    // 장비 층: 덩어리마다 붙은 아래팔 하나를 따라 단단하게(늘이지 않음). 그 팔이 몸통보다 가까우면 위에, 멀면 빈칸에만.
    if (EQ) {
      const tz = (jt(J, "hipC")[2] + jt(J, "lowerneck")[2]) / 2;
      for (const [n, it] of EQ.items.entries()) {
        const [ba, bb] = it.bone.split(">"), A1 = jt(J, ba), B1 = jt(J, bb), A0 = jt(B0, ba), Bz = jt(B0, bb), front = (it as { front?: boolean }).front ?? (A1[2] + B1[2]) / 2 < tz + 2; // 11-28: 앞/뒤는 층을 만들 때 서기 그림에서 한 번 정한다(장마다 정하니 왼쪽 방패가 몸 뒤로 넘어갔다) // 방패는 팔 바깥에 찬다 — 팔이 몸통보다 2칸 넘게 멀 때만 뒤로(앞모습에서 속이 가려져 비어 보였다)
        const d1x = B1[0] - A1[0], d1y = B1[1] - A1[1], L1 = Math.hypot(d1x, d1y) || 1e-6, d0x = Bz[0] - A0[0], d0y = Bz[1] - A0[1], L0 = Math.hypot(d0x, d0y) || 1e-6;
        // 11-28 "방패가 너무 흔들린다": 방패는 팔에 고정해 들고 있다 → **돌리지 않고 손 자리만 따라간다**. 칼은 손 회전을 절반만.
        const kind = (it as { kind?: string }).kind ?? "blade", a0 = Math.atan2(d0y, d0x), a1 = Math.atan2(d1y, d1x);
        let da = a1 - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
        const rot = kind === "shield" ? 0 : 0.5 * da, cr = Math.cos(rot), sr = Math.sin(rot);
        // 11-28 사장님 "방패가 붕 떠 있는데 팔 위치가 아님 · 칼도": 손끝을 기준으로 AI 가 그린 자리(손에서 6~8칸 떨어짐)를 그대로 옮겨 팔에서 떨어졌다.
        // → **방패는 가운데를 아래팔 위에**(서기에서 가운데가 아래팔 어디쯤인지 t 를 재서 장마다 그 자리로) · **칼은 자루(손에 가장 가까운 칸)를 손에** 꽂는다.
        const cells: number[] = []; EQ.owner.forEach((o2, k2) => { if (o2 === n && EQ.img[k2 * 4 + 3]) cells.push(k2); });
        let anc0: number[], anc1: number[];
        if (kind === "shield") { let cx = 0, cy = 0; for (const k2 of cells) { cx += (k2 % W) + 0.5; cy += ((k2 / W) | 0) + 0.5; } cx /= cells.length || 1; cy /= cells.length || 1;
          const t = Math.max(0.15, Math.min(0.85, ((cx - A0[0]) * d0x + (cy - A0[1]) * d0y) / (L0 * L0))); anc0 = [cx, cy]; anc1 = [A1[0] + t * d1x, A1[1] + t * d1y]; }
        else { let bk = cells[0] ?? 0, bd = Infinity; for (const k2 of cells) { const dd = Math.hypot((k2 % W) + 0.5 - Bz[0], ((k2 / W) | 0) + 0.5 - Bz[1]); if (dd < bd) { bd = dd; bk = k2; } } anc0 = [(bk % W) + 0.5, ((bk / W) | 0) + 0.5]; anc1 = [B1[0], B1[1]]; }
        for (let k = 0; k < W * H; k++) {
          const ex = (k % W) + 0.5 - anc1[0], ey = ((k / W) | 0) + 0.5 - anc1[1];
          const qx = Math.floor(anc0[0] + ex * cr + ey * sr), qy = Math.floor(anc0[1] - ex * sr + ey * cr); if (qx < 0 || qy < 0 || qx >= W || qy >= H) continue;
          const q = qy * W + qx; if (EQ.owner[q] !== n || !EQ.img[q * 4 + 3]) continue;
          if (kind === "blade" && f < N) (bladeCells[f] ??= []).push(k); // 칼 자(blade_ruler.mts)용: 가려지기 전 칼 칸
          if (!front && o[k * 4 + 3]) continue;
          EQ.img.copy(o, k * 4, q * 4, q * 4 + 4);
        }
      }
    }
    if (f === N) { let same = 0, tot = 0; for (let k = 0; k < W * H; k++) if (cloth[k * 4 + 3]) { tot++; if (o[k * 4 + 3] && o[k * 4] === cloth[k * 4] && o[k * 4 + 1] === cloth[k * 4 + 1]) same++; } console.log(`  ${view} 자 점검(서기 → 서기): 옷 칸 ${tot} 중 그대로 ${same} (${(100 * same / tot).toFixed(1)}%)`); break; }
    frames.push(o);
  }
  const OD = `${MO}/${name}${EQUIP ? `+${EQUIP}` : ""}`; mkdirSync(OD, { recursive: true });
  await sharp({ create: { width: W * N, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(frames.map((input, i) => ({ input, raw: { width: W, height: H, channels: 4 as const }, left: i * W, top: 0 }))).png().toFile(`${OD}/walk-${view}-1x.png`);
  if (EQ) writeFileSync(`${OD}/blade-${view}.json`, JSON.stringify({ W, frames: bladeCells }));
  writeFileSync(`${OD}/walk-${view}.gif`, await gifOf(frames, { frames: [], cellW: W, cellH: H, bg: null, how: "grid" } as never, { scale: 6, ms: 110 }));
  const cnt = new Map<number, number>(); for (const v of owner) if (v >= 0) cnt.set(v, (cnt.get(v) ?? 0) + 1);
  console.log(`${view}: 옷 칸 ${[...cnt].reduce((s, [, c]) => s + c, 0)} → 뼈 ${cnt.size}개`);
}
