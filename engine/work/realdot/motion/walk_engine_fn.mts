// walk_engine.mts 의 walkV1(엔진) 만 — 가져올 때 값 찾기가 안 돌게 떼어 낸 것. 고칠 땐 둘 다.
const { findLegs } = await import("../../../../src/lib/pixel/rigwalk");
type Img = { data: Buffer; w: number; h: number };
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

