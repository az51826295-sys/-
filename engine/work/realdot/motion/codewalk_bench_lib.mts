// codewalk_bench 의 잠근 선생 점수(11-27 19:55)만 떼어 낸 것 — 다른 시험이 같은 자를 쓰게.
const { findLegs } = await import("../../../../src/lib/pixel/rigwalk");
type Img = { data: Buffer; w: number; h: number };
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
