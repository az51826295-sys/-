// 11-27 스스로 배우기 2 — **선생 = 화가가 그린 진짜 걷기(LPC)**, 사람 손 없음.
//   npx tsx selflearn2.mts [이름...]     (없으면 chars/ 전부) — 그림마다 AI 1판(≈26원), 나머지 계산 0원
//
// **잠근 선생 점수(숫자 보기 전에 얼림, 11-27 19:55)** 0~100:
//   두 장의 닮음 = ½·모양 겹침(IoU) + ½·겹친 칸 중 색이 가까운(RGB 거리 < 48) 비율, ±1칸 옮겨 가장 잘 맞춘 값.
//   점수 = 100 × ½[ 진짜 각 장 → 우리 가장 닮은 장 평균  +  우리 각 장 → 진짜 가장 닮은 장 평균 ]
//          (앞쪽: 화가가 그린 자세를 우리가 갖고 있나 · 뒤쪽: 화가가 안 그린 엉뚱한 자세가 없나)
//   아랫몸(엉덩이 아래)과 윗몸을 따로 내서 평균.
// **자 점검(같이 돈다)**: 진짜 자신 = 100 이어야, "가만히 서 있기"(서 있는 장 반복)보다 진짜가 높아야. 아니면 그 판은 무효.
// **배움 규칙**: 특징 묶음마다 이긴 방식을 센다. 지금 고르는 방식보다 이긴 판이 많고 그 묶음이 5판 이상이면 바꾼다. "가만히"보다 못한 방식은 이겨도 안 센다.
import sharp from "sharp";
import { readFileSync, writeFileSync, appendFileSync, existsSync, readdirSync } from "node:fs";
process.chdir("C:/Users/az518/Desktop/ai-workforce");
for (const l of readFileSync(".env.local", "utf8").split(/\r?\n/)) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim(); }
process.env.PIXEL_MOTION_MOCK = "";
const { hybridWalk, lowerSymmetry, findLegs } = await import("../../../../src/lib/pixel/rigwalk");
const { puppetWalk } = await import("../../../../src/lib/pixel/puppet");
const { makeWalk } = await import("../../../../src/lib/pixel/walk");
const { sheetOf, gifOf } = await import("../../../../src/lib/pixel/motion");
const CH = "C:/Users/az518/Desktop/두근도트-스레드/selflearn/chars", HERE = "engine/work/realdot/motion";
const LEDGER = `${HERE}/selflearn2-ledger.jsonl`, RULES = `${HERE}/selflearn2-rules.json`;
type Img = { data: Buffer; w: number; h: number };
type Method = "site" | "four" | "puppet";
const load = async (p: string): Promise<Img> => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const cellsOf = (s: Img, n: number) => Array.from({ length: n }, (_, k) => { const W = s.w / n, b = Buffer.alloc(W * s.h * 4); for (let y = 0; y < s.h; y++) s.data.copy(b, y * W * 4, (y * s.w + k * W) * 4, (y * s.w + (k + 1) * W) * 4); return b; });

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
    const s = uni ? 0.5 * inter / uni + 0.5 * (inter ? close / inter : 0) : 1;
    best = Math.max(best, s);
  }
  return best;
}
function teacher(base: Img, truth: Buffer[], ours: Buffer[]) {
  const W = base.w, H = base.h, hip = findLegs(base.data, W, H)?.hip ?? Math.round(H * 0.7);
  const part = (y0: number, y1: number) => {
    const fwd = truth.map((t) => Math.max(...ours.map((o) => sim(t, o, W, y0, y1)))), back = ours.map((o) => Math.max(...truth.map((t) => sim(o, t, W, y0, y1))));
    return 100 * 0.5 * (fwd.reduce((s, v) => s + v, 0) / fwd.length + back.reduce((s, v) => s + v, 0) / back.length);
  };
  const lo = part(hip, H), up = part(0, hip);
  return { total: +((lo + up) / 2).toFixed(1), lo: +lo.toFixed(1), up: +up.toFixed(1) };
}
const spread = (f: Buffer, W: number, H: number) => { let bot = -1; for (let y = H - 1; y >= 0 && bot < 0; y--) for (let x = 0; x < W; x++) if (f[(y * W + x) * 4 + 3]) { bot = y; break; } let l = 1e9, r = -1; for (let y = bot - 2; y <= bot; y++) for (let x = 0; x < W; x++) if (f[(y * W + x) * 4 + 3]) { l = Math.min(l, x); r = Math.max(r, x); } return r - l + 1; };
function candidates(base: Img, cuts: Buffer[] | null, aw: number, ah: number) {
  const out: Partial<Record<Method, Buffer[]>> = {};
  const p = puppetWalk(base); if (p.frames.length) out.puppet = p.frames;
  if (cuts) {
    const full = hybridWalk(base, cuts, aw, ah);
    if (full?.frames.length) {
      out.four = full.frames;
      const sp = full.frames.map((f) => spread(f, base.w, base.h)), w = sp.indexOf(Math.max(...sp));
      const h = hybridWalk(base, [w, (w + 1) % 4, (w + 3) % 4].map((i) => cuts[i]), aw, ah, { mirrorHalf: true });
      if (h?.frames.length) out.site = h.frames;
    }
  }
  return out;
}
const feat = (b: Img) => { const sym = lowerSymmetry(b.data, b.w, b.h), legs = !!findLegs(b.data, b.w, b.h); let top = -1, bot = -1; for (let y = 0; y < b.h; y++) for (let x = 0; x < b.w; x++) if (b.data[(y * b.w + x) * 4 + 3]) { if (top < 0) top = y; bot = y; } return { sym: +sym.toFixed(2), legs, big: bot - top + 1 >= 40 }; };
const bucket = (f: ReturnType<typeof feat>) => `${f.sym >= 0.8 ? "대칭" : "비대칭"}·${f.legs ? "다리틈" : "덮임"}·${f.big ? "큼" : "작음"}`;

