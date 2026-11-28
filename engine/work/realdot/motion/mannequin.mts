// 11-28 기준 마네킹 v0 — **코드로 그린다**(AI 마네킹 2판이 팔을 몸에 붙이고 4.2~4.6등신 → 불통과, 60원).
// 사장님 B(5~6등신). 부위가 처음부터 따로 있어 가려진 곳까지 칸이 있다. 걷기는 부위를 옮겨 만든다(화가 걷기에서 잰 원리:
// 걸으면 발이 가운데로 모임 · 앞발 아래 1 · 뒷발 위 2 · 가장 든 장에서 몸 아래 1·디딘 발 쪽 1 · 팔은 다리 반대로).
//   npx tsx engine/work/realdot/motion/mannequin.mts   → 두근도트-스레드/mannequin/code-front.png · code-walk-1x.png · code-walk.gif · parts.json
import sharp from "sharp";
import { writeFileSync, mkdirSync } from "node:fs";
const { gifOf } = await import("../../../../src/lib/pixel/frames");
const OUT = "C:/Users/az518/Desktop/두근도트-스레드/mannequin";
mkdirSync(OUT, { recursive: true });
const W = 64, H = 64;
// 비율: 키 60칸(발 바닥 62줄), 머리 11칸 → 5.45등신
const G = { top: 3, head: 11, foot: 62 };
const SKIN = [196, 198, 204], SHADE = [150, 153, 162], LINE = [40, 42, 52], SHORT = [78, 80, 92], SHORT2 = [58, 60, 70];
type Part = { name: string; px: Map<number, number[]>; z: number };
const parts: Part[] = [];
const newPart = (name: string, z: number) => { const p = { name, px: new Map<number, number[]>(), z }; parts.push(p); return p; };
const set = (p: Part, x: number, y: number, c: number[]) => { if (x >= 0 && y >= 0 && x < W && y < H) p.px.set(y * W + x, c); };
// 채운 모양(마스크 함수) → 바깥 1칸 선, 오른쪽 1/3 그늘
// v0.2: 부위마다 선을 그리니 관절마다 줄이 보였다(로봇) → 부위엔 채움·그늘만, 선은 render 가 **합친 몸 둘레**와 **다른 묶음이 겹친 경계**(팔이 몸통 앞)에만.
function shape(p: Part, inside: (x: number, y: number) => boolean, fill = SKIN, shade = SHADE) {
  let l = W, r = -1; const cells: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (inside(x, y)) { cells.push([x, y]); l = Math.min(l, x); r = Math.max(r, x); }
  for (const [x, y] of cells) set(p, x, y, x > l + (r - l) * 0.66 ? shade : fill);
}
const groupOf = (n: string) => (/Arm|hand/.test(n) ? `arm${n.slice(-1)}` : /thigh|shin|foot/.test(n) ? `leg${n.slice(-1)}` : n === "neck" ? "head" : n);
const cx = 31.5;
const hy0 = G.top, hy1 = G.top + G.head - 1; // 머리 3~13
// 머리: 타원 가로 9 세로 11
shape(newPart("head", 5), (x, y) => ((x - cx) / 4.9) ** 2 + ((y - (hy0 + hy1) / 2) / 5.6) ** 2 <= 1);
// 눈 두 칸
const head = parts[0]; set(head, 29, 9, LINE); set(head, 34, 9, LINE);
shape(newPart("neck", 4), (x, y) => y >= hy1 && y <= hy1 + 2 && Math.abs(x - cx) <= 1.6);
// 몸통: 어깨 16(폭) → 허리 11, 15~33줄
const ty0 = hy1 + 2, ty1 = 33;
shape(newPart("torso", 4), (x, y) => { if (y < ty0 || y > ty1) return false; const t = (y - ty0) / (ty1 - ty0), hw = 8 - 2.6 * Math.min(1, t * 1.4); return Math.abs(x - cx) <= hw && !(y === ty0 && Math.abs(x - cx) > hw - 2); });
// 골반(반바지) 33~39
shape(newPart("pelvis", 4), (x, y) => y >= 33 && y <= 39 && Math.abs(x - cx) <= 6.2 - (y > 37 ? (y - 37) * 0.6 : 0), SHORT, SHORT2);
// 팔: 어깨에서 몸과 1칸 떼고(가려지는 곳 없이), 위팔 16~26, 아래팔 26~35, 손 35~37
for (const [side, sx] of [["L", -1], ["R", 1]] as const) {
  const ax = cx + sx * 10.2; // v0.1: 팔·다리가 선만 남아 막대 인형 — 굵게(위팔 5·아래팔 4·손 5, 허벅지 7·정강이 5칸)
  shape(newPart(`upperArm${side}`, 6), (x, y) => y >= 16 && y <= 26 && Math.abs(x - (ax - sx * (y - 16) * 0.05)) <= 2.3 + (y < 18 ? 0.5 : 0));
  shape(newPart(`foreArm${side}`, 6), (x, y) => y >= 26 && y <= 35 && Math.abs(x - (ax + sx * 0.3)) <= 1.9);
  shape(newPart(`hand${side}`, 6), (x, y) => y >= 35 && y <= 39 && Math.abs(x - (ax + sx * 0.4)) <= 2.2 - (y === 39 ? 0.8 : 0));
  // 다리: 허벅지 39~50, 정강이 50~59, 발 59~62
  const lx = cx + sx * 3.6;
  shape(newPart(`thigh${side}`, 3), (x, y) => y >= 38 && y <= 50 && Math.abs(x - lx) <= 3.3 - (y - 38) * 0.05);
  shape(newPart(`shin${side}`, 3), (x, y) => y >= 50 && y <= 59 && Math.abs(x - lx) <= 2.4 - (y > 56 ? 0.4 : 0));
  shape(newPart(`foot${side}`, 3), (x, y) => y >= 59 && y <= G.foot && x >= lx - 2.6 + (sx > 0 ? 0 : -1) && x <= lx + 2.6 + (sx > 0 ? 1 : 0));
}
type Pose = Record<string, [number, number]>; // 부위 → (dx, dy)
function render(pose: Pose, back: "L" | "R" | null): Buffer {
  const o = Buffer.alloc(W * H * 4);
  // 그리는 순서: 뒤 다리 → 나머지 다리 → 몸 → 팔 → 머리 (z), 같은 z 면 뒤 다리 먼저
  const order = [...parts].sort((a, b) => (a.z - b.z) || ((back && a.name.endsWith(back) ? -1 : 0) - (back && b.name.endsWith(back) ? -1 : 0)));
  const grp: (string | null)[] = Array(W * H).fill(null), zz = new Int16Array(W * H).fill(-1); let ord = 0; // zz = 그린 차례(나중 = 위)
  for (const p of order) { const [dx, dy] = pose[p.name] ?? [0, 0]; for (const [k, c] of p.px) { const x = (k % W) + dx, y = Math.floor(k / W) + dy; if (x < 0 || y < 0 || x >= W || y >= H) continue; const i = (y * W + x) * 4; o[i] = c[0]; o[i + 1] = c[1]; o[i + 2] = c[2]; o[i + 3] = 255; grp[y * W + x] = groupOf(p.name); zz[y * W + x] = ord; } ord++; }
  // 선: 빈칸과 닿은 칸(몸 둘레) · 아래 층 다른 묶음과 닿은 위 층 칸(팔이 몸통 앞을 지날 때)
  const line = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const k = y * W + x; if (!grp[k]) continue; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || !grp[q]) { line[k] = 1; break; } if (grp[q] !== grp[k] && zz[k] > zz[q] && !(grp[k] === "head" || grp[q] === "head")) { line[k] = 1; break; } } }
  for (let k = 0; k < W * H; k++) if (line[k]) { o[k * 4] = LINE[0]; o[k * 4 + 1] = LINE[1]; o[k * 4 + 2] = LINE[2]; }
  return o;
}
// 걷기 8장: 0 디딤 · 1~3 왼발 앞(오른발 들림) · 4 디딤 · 5~7 오른발 앞(왼발 들림). a = 0, .5, 1, .5
const amt = [0, 0.5, 1, 0.5, 0, 0.5, 1, 0.5], lead = [0, 1, 1, 1, 0, 2, 2, 2];
const STANCE = 1, EXT = 1, LIFT = 2, BOB = 1, SWAY = 1, ARM = 1;
const frames: Buffer[] = [], poses: { pose: Pose; back: string | null }[] = [];
for (let k = 0; k < 8; k++) {
  const a = amt[k], f = lead[k], pose: Pose = {};
  const bob = a >= 1 ? BOB : 0, sway = f === 0 ? 0 : (f === 1 ? -1 : 1) * (a >= 1 ? SWAY : 0);
  for (const n of ["head", "neck", "torso", "pelvis"]) pose[n] = [sway, bob];
  for (const [side, sx] of [["L", -1], ["R", 1]] as const) {
    const isFront = (f === 1 && side === "L") || (f === 2 && side === "R"), isBack = (f === 1 && side === "R") || (f === 2 && side === "L");
    const inward = -sx * STANCE; // 다리를 가운데로
    const down = isFront ? Math.round(EXT * a) : 0, up = isBack ? Math.round(LIFT * a) : 0;
    pose[`thigh${side}`] = [inward + sway, bob - Math.round(up / 2)];
    pose[`shin${side}`] = [inward + sway, down - up];
    pose[`foot${side}`] = [inward + sway, down - up];
    // 팔: 다리 반대 — 앞 다리 쪽 팔은 뒤로(위로 1), 들린 다리 쪽 팔은 앞으로(아래 1)
    const arm = isFront ? -Math.round(ARM * a) : isBack ? Math.round(ARM * a) : 0;
    pose[`upperArm${side}`] = [sway, bob];
    pose[`foreArm${side}`] = [sway, bob + arm];
    pose[`hand${side}`] = [sway, bob + arm];
  }
  poses.push({ pose, back: f === 1 ? "R" : f === 2 ? "L" : null });
  frames.push(render(pose, f === 1 ? "R" : f === 2 ? "L" : null));
}
const front = render({}, null);
await sharp(front, { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${OUT}/code-front.png`);
await sharp({ create: { width: W * 8, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(frames.map((input, i) => ({ input, raw: { width: W, height: H, channels: 4 as const }, left: i * W, top: 0 }))).png().toFile(`${OUT}/code-walk-1x.png`);
writeFileSync(`${OUT}/code-walk.gif`, await gifOf(frames, { frames: [], cellW: W, cellH: H, bg: null, how: "grid" } as never, { scale: 6, ms: 120 }));
writeFileSync(`${OUT}/parts.json`, JSON.stringify({ W, H, ratio: +(60 / G.head).toFixed(2), parts: parts.map((p) => ({ name: p.name, z: p.z, cells: [...p.px.keys()] })), poses }, null, 0));
console.log(`마네킹 v0 · 키 60칸 · 머리 ${G.head}칸 → ${(60 / G.head).toFixed(2)}등신 · 부위 ${parts.length}개 · 걷기 8장`);
