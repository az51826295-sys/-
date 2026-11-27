// 11-27 사장님 "스스로 학습": 걷기 방식 고르기를 기계 혼자 배운다(사람 반응 X).
//   npx tsx selflearn.mts test                       사장님 투표 3판으로 자가 맞나(돈 0)
//   npx tsx selflearn.mts round <png> <png> ...      한 바퀴(그림마다 AI 1판 ≈ 26원)
//
// **잠근 채점(숫자 보기 전에 얼림, 11-27 19:40)** — 방식마다 0~4점, 같으면 이웃 장 바뀐 칸이 적은 쪽:
//   ① 다리가 움직인다   발 폭(아래 3줄) 최대-최소 ≥ 문(사이트와 같은 식: max(4, 키/9))
//   ② 번갈아 딛는다     발 중심이 기본 그림 발 중심의 양쪽으로 각각 1칸 이상 간다
//   ③ 몸이 그대로       엉덩이 위가 기본 그림과 다른 칸 ≤ 10%(±2칸 옮겨 가장 잘 맞춘 뒤 — 출렁임은 벌하지 않는다)
//                       10% = 우리 머리만 섞기(≈0%)와 라이벌 얼굴 변화(34~72%, 11-26) 사이
//   ④ 깨끗하다          기본 그림에 없는 색 ≤ 2% · 떨어진 점(3칸 이하) ≤ 장수
// **배움 규칙**: 그림 특징 묶음(대칭·다리 틈·크기)마다 이긴 방식을 센다. 지금 고르는 방식보다 이긴 판이 많고 맞대결 5판 이상이면 바꾼다.
// **시험지**: 사장님 11-27 투표(마법사·기사·왕 모두 사이트 방식). 자가 이걸 틀리면 배운 것을 버린다.
import sharp from "sharp";
import { readFileSync, writeFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
process.chdir("C:/Users/az518/Desktop/ai-workforce");
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim(); }
process.env.PIXEL_MOTION_MOCK = "";
const { hybridWalk, lowerSymmetry, findLegs } = await import("../../../../src/lib/pixel/rigwalk");
const { puppetWalk } = await import("../../../../src/lib/pixel/puppet");
const { sheetOf, gifOf } = await import("../../../../src/lib/pixel/motion");
const D = "C:/Users/az518/Desktop/두근도트-스레드";
const HERE = "engine/work/realdot/motion";
const LEDGER = `${HERE}/selflearn-ledger.jsonl`, RULES = `${HERE}/selflearn-rules.json`;
type Img = { data: Buffer; w: number; h: number };
type Method = "site" | "four" | "puppet";

