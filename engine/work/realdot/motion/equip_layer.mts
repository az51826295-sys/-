// 11-28 장비 층 떼어 내기 — (갑옷+장비) − (갑옷만) = 장비(돈 0).
//   npx tsx engine/work/realdot/motion/equip_layer.mts <갑옷 이름=mk-armor> <장비 이름=mk-equip> [뷰=front,right]
// ① 장비 그림을 갑옷 그림에 ±4칸 밀어 보며 같은 색이 가장 많은 자리로 맞춘다(아래 끝 맞추기는 칼끝이 발보다 내려가면 틀어진다)
// ② 갑옷 칸이 없거나 색 거리 > 40 인 칸 = 장비 후보 → 4칸 이하 부스러기 지움 → 덩어리가 둘러싼 칸도 채움
// ③ 덩어리마다 가장 가까운 아래팔(radius→hand) — 결과 <장비>-layer-<뷰>.png · <장비>-layer-<뷰>.json(덩어리 → 뼈)
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const D = "C:/Users/az518/Desktop/두근도트-스레드/mannequin", MO = `${D}/mocap`;
const armorName = process.argv[2] ?? "mk-armor", equipName = process.argv[3] ?? "mk-equip", views = (process.argv[4] ?? "front,right").split(",");
// --mirror=right:left → 오른쪽 장비 층을 왼쪽 층의 거울상으로 만든다(오른쪽 AI 그림은 갑옷 색까지 바꿔 같은 색 35칸만 맞았다 — 떼어 낼 수 없다)
const MIRROR: Record<string, string> = Object.fromEntries((process.argv.find((a) => a.startsWith("--mirror="))?.slice(9) ?? "").split(",").filter(Boolean).map((p) => p.split(":")));
const JS = JSON.parse(readFileSync(`${MO}/joints.json`, "utf8")) as { W: number; H: number; N: number; J2: Record<string, Record<string, [number, number, number]>[]> };
const { W, H, N } = JS;
for (const view of views) {
  if (MIRROR[view]) { // 같은 뼈(칼=l·방패=r)의 손을 기준으로 x 만 뒤집어 옮긴다. 앞/뒤는 그 손이 몸통보다 가까운지로(옆모습은 한쪽 손이 늘 가깝다)
    const src = MIRROR[view], SJ = JS.J2[src][N], TJ = JS.J2[view][N], meta0 = JSON.parse(readFileSync(`${D}/${equipName}-layer-${src}.json`, "utf8")) as { items: { cells: number; bone: string; kind: string }[]; owner: number[] };
    const SI = await sharp(`${D}/${equipName}-layer-${src}.png`).ensureAlpha().raw().toBuffer(), layer = Buffer.alloc(W * H * 4), owner: number[] = Array(W * H).fill(-1);
    const tz = (TJ.lhipjoint[2] + TJ.rhipjoint[2]) / 4 + TJ.lowerneck[2] / 2;
    const items = meta0.items.map((it, n) => { const side = it.bone[0], sh = SJ[`${side}hand`], th = TJ[`${side}hand`]; let c = 0;
      meta0.owner.forEach((o, k) => { if (o !== n) return; const x = Math.round(th[0] - ((k % W) + 0.5 - sh[0]) - 0.5), y = Math.round(((k / W) | 0) + th[1] - sh[1]); if (x < 0 || y < 0 || x >= W || y >= H) return; SI.copy(layer, (y * W + x) * 4, k * 4, k * 4 + 4); owner[y * W + x] = n; c++; });
      return { cells: c, bone: it.bone, kind: it.kind, front: th[2] < tz }; });
    await sharp(layer, { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${D}/${equipName}-layer-${view}.png`);
    writeFileSync(`${D}/${equipName}-layer-${view}.json`, JSON.stringify({ mirrorOf: src, items, owner }));
    console.log(`${view}: ${src} 층 거울상 · ${items.map((m) => `${m.kind} ${m.cells}칸→${m.bone}${m.front ? " 앞" : " 뒤"}`).join(" · ")}`);
    continue;
  }
  const A = (await sharp(`${D}/${armorName}-${view}-1x.png`).ensureAlpha().raw().toBuffer()), E0 = (await sharp(`${D}/${equipName}-${view}-1x.png`).ensureAlpha().raw().toBuffer());
  const at = (b: Buffer, x: number, y: number) => (x < 0 || y < 0 || x >= W || y >= H ? -1 : b[(y * W + x) * 4 + 3] ? (y * W + x) * 4 : -1);
  let best = { dx: 0, dy: 0, m: -1 };
  for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { let m = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = at(A, x, y), j = at(E0, x - dx, y - dy); if (i >= 0 && j >= 0 && Math.abs(A[i] - E0[j]) + Math.abs(A[i + 1] - E0[j + 1]) + Math.abs(A[i + 2] - E0[j + 2]) < 24) m++; } if (m > best.m) best = { dx, dy, m }; }
  const E = Buffer.alloc(W * H * 4); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const j = at(E0, x - best.dx, y - best.dy); if (j >= 0) E0.copy(E, (y * W + x) * 4, j, j + 4); }
  const cand = new Uint8Array(W * H);
  // 11-28: 옆모습 장비 그림은 AI 가 갑옷 색까지 바꿔 차이에 몸이 섞였다 → **장비가 있을 수 있는 곳(손 근처)만** 본다
  const J0 = JS.J2[view][N], SIDEV = view === "left" || view === "right";
  const sd = (px: number, py: number, a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)); return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy)); };
  const nearHand = (px: number, py: number) => ["l", "r"].some((sd2) => { const el = J0[`${sd2}humerus`], wr = J0[`${sd2}radius`], hd = J0[`${sd2}hand`]; const R = SIDEV ? 7 : 10; if (sd(px, py, el, wr) <= R || sd(px, py, wr, hd) <= R) return true; /* 옆모습은 팔이 몸 옆에 붙어 10칸이면 몸통 절반이 들어온다 */ const dx = hd[0] - el[0], dy = hd[1] - el[1], L = Math.hypot(dx, dy) || 1; /* 11-28: 칼은 팔 방향이 아니라 **곧장 아래로** 늘어진다 — 팔 방향 26칸만 보니 뒤모습 칼 끝이 매번 잘려 22·25·14칸으로 쟀다(그림은 발목까지였다) */ return sd(px, py, hd, [hd[0] + (dx / L) * 32, hd[1] + (dy / L) * 32]) <= 4 || sd(px, py, hd, [hd[0], hd[1] + 32]) <= 3; });
  for (let k = 0; k < W * H; k++) { if (!E[k * 4 + 3] || !nearHand((k % W) + 0.5, ((k / W) | 0) + 0.5)) continue; const i = k * 4; if (!A[i + 3]) { cand[k] = 1; continue; } const d = Math.abs(A[i] - E[i]) + Math.abs(A[i + 1] - E[i + 1]) + Math.abs(A[i + 2] - E[i + 2]); if (d > (SIDEV ? 90 : 40)) cand[k] = 1; } // 옆모습은 AI 가 갑옷 밝기를 살짝 바꿔서 문턱을 높인다
  // 덩어리(8방향)
  const comp = new Int16Array(W * H).fill(-1), comps: number[][] = [];
  for (let s = 0; s < W * H; s++) { if (!cand[s] || comp[s] >= 0) continue; const id = comps.length, L = [s]; comp[s] = id; for (let h = 0; h < L.length; h++) { const k = L[h], x = k % W, y = (k / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = x + dx, Y = y + dy; if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const r = Y * W + X; if (cand[r] && comp[r] < 0) { comp[r] = id; L.push(r); } } } comps.push(L); }
  const keep = comps.filter((c) => c.length > 4);
  // 둘러싼 칸 채우기(덩어리마다 상자 안에서 바깥과 안 이어진 칸)
  const items = keep.map((c) => {
    const S = new Set(c); let x0 = W, x1 = -1, y0 = H, y1 = -1; for (const k of c) { const x = k % W, y = (k / W) | 0; x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const bx0 = Math.max(0, x0 - 1), bx1 = Math.min(W - 1, x1 + 1), by0 = Math.max(0, y0 - 1), by1 = Math.min(H - 1, y1 + 1), bw = bx1 - bx0 + 1, out = new Uint8Array(bw * (by1 - by0 + 1)), st: number[] = [];
    const ix = (x: number, y: number) => (y - by0) * bw + (x - bx0);
    for (let x = bx0; x <= bx1; x++) for (const y of [by0, by1]) if (!S.has(y * W + x) && !out[ix(x, y)]) { out[ix(x, y)] = 1; st.push(x, y); }
    for (let y = by0; y <= by1; y++) for (const x of [bx0, bx1]) if (!S.has(y * W + x) && !out[ix(x, y)]) { out[ix(x, y)] = 1; st.push(x, y); }
    while (st.length) { const y = st.pop()!, x = st.pop()!; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy; if (X < bx0 || X > bx1 || Y < by0 || Y > by1 || out[ix(X, Y)] || S.has(Y * W + X)) continue; out[ix(X, Y)] = 1; st.push(X, Y); } }
    for (let y = by0; y <= by1; y++) for (let x = bx0; x <= bx1; x++) { const k = y * W + x; if (!out[ix(x, y)] && E[k * 4 + 3]) S.add(k); }
    // 볼록 껍질 안 칸도 장비(11-28 "방패 속이 비친다" — 속 회색이 갑옷 회색과 같아 차이로 안 잡혔다). 6칸 넘는 넓은 덩어리만(칼은 가늘다)
    if (x1 - x0 >= 5 && y1 - y0 >= 5) {
      const pts = [...S].map((k) => [k % W + 0.5, ((k / W) | 0) + 0.5]).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      const cr = (o: number[], a: number[], b: number[]) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
      const lo: number[][] = [], up: number[][] = [];
      for (const p of pts) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], p) <= 0) lo.pop(); lo.push(p); }
      for (const p of [...pts].reverse()) { while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], p) <= 0) up.pop(); up.push(p); }
      const hull = [...lo.slice(0, -1), ...up.slice(0, -1)];
      const inH = (px: number, py: number) => hull.every((a, i) => cr(a, hull[(i + 1) % hull.length], [px, py]) >= -0.6);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const k = y * W + x; if (E[k * 4 + 3] && inH(x + 0.5, y + 0.5)) S.add(k); }
    }
    return [...S];
  });
  const J = JS.J2[view][N];
  // 11-28 둘째 판(남은 것 셋): ① 옆모습은 두 손이 2D 로 겹쳐 "가까운 손"이 동전 던지기였다 → **손은 설계로 정한다**(칼 = l 뼈, 방패 = r 뼈: 앞모습에서 잰 값)
  //   ② 뒤모습은 AI 가 앞모습 배치를 그대로 베껴 손이 뒤바뀌었다 → 바뀌었으면 좌우로 뒤집는다 ③ 몸 위 회색 부스러기(갑옷 안 ≥90%·채도 <0.12)는 버린다
  //   ④ 앞/뒤는 장마다 정하지 않고 서기 그림에서 한 번(AI 가 몸 위에 그렸으면 앞) — 왼쪽에서 방패가 장마다 몸 뒤로 넘어갔다
  const HAND: Record<string, string> = { blade: "l", shield: "r" };
  const tz0 = (J.lhipjoint[2] + J.rhipjoint[2]) / 4 + J.lowerneck[2] / 2;
  const stat = (c: number[]) => { let inA = 0, sat = 0, mx = 0, my = 0; for (const k of c) { if (A[k * 4 + 3]) inA++; const r = E[k * 4], g = E[k * 4 + 1], b = E[k * 4 + 2], M = Math.max(r, g, b), m = Math.min(r, g, b); sat += M ? (M - m) / M : 0; mx += k % W; my += (k / W) | 0; } mx /= c.length; my /= c.length; let xx = 0, yy = 0, xy = 0; for (const k of c) { const dx = (k % W) - mx, dy = ((k / W) | 0) - my; xx += dx * dx; yy += dy * dy; xy += dx * dy; } const t = (xx + yy) / 2, d = Math.sqrt(((xx - yy) / 2) ** 2 + xy * xy); return { inA: inA / c.length, sat: sat / c.length, el: Math.sqrt((t + d) / Math.max(t - d, 1e-3)), mx, my }; };
  let its = items.filter((c) => { const s = stat(c); return !(s.inA >= 0.9 && s.sat < 0.12); });
  const dropped = items.length - its.length;
  // 작은 조각(<20칸)은 6칸 안의 큰 물건에 붙인다(칼자루·손잡이)
  its.sort((a, b) => b.length - a.length);
  for (let i = its.length - 1; i >= 0; i--) { if (its[i].length >= 20) continue; const si = stat(its[i]); const j = its.findIndex((c, jj) => jj !== i && c.length >= 20 && c.some((k) => Math.hypot((k % W) - si.mx, ((k / W) | 0) - si.my) <= 6)); if (j >= 0) { its[j] = [...its[j], ...its[i]]; its.splice(i, 1); } }
  let kinds = its.map((c) => (stat(c).el >= 3 ? "blade" : "shield"));
  const hd = (s: string) => J[`${s}hand`];
  const cost = (sw: boolean) => its.reduce((t, c, i) => { const s = stat(c), h = hd(sw ? (HAND[kinds[i]] === "l" ? "r" : "l") : HAND[kinds[i]]); return t + Math.hypot(s.mx - h[0], s.my - h[1]); }, 0);
  let flipped = false;
  if (!SIDEV && cost(true) < cost(false) * 0.7) { // 손이 뒤바뀜 → 두 손 가운데를 축으로 좌우 뒤집기
    flipped = true; const S = Math.round(J.lhand[0] + J.rhand[0]) - 1, E2 = Buffer.alloc(W * H * 4);
    its = its.map((c) => c.map((k) => { const x = k % W, y = (k / W) | 0, X = S - x; if (X < 0 || X >= W) return -1; const r = y * W + X; E.copy(E2, r * 4, k * 4, k * 4 + 4); return r; }).filter((r) => r >= 0));
    E2.copy(E);
  }
  const layer = Buffer.alloc(W * H * 4), meta: { cells: number; bone: string; kind: string; front: boolean }[] = [], ownerMap: number[] = Array(W * H).fill(-1);
  its.forEach((c, n) => {
    const s = stat(c), side = HAND[kinds[n]], hz = J[`${side}hand`][2];
    for (const k of c) { E.copy(layer, k * 4, k * 4, k * 4 + 4); ownerMap[k] = n; }
    meta.push({ cells: c.length, bone: `${side}radius>${side}hand`, kind: kinds[n], front: s.inA >= 0.15 || hz < tz0 });
  });
  await sharp(layer, { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${D}/${equipName}-layer-${view}.png`);
  writeFileSync(`${D}/${equipName}-layer-${view}.json`, JSON.stringify({ shift: best, items: meta, owner: ownerMap }));
  console.log(`${view}: 맞춤 (${best.dx},${best.dy}) 같은 색 ${best.m}칸 · 장비 ${meta.length}개 ${meta.map((m) => `${m.kind} ${m.cells}칸→${m.bone}${m.front ? " 앞" : " 뒤"}`).join(" · ")} · 부스러기 ${comps.length - keep.length}+몸 위 ${dropped}개 지움${flipped ? " · 손 뒤바뀜 → 좌우 뒤집음" : ""}`);
}
