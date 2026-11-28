// 11-28 4방향 "색이 다르다·선이 보인다" — 돈 0 비교판. 사장님 "로키랑 같이".
//   npx tsx engine/work/realdot/motion/turn_tone.mts [--sabotage] [--write]
//
// 재료: itch-pack4/<이름>/front.png(기본 그림) + turn-orig-1x.png(그림 AI 의 4방향 시트를 1배로 자른 것, 키 맞추기 전).
// 기준(좋은 쪽 먼저): LPC 화가 그림 10명(selflearn/lpc 부품을 겹침) — 정면(아래 보기) vs 옆·뒤 첫 장.
//
// 자 둘:
//   톤 거리 = 색 무리(회색·색상 30° 칸)마다 [정면 밝기 분포 vs 그 장 밝기 분포]의 평균 분위 차이(0~255), 그 장 칸 수로 가중 평균.
//   무늬 두 줄 = 이웃한 두 줄이 칸 단위로 똑같은데 그 줄 안에 색 바뀜이 3번 이상(무늬 있는 줄이 두 번 찍힘 = 굵은 선) / 색 바뀜 3번 이상인 줄.
// 방식 셋:
//   now  = 지금(fitTurn: 정면 = 기본 그림, 옆·뒤 = AI 를 nearest 로 키 맞춤)
//   tone = now + 옆·뒤 밝기를 무리별 분위 맞추기로 정면에 맞춤
//   tone+smart = tone + 키울 때 무늬 적은 줄·칸만 두 번 찍기
// **잠근 통과(숫자 보기 전, 11-28 11:20)**: 한 캐릭터 = 옆·뒤 세 장 톤 거리 평균 ≤ LPC 옆·뒤 톤 거리의 90분위 **그리고** 무늬 두 줄 ≤ 기본 그림 + 2%p.
// --sabotage: 옆·뒤를 밝기 +40 → 톤 거리가 올라가야, 1.2배 nearest → 무늬 두 줄이 올라가야 자가 산 것.
import sharp from "sharp";
import { readdirSync, existsSync, writeFileSync, mkdirSync } from "node:fs";
const ROOT = "C:/Users/az518/Desktop/두근도트-스레드";
const PACK = `${ROOT}/${process.argv.slice(2).find((a) => !a.startsWith("--")) ?? "itch-pack4"}`, LPC = `${ROOT}/selflearn/lpc`;
const SAB = process.argv.includes("--sabotage"), WRITE = process.argv.includes("--write");
type Img = { d: Buffer; w: number; h: number };
const load = async (p: string | Buffer): Promise<Img> => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { d: data, w: info.width, h: info.height }; };
const lum = (r: number, g: number, b: number) => 0.299 * r + 0.587 * g + 0.114 * b;
function family(r: number, g: number, b: number) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), v = mx / 255, s = mx ? (mx - mn) / mx : 0;
  if (s < 0.18 || v < 0.12) return "g";
  let h = 0; const d = mx - mn;
  if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
  return `h${Math.floor((((h * 60) + 360) % 360) / 30)}`;
}
const cellsOf = (s: Img, n: number) => { const W = Math.floor(s.w / n); return Array.from({ length: n }, (_, k) => { const b = Buffer.alloc(W * s.h * 4); for (let y = 0; y < s.h; y++) s.d.copy(b, y * W * 4, (y * s.w + k * W) * 4, (y * s.w + (k + 1) * W) * 4); return { d: b, w: W, h: s.h }; }); };
function byFam(im: Img) { const m = new Map<string, number[]>(); for (let i = 0; i < im.d.length; i += 4) if (im.d[i + 3] >= 128) { const f = family(im.d[i], im.d[i + 1], im.d[i + 2]); (m.get(f) ?? m.set(f, []).get(f)!).push(lum(im.d[i], im.d[i + 1], im.d[i + 2])); } for (const v of m.values()) v.sort((a, b) => a - b); return m; }
const q = (a: number[], t: number) => a[Math.min(a.length - 1, Math.max(0, Math.round(t * (a.length - 1))))];
function tone(front: Img, f: Img) {
  const A = byFam(front), B = byFam(f); let s = 0, n = 0;
  for (const [k, b] of B) { const a = A.get(k); if (!a || a.length < 8 || b.length < 8) continue; let d = 0; for (let i = 0; i < 25; i++) d += Math.abs(q(a, (i + 0.5) / 25) - q(b, (i + 0.5) / 25)); s += (d / 25) * b.length; n += b.length; }
  return n ? s / n : 0;
}
function doubledDetail(im: Img) {
  const key = (x: number, y: number) => { const i = (y * im.w + x) * 4; return im.d[i + 3] >= 128 ? (im.d[i] << 16) | (im.d[i + 1] << 8) | im.d[i + 2] : -1; };
  let same = 0, tot = 0;
  const line = (get: (t: number) => number, len: number) => { let tr = 0; for (let t = 1; t < len; t++) if (get(t) !== get(t - 1)) tr++; return tr; };
  for (let y = 0; y + 1 < im.h; y++) { const tr = line((x) => key(x, y), im.w); if (tr < 3) continue; tot++; let eq = true; for (let x = 0; x < im.w && eq; x++) if (key(x, y) !== key(x, y + 1)) eq = false; if (eq) same++; }
  for (let x = 0; x + 1 < im.w; x++) { const tr = line((y) => key(x, y), im.h); if (tr < 3) continue; tot++; let eq = true; for (let y = 0; y < im.h && eq; y++) if (key(x, y) !== key(x + 1, y)) eq = false; if (eq) same++; }
  return tot ? same / tot : 0;
}
// ── 고침 ①: 무리별 분위 맞추기 — 그 장의 칸을 정면 팔레트(같은 무리) 중 분위가 맞는 밝기의 색으로
function toneMatch(front: Img, f: Img): Img {
  const pal = new Map<string, [number, number, number, number][]>(); // fam → [r,g,b,L]
  for (let i = 0; i < front.d.length; i += 4) if (front.d[i + 3] >= 128) { const c: [number, number, number] = [front.d[i], front.d[i + 1], front.d[i + 2]]; const k = family(...c); const L = lum(...c); const a = pal.get(k) ?? pal.set(k, []).get(k)!; if (!a.some((p) => p[0] === c[0] && p[1] === c[1] && p[2] === c[2])) a.push([...c, L]); }
  const A = byFam(front), B = byFam(f), o = Buffer.from(f.d);
  for (let i = 0; i < o.length; i += 4) {
    if (o[i + 3] < 128) continue;
    const k = family(o[i], o[i + 1], o[i + 2]), a = A.get(k), b = B.get(k), p = pal.get(k);
    if (!a || !b || !p || a.length < 8 || b.length < 8) continue;
    const L = lum(o[i], o[i + 1], o[i + 2]);
    let lo = 0, hi = b.length; while (lo < hi) { const m = (lo + hi) >> 1; if (b[m] < L) lo = m + 1; else hi = m; } let up = lo; while (up < b.length && b[up] === L) up++;
    const t = ((lo + up) / 2) / b.length, want = q(a, t);
    let best = p[0]; for (const c of p) if (Math.abs(c[3] - want) < Math.abs(best[3] - want)) best = c;
    o[i] = best[0]; o[i + 1] = best[1]; o[i + 2] = best[2];
  }
  return { d: o, w: f.w, h: f.h };
}
// ── 키 맞추기 두 가지: nearest(지금 fitTurn 과 같은 식) / smart(무늬 적은 줄·칸만 두 번)
function bbox(im: Img) { let t = -1, b = -1, l = 1e9, r = -1; for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) if (im.d[(y * im.w + x) * 4 + 3] >= 128) { if (t < 0) t = y; b = y; l = Math.min(l, x); r = Math.max(r, x); } return { t, b, l, r }; }
function crop(im: Img) { const x = bbox(im), w = x.r - x.l + 1, h = x.b - x.t + 1, o = Buffer.alloc(w * h * 4); for (let y = 0; y < h; y++) im.d.copy(o, y * w * 4, ((x.t + y) * im.w + x.l) * 4, ((x.t + y) * im.w + x.r + 1) * 4); return { d: o, w, h }; }
function pickRows(im: Img, want: number): number[] { // 길이 im.h → want 줄을 만들 원본 줄 번호 목록
  const n = im.h; if (want === n) return [...Array(n).keys()];
  const key = (x: number, y: number) => { const i = (y * im.w + x) * 4; return im.d[i + 3] >= 128 ? (im.d[i] << 16) | (im.d[i + 1] << 8) | im.d[i + 2] : -1; };
  const cost = (y: number) => { let tr = 0, df = 0; for (let x = 0; x < im.w; x++) { if (x && key(x, y) !== key(x - 1, y)) tr++; if (y + 1 < n && key(x, y) !== key(x, y + 1)) df++; } return tr + 0.5 * df; };
  const c = [...Array(n).keys()].map((y) => ({ y, c: cost(y) })).sort((a, b) => a.c - b.c);
  const k = Math.abs(want - n), picked = new Set<number>();
  for (const { y } of c) { if (picked.size >= k) break; if (picked.has(y - 1) || picked.has(y + 1)) continue; picked.add(y); }
  for (const { y } of c) { if (picked.size >= k) break; picked.add(y); }
  const out: number[] = []; for (let y = 0; y < n; y++) { if (want < n && picked.has(y)) continue; out.push(y); if (want > n && picked.has(y)) out.push(y); }
  return out;
}
function transpose(im: Img): Img { const o = Buffer.alloc(im.d.length); for (let y = 0; y < im.h; y++) for (let x = 0; x < im.w; x++) im.d.copy(o, (x * im.h + y) * 4, (y * im.w + x) * 4, (y * im.w + x) * 4 + 4); return { d: o, w: im.h, h: im.w }; }
function scaleTo(im: Img, nw: number, nh: number, smart: boolean): Img {
  let rows: number[], cols: number[];
  if (smart) { rows = pickRows(im, nh); const r1 = { d: Buffer.alloc(im.w * nh * 4), w: im.w, h: nh }; rows.forEach((sy, y) => im.d.copy(r1.d, y * im.w * 4, sy * im.w * 4, (sy + 1) * im.w * 4)); cols = pickRows(transpose(r1), nw); const o = Buffer.alloc(nw * nh * 4); for (let y = 0; y < nh; y++) cols.forEach((sx, x) => r1.d.copy(o, (y * nw + x) * 4, (y * im.w + sx) * 4, (y * im.w + sx) * 4 + 4)); return { d: o, w: nw, h: nh }; }
  const o = Buffer.alloc(nw * nh * 4), ry = im.h / nh, rx = im.w / nw;
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) { const sy = Math.min(im.h - 1, Math.floor(y * ry)), sx = Math.min(im.w - 1, Math.floor(x * rx)); im.d.copy(o, (y * nw + x) * 4, (sy * im.w + sx) * 4, (sy * im.w + sx) * 4 + 4); }
  return { d: o, w: nw, h: nh };
}
function place(front: Img, piece: Img): Img { const bb = bbox(front), o = Buffer.alloc(front.d.length), left = Math.round((bb.l + bb.r) / 2 - piece.w / 2), top = bb.b - piece.h + 1; for (let y = 0; y < piece.h; y++) for (let x = 0; x < piece.w; x++) { const i = (y * piece.w + x) * 4; if (piece.d[i + 3] < 128) continue; const X = left + x, Y = top + y; if (X < 0 || Y < 0 || X >= front.w || Y >= front.h) continue; piece.d.copy(o, (Y * front.w + X) * 4, i, i + 4); } return { d: o, w: front.w, h: front.h }; }
function fit(front: Img, ai: Img[], smart: boolean): Img[] { // ai[1..3] → 기본 키에 맞춘 옆·뒤 (fitTurn 과 같은 배율 규칙: 가장 큰 장 키 → 기본 키)
  const fb = bbox(front), bh = fb.b - fb.t + 1, crops = ai.map(crop), th = Math.max(...crops.slice(1).map((c) => c.h), crops[0].h), r = bh / th;
  return crops.slice(1).map((c) => place(front, scaleTo(c, Math.max(1, Math.round(c.w * r)), Math.max(1, Math.round(c.h * r)), smart)));
}
const brighten = (im: Img, k: number): Img => { const o = Buffer.from(im.d); for (let i = 0; i < o.length; i += 4) if (o[i + 3]) for (let c = 0; c < 3; c++) o[i + c] = Math.min(255, o[i + c] + k); return { ...im, d: o }; };
const avg = (a: number[]) => a.reduce((s, v) => s + v, 0) / (a.length || 1);