// ---------- 자 ----------
const op = (f: Buffer, W: number, x: number, y: number) => f[(y * W + x) * 4 + 3] > 0;
const col = (f: Buffer, W: number, x: number, y: number) => { const i = (y * W + x) * 4; return f[i + 3] ? (f[i] << 16) | (f[i + 1] << 8) | f[i + 2] : -1; };
function box(f: Buffer, W: number, H: number) { let top = -1, bot = -1; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (op(f, W, x, y)) { if (top < 0) top = y; bot = y; } return { top, bot }; }
function feet(f: Buffer, W: number, H: number) { const { bot } = box(f, W, H); let l = 1e9, r = -1, sx = 0, n = 0; for (let y = bot - 2; y <= bot; y++) for (let x = 0; x < W; x++) if (op(f, W, x, y)) { l = Math.min(l, x); r = Math.max(r, x); sx += x; n++; } return { spread: r - l + 1, cx: n ? sx / n : W / 2 }; }
function score(base: Img, frames: Buffer[], W: number, H: number) {
  const b = base.data, bb = box(b, W, H), bh = bb.bot - bb.top + 1;
  const need = Math.max(4, Math.round(bh / 9));
  const hip = findLegs(b, W, H)?.hip ?? Math.round(bb.top + bh * 0.55);
  const ft = frames.map((f) => feet(f, W, H)), bf = feet(b, W, H);
  const move = Math.max(...ft.map((v) => v.spread)) - Math.min(...ft.map((v) => v.spread));
  const sides = ft.map((v) => v.cx - bf.cx);
  const alt = Math.max(...sides) >= 1 && Math.min(...sides) <= -1;
  let upN = 0; for (let y = 0; y < hip; y++) for (let x = 0; x < W; x++) if (op(b, W, x, y)) upN++;
  const bodyPct = frames.map((f) => { let best = 1e9; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { let d = 0; for (let y = 0; y < hip; y++) for (let x = 0; x < W; x++) { const X = x + dx, Y = y + dy; const c = X < 0 || Y < 0 || X >= W || Y >= H ? -1 : col(f, W, X, Y); if (c !== col(b, W, x, y)) d++; } best = Math.min(best, d); } return best / Math.max(1, upN) * 100; });
  const body = bodyPct.reduce((s, v) => s + v, 0) / bodyPct.length;
  const pal = new Set<number>(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = col(b, W, x, y); if (c >= 0) pal.add(c); }
  let off = 0, tot = 0, specks = 0, ch = 0, chT = 0;
  frames.forEach((f, k) => {
    const g = frames[(k + 1) % frames.length], seen = new Uint8Array(W * H), sizes: number[] = [];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = col(f, W, x, y); if (c >= 0 || col(g, W, x, y) >= 0) { chT++; if (c !== col(g, W, x, y)) ch++; } if (c < 0) continue; tot++; if (!pal.has(c)) off++;
      if (seen[y * W + x]) continue; const st = [[x, y]]; seen[y * W + x] = 1; let n = 0; while (st.length) { const [a, c2] = st.pop()!; n++; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = a + dx, Y = c2 + dy; if (X < 0 || Y < 0 || X >= W || Y >= H || seen[Y * W + X] || !op(f, W, X, Y)) continue; seen[Y * W + X] = 1; st.push([X, Y]); } } sizes.push(n); }
    const big = Math.max(...sizes); specks += sizes.filter((n) => n <= 3 && n < big).length;
  });
  const offPct = off / Math.max(1, tot) * 100, flicker = ch / Math.max(1, chT) * 100;
  const pts = { 움직임: move >= need, 번갈아: alt, 몸: body <= 10, 깨끗: offPct <= 2 && specks <= frames.length };
  return { total: Object.values(pts).filter(Boolean).length, pts, move, need, sides: [Math.min(...sides), Math.max(...sides)].map((v) => +v.toFixed(1)), body: +body.toFixed(1), offPct: +offPct.toFixed(1), specks, flicker: +flicker.toFixed(1) };
}
const better = (a: ReturnType<typeof score>, b: ReturnType<typeof score>) => a.total !== b.total ? a.total > b.total : a.flicker < b.flicker;

// ---------- 방식(같은 AI 4장에서 셋을 공짜로) ----------
function candidates(base: Img, cuts: Buffer[] | null, aw: number, ah: number): Partial<Record<Method, Buffer[]>> {
  const out: Partial<Record<Method, Buffer[]>> = {};
  const p = puppetWalk(base); if (p.frames.length) out.puppet = p.frames;
  if (cuts) {
    const full = hybridWalk(base, cuts, aw, ah);
    if (full?.frames.length) {
      out.four = full.frames;
      const sp = full.frames.map((f) => feet(f, base.w, base.h).spread), w = sp.indexOf(Math.max(...sp));
      const h = hybridWalk(base, [w, (w + 1) % 4, (w + 3) % 4].map((i) => cuts[i]), aw, ah, { mirrorHalf: true });
      if (h?.frames.length) out.site = h.frames;
    }
  }
  return out;
}
function judge(base: Img, c: Partial<Record<Method, Buffer[]>>) {
  const s: Partial<Record<Method, ReturnType<typeof score>>> = {};
  for (const [m, fr] of Object.entries(c) as [Method, Buffer[]][]) s[m] = score(base, fr, base.w, base.h);
  const ms = Object.keys(s) as Method[];
  const win = ms.reduce((a, m) => (better(s[m]!, s[a]!) ? m : a), ms[0]);
  return { s, win };
}
const feat = (base: Img) => { const sym = lowerSymmetry(base.data, base.w, base.h), legs = !!findLegs(base.data, base.w, base.h), bb = box(base.data, base.w, base.h); return { sym: +sym.toFixed(2), legs, big: bb.bot - bb.top + 1 >= 40 }; };
const bucket = (f: ReturnType<typeof feat>) => `${f.sym >= 0.8 ? "대칭" : "비대칭"}·${f.legs ? "다리틈" : "덮임"}·${f.big ? "큼" : "작음"}`;
const load = async (p: string): Promise<Img> => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const line = (m: string, r: ReturnType<typeof score>) => `${m.padEnd(6)} ${r.total}점 [${Object.entries(r.pts).map(([k, v]) => (v ? k : "✗" + k)).join(" ")}] 움직임 ${r.move}/${r.need} 발 ${r.sides.join("~")} 몸 ${r.body}% 없는색 ${r.offPct}% 점 ${r.specks} 반짝 ${r.flicker}%`;

