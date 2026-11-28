// 11-28 사장님 "3d 움직임 만들듯이 해 무료로 풀어진거" — CMU 모션캡처(무료·상업 사용 가능, 자료 자체 재판매 금지)를 우리 2D 마네킹에.
//   npx tsx engine/work/realdot/motion/mocap.mts [asf=02.asf] [amc=02_01.amc]
// ① ASF(뼈대)·AMC(동작) 읽기 ② 정운동학(관절 3D 위치) ③ 한 걸음 주기 찾기 → 8장 ④ 앞·오른쪽·뒤·왼쪽 카메라로 2D ⑤ 관절 사이를 코드로 그린다(돌린 그림 아님 → 도트 안 깨짐).
// 비율: 사장님 B(5~6등신) — 팔다리 길이는 사람 그대로, 머리만 키워 키 60칸·5.5등신.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import sharp from "sharp";
const { gifOf } = await import("../../../../src/lib/pixel/frames");
const MC = "C:/Users/az518/Desktop/두근도트-스레드/mocap-cmu", OUT = "C:/Users/az518/Desktop/두근도트-스레드/mannequin/mocap";
mkdirSync(OUT, { recursive: true });
type V = [number, number, number]; type Mat = number[]; // 3×3 행 우선
const mul = (a: Mat, b: Mat): Mat => { const o = Array(9).fill(0); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) for (let k = 0; k < 3; k++) o[i * 3 + j] += a[i * 3 + k] * b[k * 3 + j]; return o; };
const mv = (a: Mat, v: V): V => [a[0] * v[0] + a[1] * v[1] + a[2] * v[2], a[3] * v[0] + a[4] * v[1] + a[5] * v[2], a[6] * v[0] + a[7] * v[1] + a[8] * v[2]];
const T = (a: Mat): Mat => [a[0], a[3], a[6], a[1], a[4], a[7], a[2], a[5], a[8]];
const rx = (d: number): Mat => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return [1, 0, 0, 0, c, -s, 0, s, c]; };
const ry = (d: number): Mat => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return [c, 0, s, 0, 1, 0, -s, 0, c]; };
const rz = (d: number): Mat => { const c = Math.cos(d * Math.PI / 180), s = Math.sin(d * Math.PI / 180); return [c, -s, 0, s, c, 0, 0, 0, 1]; };
const euler = (x: number, y: number, z: number) => mul(rz(z), mul(ry(y), rx(x))); // "XYZ" 축 순서(CMU 관례: R = Rz·Ry·Rx)
// ── ASF
type Bone = { name: string; dir: V; len: number; C: Mat; Ci: Mat; dof: string[]; parent?: string };
const asf = readFileSync(`${MC}/${process.argv[2] ?? "02.asf"}`, "utf8").split(/\r?\n/);
const bones = new Map<string, Bone>();
let i = asf.findIndex((l) => l.startsWith(":bonedata")) + 1;
while (i < asf.length && !asf[i].startsWith(":hierarchy")) {
  if (asf[i].trim() === "begin") {
    const b: Partial<Bone> = { dof: [] };
    for (i++; asf[i].trim() !== "end"; i++) {
      const t = asf[i].trim().split(/\s+/);
      if (t[0] === "name") b.name = t[1];
      if (t[0] === "direction") b.dir = t.slice(1, 4).map(Number) as V;
      if (t[0] === "length") b.len = Number(t[1]);
      if (t[0] === "axis") { b.C = euler(Number(t[1]), Number(t[2]), Number(t[3])); b.Ci = T(b.C); }
      if (t[0] === "dof") b.dof = t.slice(1);
    }
    bones.set(b.name!, b as Bone);
  }
  i++;
}
const kids = new Map<string, string[]>();
for (i++; i < asf.length && asf[i].trim() !== "end"; i++) { const t = asf[i].trim().split(/\s+/); if (t[0] === "begin" || !t[0]) continue; kids.set(t[0], t.slice(1)); for (const k of t.slice(1)) if (bones.has(k)) bones.get(k)!.parent = t[0]; }
// ── AMC
const amc = readFileSync(`${MC}/${process.argv[3] ?? "02_01.amc"}`, "utf8").split(/\r?\n/);
const frames: Map<string, number[]>[] = []; let cur: Map<string, number[]> | null = null;
for (const l of amc) { if (!l || l.startsWith("#") || l.startsWith(":")) continue; if (/^\d+$/.test(l.trim())) { cur = new Map(); frames.push(cur); continue; } const t = l.trim().split(/\s+/); cur?.set(t[0], t.slice(1).map(Number)); }
// ── 정운동학 → 관절 끝 3D 위치
function fk(f: Map<string, number[]>) {
  const pos = new Map<string, V>(), rot = new Map<string, Mat>();
  const r = f.get("root")!; pos.set("root", [r[0], r[1], r[2]]); rot.set("root", euler(r[3], r[4], r[5]));
  const walk = (name: string) => {
    for (const k of kids.get(name) ?? []) {
      const b = bones.get(k)!; const v = f.get(k) ?? [];
      let ax = 0, ay = 0, az = 0; b.dof.forEach((d, j) => { if (d === "rx") ax = v[j]; if (d === "ry") ay = v[j]; if (d === "rz") az = v[j]; });
      const M = mul(rot.get(name)!, mul(b.C, mul(euler(ax, ay, az), b.Ci)));
      const d = mv(M, [b.dir[0] * b.len, b.dir[1] * b.len, b.dir[2] * b.len]), p = pos.get(name)!;
      pos.set(k, [p[0] + d[0], p[1] + d[1], p[2] + d[2]]); rot.set(k, M); walk(k);
    }
  };
  walk("root"); return pos;
}
const P = frames.map(fk);
// ── 한 걸음 주기: 왼발목 앞뒤(진행 방향) 위치 - 엉덩이, 그 자기상관이 가장 큰 지연
const fwd = (() => { const a = P[0].get("root")!, b = P[P.length - 1].get("root")!; const d = [b[0] - a[0], b[2] - a[2]]; const n = Math.hypot(d[0], d[1]) || 1; return [d[0] / n, d[1] / n]; })();
const sig = P.map((p) => { const f = p.get("lfoot")!, r = p.get("root")!; return (f[0] - r[0]) * fwd[0] + (f[2] - r[2]) * fwd[1]; });
let bestLag = 0, bestC = -Infinity;
for (let lag = 60; lag < Math.min(200, sig.length / 2); lag++) { let c = 0; for (let t = 0; t + lag < sig.length; t++) c += sig[t] * sig[t + lag]; c /= sig.length - lag; if (c > bestC) { bestC = c; bestLag = lag; } }
const start = Math.floor((sig.length - bestLag) / 2);
console.log(`동작 ${frames.length}장(120장/초) · 진행 방향 (${fwd.map((v) => v.toFixed(2)).join(", ")}) · 한 걸음 주기 ${bestLag}장 = ${(bestLag / 120).toFixed(2)}초 · ${start}장부터`);
// ── 2D 로: 카메라가 캐릭터를 yaw 만큼 돌아서 본다. 진행 방향 = 화면 안쪽(앞모습이면 캐릭터가 우리 쪽으로 걸어온다)
const N = 8, W = 64, H = 64;
const SK = [196, 198, 204], SH = [150, 153, 162], LN = [40, 42, 52], SO = [78, 80, 92];
type J = Record<string, [number, number, number]>; // x(화면 오른쪽), y(화면 아래), z(깊이: 클수록 카메라에서 멂)
function project(p: Map<string, V>, yawDeg: number, root0: V): J {
  // 진행 방향 축 f, 옆 축 s = up × f, 위 = y
  const f: V = [fwd[0], 0, fwd[1]], s: V = [fwd[1], 0, -fwd[0]];
  const yaw = yawDeg * Math.PI / 180, out: J = {};
  for (const [k, v] of p) {
    const d: V = [v[0] - root0[0], v[1], v[2] - root0[2]];
    const a = d[0] * s[0] + d[2] * s[2], b = d[0] * f[0] + d[2] * f[2]; // a 옆, b 앞
    // 앞모습(yaw 0): 캐릭터 앞 = 카메라 쪽 → 화면 x = -a(캐릭터 왼쪽이 화면 오른쪽), 깊이 = -b
    const x = -a * Math.cos(yaw) + b * Math.sin(yaw), z = -b * Math.cos(yaw) - a * Math.sin(yaw);
    out[k] = [x, -d[1], z];
  }
  return out;
}
// 키 맞추기: 주기 첫 장 앞모습에서 발(lfoot/rfoot 아래) ~ 머리 끝
const capsule = (o: Uint8Array, z: Float32Array, id: number, ax: number, ay: number, bx: number, by: number, r: number, depth: number) => {
  const x0 = Math.floor(Math.min(ax, bx) - r - 1), x1 = Math.ceil(Math.max(ax, bx) + r + 1), y0 = Math.floor(Math.min(ay, by) - r - 1), y1 = Math.ceil(Math.max(ay, by) + r + 1);
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) {
    const px = x + 0.5, py = y + 0.5, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / L));
    if (Math.hypot(px - (ax + t * dx), py - (ay + t * dy)) <= r && depth <= z[y * W + x]) { o[y * W + x] = id; z[y * W + x] = depth; }
  }
};
const MAT: Record<number, number[]> = {};
function draw(j: J, sc: number, ox: number, oy: number): Buffer {
  const g = (k: string): [number, number, number] => [ox + j[k][0] * sc, oy + j[k][1] * sc, j[k][2]];
  const id = new Uint8Array(W * H), zb = new Float32Array(W * H).fill(Infinity);
  let n = 1; const seg = (a: string, b: string, r: number, mat: number[], grp: string) => { const A = g(a), B = g(b); MAT[n] = mat; capsule(id, zb, n, A[0], A[1], B[0], B[1], r, (A[2] + B[2]) / 2 * sc); groups[n] = grp; n++; };
  const groups: Record<number, string> = {};
  // 몸통: 엉덩이 가운데 ~ 목, 굵게 / 골반(반바지)
  const hipC = (k: number) => (g("lhipjoint")[k] + g("rhipjoint")[k]) / 2;
  const sh = (a: string) => g(a);
  // 다리
  seg("lhipjoint", "lfemur", 2.9, SK, "legL"); seg("lfemur", "ltibia", 2.3, SK, "legL"); seg("ltibia", "lfoot", 1.8, SK, "legL");
  seg("rhipjoint", "rfemur", 2.9, SK, "legR"); seg("rfemur", "rtibia", 2.3, SK, "legR"); seg("rtibia", "rfoot", 1.8, SK, "legR");
  // 몸통·골반
  // 11-28 사장님 "앞 걸음이 좁고 작다" — 몸통이 원통(5.4)이라 어깨가 좁았다 → 어깨(쇄골 끝)·엉덩이 사다리꼴을 1.6칸 부풀려 채우고, 옆모습 두께는 얇은 원통(4.0)으로
  const tor = n; MAT[n] = SK; groups[n] = "body"; { const A = [hipC(0), hipC(1) - 1], B = sh("lowerneck"); capsule(id, zb, n, A[0], A[1], B[0], B[1] + 2, 4.0, B[2] * sc + 0.5);
    const poly = [g("lclavicle"), g("rclavicle"), g("rhipjoint"), g("lhipjoint")], dz = B[2] * sc + 0.5;
    const inside = (px: number, py: number) => { let c = false; for (let a = 0, b2 = poly.length - 1; a < poly.length; b2 = a++) { const [xa, ya] = poly[a], [xb, yb] = poly[b2]; if ((ya > py) !== (yb > py) && px < ((xb - xa) * (py - ya)) / (yb - ya) + xa) c = !c; } return c; };
    const segd = (px: number, py: number, a: number[], b: number[]) => { const dx = b[0] - a[0], dy = b[1] - a[1], L = dx * dx + dy * dy || 1, t = Math.max(0, Math.min(1, ((px - a[0]) * dx + (py - a[1]) * dy) / L)); return Math.hypot(px - (a[0] + t * dx), py - (a[1] + t * dy)); };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const px = x + 0.5, py = y + 0.5; let ok = inside(px, py); if (!ok) for (let a = 0; a < 4 && !ok; a++) ok = segd(px, py, poly[a], poly[(a + 1) % 4]) <= 1.6; if (ok && dz <= zb[y * W + x]) { id[y * W + x] = n; zb[y * W + x] = dz; } } } n++;
  MAT[n] = SO; groups[n] = "body"; { const A = [hipC(0), hipC(1) + 1]; capsule(id, zb, n, sh("lhipjoint")[0], A[1], sh("rhipjoint")[0], A[1], 3.6, hipC(2) * sc); } n++;
  // 팔
  seg("lclavicle", "lhumerus", 2.1, SK, "armL"); seg("lhumerus", "lradius", 1.8, SK, "armL"); seg("lradius", "lhand", 1.9, SK, "armL");
  seg("rclavicle", "rhumerus", 2.1, SK, "armR"); seg("rhumerus", "rradius", 1.8, SK, "armR"); seg("rradius", "rhand", 1.9, SK, "armR");
  // 머리: 5.5등신 → 머리 지름 ≈ 키/5.5 ≈ 11칸
  const hd = g("head"), nk = g("upperneck"); MAT[n] = SK; groups[n] = "head"; { const cxh = nk[0] + (hd[0] - nk[0]) * 0.5, cyh = nk[1] - 5.4; capsule(id, zb, n, cxh, cyh, cxh, cyh, 5.3, Math.min(hd[2], nk[2]) * sc - 1); } n++; // 머리 = 머리뼈 아래 끝(목) 위로 반지름만큼
  void tor;
  const o = Buffer.alloc(W * H * 4);
  for (let k = 0; k < W * H; k++) {
    if (!id[k]) continue; const x = k % W, y = (k / W) | 0;
    let edge = false; for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + dx, Y = y + dy, q = Y * W + X; if (X < 0 || Y < 0 || X >= W || Y >= H || !id[q]) { edge = true; break; } if (groups[id[q]] !== groups[id[k]] && zb[q] > zb[k] + 0.3) { edge = true; break; } }
    const c = edge ? LN : MAT[id[k]]; const shade = !edge && (x > 0 && id[k - 1] === id[k] && (k + 1 >= W * H || id[k + 1] !== id[k])) ? SH : c;
    o[k * 4] = shade[0]; o[k * 4 + 1] = shade[1]; o[k * 4 + 2] = shade[2]; o[k * 4 + 3] = 255;
  }
  return o;
}
const idx = Array.from({ length: N }, (_, k) => start + Math.round((k * bestLag) / N));
// 옷 입힐 바탕 = **서 있는 자세**: 걷기 한 주기 평균 각(팔은 몸 옆으로 내려옴·허리 자연스럽게) + 다리 뼈 각 0(곧게, 살짝 벌림). 루트 회전은 주기 평균.
{
  const avgF = new Map<string, number[]>();
  for (let t = start; t < start + bestLag; t++) for (const [k, v] of frames[t]) { const a = avgF.get(k) ?? v.map(() => 0); v.forEach((x, j) => (a[j] += x / bestLag)); avgF.set(k, a); }
  for (const k of ["lfemur", "rfemur", "ltibia", "rtibia", "lfoot", "rfoot", "ltoes", "rtoes"]) if (avgF.has(k)) avgF.set(k, avgF.get(k)!.map(() => 0));
  // 뼈 각 0 이면 허벅지가 20° 바깥으로(ASF axis 0 0 20) → V 자로 너무 벌어진다. 14° 안으로 모은다(살짝 벌린 서기).
  const fem = (k: string, rz: number) => { const b = bones.get(k)!, v = b.dof.map((d) => (d === "rz" ? rz : 0)); avgF.set(k, v); };
  fem("lfemur", Number(process.env.STAND_RZ ?? -14)); fem("rfemur", -Number(process.env.STAND_RZ ?? -14));
  const root = avgF.get("root")!; avgF.set("root", [0, root[1], 0, root[3], root[4], root[5]]);
  const stand = fk(avgF);
  // 11-28 "방패가 실룩샐룩": 사람 맨손 걷기는 팔을 크게 흔든다 → 칼·방패를 든 기사는 팔 흔들기를 줄인다(ARM_SWING=0.45 → 평균 각에서 45%만)
  const SW = Number(process.env.ARM_SWING ?? 1);
  if (SW !== 1) for (const t of idx) { const f2 = new Map(frames[t]); for (const [k, v] of frames[t]) if (/^[lr](clavicle|humerus|radius|wrist|hand|fingers|thumb)$/.test(k) && avgF.has(k)) { const a = avgF.get(k)!; f2.set(k, v.map((x, j) => a[j] + SW * (x - a[j]))); } P[t] = fk(f2); }
  frames.push(avgF); P.push(stand); idx.push(P.length - 1); // 마지막(N번째) 장 = 서기 — 그림·관절표에 같이 남는다
}
const dirs: [string, number][] = [["front", 0], ["right", 90], ["back", 180], ["left", 270]];
// 크기: 앞모습 첫 장 키 → 60칸, 몸 비율에서 머리(5.2 반지름)를 따로 그리니 몸은 키 49칸(머리 위 11칸)
const j0 = project(P[idx[0]], 0, P[idx[0]].get("root")!);
const yTop = j0["upperneck"][1], yBot = Math.max(j0["lfoot"][1], j0["rfoot"][1]);
const sc = 47 / (yBot - yTop), oy = 62 - yBot * sc - 1;
// 앞·뒤: 옆(x) 움직임은 40%만(사람은 발을 가운데 선에 놓아 다리가 한 줄로 겹쳤다 — 화가 걷기는 서기 폭을 지키고 2~3칸만 모은다), 위아래(y)는 1.5배
const EXAG: Record<string, [number, number]> = { front: [-0.6, 0.5], back: [-0.6, 0.5], right: [0, 0], left: [0, 0] };
function viewJ(t: number, dn: string, yaw: number): J {
  const r = P[t].get("root")!, j = project(P[t], yaw, [r[0], 0, r[2]]), [ex, ey] = EXAG[dn] ?? [0, 0];
  if ((!ex && !ey) || t === idx[N]) return j;
  const rs = P[idx[N]].get("root")!, js = project(P[idx[N]], yaw, [rs[0], 0, rs[2]]);
  const hc = (q: J) => [(q.lhipjoint[0] + q.rhipjoint[0]) / 2, (q.lhipjoint[1] + q.rhipjoint[1]) / 2];
  const h = hc(j), hs = hc(js), o: J = {};
  for (const k of Object.keys(j)) { const dx = j[k][0] - h[0], dy = j[k][1] - h[1], sx = js[k][0] - hs[0], sy = js[k][1] - hs[1]; o[k] = [h[0] + dx + ex * (dx - sx), h[1] + dy + ey * (dy - sy), j[k][2]]; }
  return o;
}
const sheets: Record<string, Buffer[]> = {};
// 옷 입히기용: 뷰마다 장마다 2D 관절(칸 좌표·깊이) — cloth.mts 가 뼈를 따라 옷 칸을 옮긴다
const J2: Record<string, Record<string, [number, number, number]>[]> = {};
for (const [dn, yaw] of dirs) J2[dn] = idx.map((t) => { const j = viewJ(t, dn, yaw), o: Record<string, [number, number, number]> = {}; for (const [k, v] of Object.entries(j)) o[k] = [32 + v[0] * sc, oy + v[1] * sc, v[2] * sc]; return o; });
writeFileSync(`${OUT}/joints.json`, JSON.stringify({ W, H, N, dirs: dirs.map((d) => d[0]), J2 }));
for (const [dn, yaw] of dirs) {
  const all = idx.map((t) => draw(viewJ(t, dn, yaw), sc, 32, oy));
  sheets[dn] = all.slice(0, N);
  await sharp(all[N], { raw: { width: W, height: H, channels: 4 } }).png().toFile(`${OUT}/stand-${dn}.png`);
  await sharp({ create: { width: W * N, height: H, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(sheets[dn].map((input, i) => ({ input, raw: { width: W, height: H, channels: 4 as const }, left: i * W, top: 0 }))).png().toFile(`${OUT}/walk-${dn}-1x.png`);
  writeFileSync(`${OUT}/walk-${dn}.gif`, await gifOf(sheets[dn], { frames: [], cellW: W, cellH: H, bg: null, how: "grid" } as never, { scale: 6, ms: 110 }));
}
// 4방향 한 화면 영상용 낱장
mkdirSync(`${OUT}/vf`, { recursive: true });
for (let t = 0; t < N * 6; t++) {
  const k = t % N; const one = await sharp({ create: { width: W * 4, height: H, channels: 4, background: "#2e313a" } }).composite(dirs.map(([dn], i) => ({ input: sheets[dn][k], raw: { width: W, height: H, channels: 4 as const }, left: i * W, top: 0 }))).png().toBuffer();
  await sharp(one).resize(W * 4 * 5, H * 5, { kernel: "nearest" }).png().toFile(`${OUT}/vf/${String(t).padStart(3, "0")}.png`); // 합친 뒤 키운다(sharp 는 resize 를 composite 보다 먼저 한다)
}
console.log(`그림 → ${OUT} (앞·오른쪽·뒤·왼쪽 각 ${N}장, 배율 ${sc.toFixed(2)}칸/단위)`);