const names = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(CH).filter((n) => !n.startsWith("_"));
const rules: Record<string, Method> = existsSync(RULES) ? JSON.parse(readFileSync(RULES, "utf8")) : {};
let usd = 0;
for (const n of names) {
  const t0 = Date.now();
  const base = await load(`${CH}/${n}/front.png`), truth = cellsOf(await load(`${CH}/${n}/truth-1x.png`), 8);
  const f = feat(base), k = bucket(f), pred: Method = rules[k] ?? "site";
  // 자 점검
  const self = teacher(base, truth, truth).total, still = teacher(base, truth, Array(6).fill(base.data)).total;
  const valid = self > 99 && self > still;
  const w = await makeWalk(readFileSync(`${CH}/${n}/front.png`), { maxTries: 1 });
  usd += w.usd;
  if (w.ai) writeFileSync(`${CH}/${n}/ai.json`, JSON.stringify({ w: w.ai.w, h: w.ai.h, cuts: w.ai.cuts.map((x) => x.toString("base64")) }));
  console.log(`  [${w.how}] ${w.facts.join(" · ").slice(0, 300)}`);
  const c = candidates(base, w.ai?.cuts ?? null, w.ai?.w ?? 0, w.ai?.h ?? 0);
  const sc: Partial<Record<Method, ReturnType<typeof teacher>>> = {};
  for (const [m, fr] of Object.entries(c) as [Method, Buffer[]][]) {
    sc[m] = teacher(base, truth, fr);
    const set = { frames: [], cellW: base.w, cellH: base.h, bg: null, how: "grid" } as never;
    writeFileSync(`${CH}/${n}/${m}.gif`, await gifOf(fr, set, { scale: 4, ms: 150 }));
  }
  const ms = (Object.keys(sc) as Method[]).filter((m) => sc[m]!.total > still);
  const win = ms.length ? ms.reduce((a, m) => (sc[m]!.total > sc[a]!.total ? m : a), ms[0]) : null;
  console.log(`\n${n} (${k}) 자 점검 진짜 ${self}·가만히 ${still}${valid ? "" : " → 무효"} · 예측 ${pred} → 이긴 것 ${win ?? "없음(전부 가만히 이하)"} ${win === pred ? "✓" : "✗"} · $${w.usd.toFixed(4)} · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
  for (const [m, v] of Object.entries(sc)) console.log(`  ${m.padEnd(6)} ${v!.total} (아래 ${v!.lo} · 위 ${v!.up})`);
  appendFileSync(LEDGER, JSON.stringify({ at: new Date().toISOString(), src: n, bucket: k, feat: f, pred, win, valid, still, scores: sc, usd: w.usd, how: w.how }) + "\n");
}
const rows = readFileSync(LEDGER, "utf8").trim().split("\n").map((l) => JSON.parse(l)).filter((r) => r.valid);
const next = { ...rules }; const notes: string[] = [];
for (const k of new Set(rows.map((r) => r.bucket as string))) {
  const rs = rows.filter((r) => r.bucket === k), cur: Method = rules[k] ?? "site";
  const wins = new Map<string, number>(); for (const r of rs) if (r.win) wins.set(r.win, (wins.get(r.win) ?? 0) + 1);
  const top = [...wins].sort((a, b) => b[1] - a[1])[0];
  const ok = !!top && top[0] !== cur && top[1] > (wins.get(cur) ?? 0) && rs.length >= 5;
  notes.push(`${k}: ${rs.length}판 · ${[...wins].map(([m, v]) => `${m} ${v}`).join(" · ") || "이긴 방식 없음"} → ${ok ? `${cur} → ${top[0]} 로 바꿈` : `${cur} 그대로${rs.length < 5 ? "(5판 안 됨)" : ""}`}`);
  if (ok) next[k] = top[0] as Method;
}
writeFileSync(RULES, JSON.stringify(next, null, 1));
const hit = rows.filter((r) => r.pred === r.win).length;
console.log(`\n이번 바퀴 $${usd.toFixed(4)} · 예측 맞힘 누적 ${hit}/${rows.length}\n${notes.join("\n")}`);