const mode = process.argv[2];
if (mode === "test") {
  const owner: [string, string, string][] = [
    ["mage", `${D}/itch-pack4/mage/front.png`, `${D}/rival/mage/walk-head-ai.json`],
    ["knight", `${D}/itch-pack4/knight/front.png`, `${D}/rival/knight/walk-head-ai.json`],
    ["king", `${D}/rival/king/front.png`, `${D}/rival/custom/walk-C-ai.json`],
  ];
  let agree = 0;
  for (const [n, png, aj] of owner) {
    const base = await load(png), j = JSON.parse(readFileSync(aj, "utf8"));
    const c = candidates(base, j.cuts.map((x: string) => Buffer.from(x, "base64")), j.w, j.h), r = judge(base, c);
    console.log(`\n${n} (${bucket(feat(base))}) → 자가 고른 것: ${r.win} · 사장님: site ${r.win === "site" ? "✓" : "✗"}`);
    for (const [m, v] of Object.entries(r.s)) console.log("  " + line(m, v!));
    if (r.win === "site") agree++;
  }
  console.log(`\n시험지 ${agree}/3`);
} else if (mode === "round") {
  const { makeWalk } = await import("../../../../src/lib/pixel/walk");
  const rules: Record<string, Method> = existsSync(RULES) ? JSON.parse(readFileSync(RULES, "utf8")) : {};
  let usd = 0;
  for (const png of process.argv.slice(3)) {
    const base = await load(png), f = feat(base), k = bucket(f), pred: Method = rules[k] ?? "site";
    const w = await makeWalk(readFileSync(png), { maxTries: 1 });
    usd += w.usd;
    const c = candidates(base, w.ai?.cuts ?? null, w.ai?.w ?? 0, w.ai?.h ?? 0), r = judge(base, c);
    const name = png.split(/[\\/]/).slice(-2).join("/");
    console.log(`\n${name} (${k}) 예측 ${pred} → 이긴 것 ${r.win} ${pred === r.win ? "✓" : "✗"} · $${w.usd.toFixed(4)}`);
    for (const [m, v] of Object.entries(r.s)) console.log("  " + line(m, v!));
    appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), src: name, bucket: k, feat: f, pred, win: r.win, scores: Object.fromEntries(Object.entries(r.s).map(([m, v]) => [m, { total: v!.total, flicker: v!.flicker }])), usd: w.usd }) + "\n");
    const out = `${D}/selflearn/${name.replace(/[\\/]/g, "_").replace(/\.png$/, "")}`; mkdirSync(out, { recursive: true });
    for (const [m, fr] of Object.entries(c) as [Method, Buffer[]][]) { const set = { frames: [], cellW: base.w, cellH: base.h, bg: null, how: "grid" } as never; writeFileSync(`${out}/${m}.gif`, await gifOf(fr, set, { scale: 6, ms: 180 })); writeFileSync(`${out}/${m}-1x.png`, await sheetOf(fr, set)); }
  }
  // 배우기: 묶음마다 이긴 수
  const rows = readFileSync(LEDGER, "utf8").trim().split("\n").map((l) => JSON.parse(l));
  const next = { ...rules }; const notes: string[] = [];
  for (const k of new Set(rows.map((r) => r.bucket as string))) {
    const rs = rows.filter((r) => r.bucket === k), cur: Method = rules[k] ?? "site";
    const wins = new Map<Method, number>(); for (const r of rs) wins.set(r.win, (wins.get(r.win) ?? 0) + 1);
    const top = [...wins].sort((a, b) => b[1] - a[1])[0];
    const ok = top[0] !== cur && top[1] > (wins.get(cur) ?? 0) && rs.length >= 5;
    notes.push(`${k}: ${rs.length}판 · ${[...wins].map(([m, n]) => `${m} ${n}`).join(" · ")} → ${ok ? `${cur} → ${top[0]} 로 바꿈` : `${cur} 그대로${rs.length < 5 ? "(5판 안 됨)" : ""}`}`);
    if (ok) next[k] = top[0];
  }
  writeFileSync(RULES, JSON.stringify(next, null, 1));
  const hit = rows.filter((r) => r.pred === r.win).length;
  console.log(`\n이번 바퀴 $${usd.toFixed(4)} · 예측 맞힘 누적 ${hit}/${rows.length}\n${notes.join("\n")}`);
}