// ── 기준: LPC 화가 그림(walk.png 9칸×4줄: 0 뒤 · 1 왼쪽 · 2 정면 · 3 오른쪽) — lpc_chars.mts 와 같은 10명
const P = (s: string) => `${LPC}/${s.replace(/\//g, "_")}.png`;
const CH: Record<string, string[]> = {
  farmer: ["body/bodies/male", "feet/boots/basic/male", "legs/pants/male", "torso/armour/leather/male", "head/heads/human/male", "hair/plain/adult"],
  knight: ["body/bodies/male", "feet/armour/plate/male", "legs/pants/male", "torso/armour/plate/male", "head/heads/human/male", "hair/spiked/adult"],
  ranger: ["body/bodies/female", "legs/pants/thin", "torso/armour/leather/female", "head/heads/human/female", "hair/long/adult"],
  paladin: ["body/bodies/female", "legs/pants/thin", "torso/armour/plate/female", "head/heads/human/female", "hair/bob/adult"],
  brute: ["body/bodies/muscular", "legs/pantaloons/male", "head/heads/human/male", "hair/messy1/adult"],
  orc: ["body/bodies/male", "feet/boots/basic/male", "legs/pants/male", "torso/chainmail/male", "head/heads/orc/male"],
  bones: ["body/bodies/male", "feet/armour/plate/male", "legs/pants/male", "torso/armour/plate/male", "head/heads/skeleton/adult"],
  goblin: ["body/bodies/male", "feet/shoes/basic/male", "legs/pantaloons/male", "torso/armour/leather/male", "head/heads/goblin/adult"],
  squire: ["body/bodies/male", "feet/shoes/basic/male", "legs/pantaloons/male", "torso/chainmail/male", "head/heads/human/male", "hair/messy1/adult"],
  scout: ["body/bodies/female", "legs/pants/thin", "torso/armour/leather/female", "head/heads/human/female", "hair/spiked/adult"],
};
const lpcTones: number[] = [], lpcDbl: number[] = [];
for (const layers of Object.values(CH)) {
  const sheet = await load(await sharp({ create: { width: 576, height: 256, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite(layers.filter((s) => existsSync(P(s))).map((s) => ({ input: P(s) }))).png().toBuffer());
  const cell = (row: number): Img => { const o = Buffer.alloc(64 * 64 * 4); for (let y = 0; y < 64; y++) sheet.d.copy(o, y * 64 * 4, ((row * 64 + y) * 576) * 4, ((row * 64 + y) * 576 + 64) * 4); return { d: o, w: 64, h: 64 }; };
  const fr = cell(2);
  for (const r of [3, 0, 1]) { lpcTones.push(tone(fr, cell(r))); lpcDbl.push(doubledDetail(cell(r))); }
}
const sorted = [...lpcTones].sort((a, b) => a - b), TONE_OK = q(sorted, 0.9);
console.log(`기준 LPC 10명 옆·뒤 30장: 톤 거리 중앙 ${q(sorted, 0.5).toFixed(1)} · 90분위 ${TONE_OK.toFixed(1)} (통과 문턱) · 무늬 두 줄 평균 ${(avg(lpcDbl) * 100).toFixed(1)}%`);

// ── 팩
const rows: { n: string; m: string; tone: number; dbl: number; base: number; pass: boolean }[] = [];
for (const n of readdirSync(PACK).filter((x) => existsSync(`${PACK}/${x}/turn-orig-1x.png`))) {
  const front = await load(`${PACK}/${n}/front.png`);
  let ai = cellsOf(await load(`${PACK}/${n}/turn-orig-1x.png`), 4);
  if (SAB) ai = ai.map((c, i) => (i ? brighten(c, 40) : c));
  const base = doubledDetail(front);
  const variants: Record<string, Img[]> = {};
  variants.now = fit(front, ai, false);
  if (SAB) variants.now = variants.now.map((f) => place(front, scaleTo(crop(f), Math.round(crop(f).w * 1.2), Math.round(crop(f).h * 1.2), false)));
  variants.tone = variants.now.map((f) => toneMatch(front, f));
  variants["tone+smart"] = fit(front, ai, true).map((f) => toneMatch(front, f));
  for (const [m, fs] of Object.entries(variants)) {
    const t = avg(fs.map((f) => tone(front, f))), d = avg(fs.map(doubledDetail));
    rows.push({ n, m, tone: t, dbl: d, base, pass: t <= TONE_OK && d <= base + 0.02 });
    if (WRITE && !SAB) { mkdirSync(`${PACK}/${n}/turn-try`, { recursive: true }); const sh = await sharp({ create: { width: front.w * 4, height: front.h, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } }).composite([front, ...fs].map((f, i) => ({ input: f.d, raw: { width: f.w, height: f.h, channels: 4 as const }, left: i * front.w, top: 0 }))).png().toBuffer(); writeFileSync(`${PACK}/${n}/turn-try/${m}-1x.png`, sh); }
  }
}
console.log(`\n${SAB ? "(심은 고장) " : ""}이름       방식         톤거리  무늬두줄(기본)  통과`);
for (const r of rows) console.log(`${r.n.padEnd(10)} ${r.m.padEnd(11)} ${r.tone.toFixed(1).padStart(6)}  ${(r.dbl * 100).toFixed(0).padStart(4)}% (${(r.base * 100).toFixed(0)}%)   ${r.pass ? "✓" : "✗"}`);
for (const m of ["now", "tone", "tone+smart"]) { const rs = rows.filter((r) => r.m === m); console.log(`${m.padEnd(11)} 통과 ${rs.filter((r) => r.pass).length}/${rs.length} · 톤 평균 ${avg(rs.map((r) => r.tone)).toFixed(1)} · 무늬 두 줄 평균 ${(avg(rs.map((r) => r.dbl)) * 100).toFixed(1)}%`); }
if (!SAB) writeFileSync(`engine/work/realdot/motion/turn_tone-result.json`, JSON.stringify({ at: new Date().toISOString(), TONE_OK, lpc: { tones: lpcTones, dbl: lpcDbl }, rows }, null, 1));
