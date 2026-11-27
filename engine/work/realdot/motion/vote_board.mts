// 11-27 선생 맞추기용 투표판(돈 0): 저장해 둔 AI 4장으로 방식 셋을 다시 만들어 10쌍을 한 영상에.
//   npx tsx vote_board.mts   → 두근도트-스레드/selflearn/vote-board.mp4 + vote-key.json(답지 — 사장님께 안 보임)
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
const { hybridWalk } = await import("../../../../src/lib/pixel/rigwalk");
const { puppetWalk } = await import("../../../../src/lib/pixel/puppet");
const D = "C:/Users/az518/Desktop/두근도트-스레드", OUT = `${D}/selflearn`;
const FF = "C:/Users/az518/Desktop/ai-workforce/node_modules/ffmpeg-static/ffmpeg.exe";
type Img = { data: Buffer; w: number; h: number };
const load = async (p: string): Promise<Img> => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const chars: Record<string, string> = { mage: `${D}/itch-pack4/mage/front.png`, knight: `${D}/itch-pack4/knight/front.png`, king: `${D}/rival/king/front.png` };
const ai: Record<string, string> = { "mage:head": "mage/walk-head", "mage:C": "mage/walk-C", "knight:head": "knight/walk-head", "knight:C": "knight/walk-C", "knight:keep": "knight/walk-keep", "king:C": "custom/walk-C", "king:k2": "custom/walk-k2" };
const bases: Record<string, Img> = {}; for (const [k, p] of Object.entries(chars)) bases[k] = await load(p);
function make(id: string): { frames: Buffer[]; w: number; h: number } {
  const [c, m, a] = id.split(":"), base = bases[c];
  if (m === "puppet") return { frames: puppetWalk(base).frames, w: base.w, h: base.h };
  const j = JSON.parse(readFileSync(`${D}/rival/${ai[`${c}:${a}`]}-ai.json`, "utf8")), cuts = j.cuts.map((x: string) => Buffer.from(x, "base64"));
  const full = hybridWalk(base, cuts, j.w, j.h)!;
  if (m === "four") return { frames: full.frames, w: base.w, h: base.h };
  const W = base.w, H = base.h;
  const sp = full.frames.map((f) => { let bot = -1; for (let y = H - 1; y >= 0 && bot < 0; y--) for (let x = 0; x < W; x++) if (f[(y * W + x) * 4 + 3]) { bot = y; break; } let l = 1e9, r = -1; for (let y = bot - 2; y <= bot; y++) for (let x = 0; x < W; x++) if (f[(y * W + x) * 4 + 3]) { l = Math.min(l, x); r = Math.max(r, x); } return r - l + 1; });
  const w = sp.indexOf(Math.max(...sp));
  return { frames: hybridWalk(base, [w, (w + 1) % 4, (w + 3) % 4].map((i) => cuts[i]), j.w, j.h, { mirrorHalf: true })!.frames, w: W, h: H };
}
// 10쌍 — 이미 답을 아는 쌍(사이트 vs 꼭두각시)은 둘만 넣어 자 확인용, 나머지는 모르는 쌍
const pairs: [string, string][] = [
  ["mage:site:head", "mage:four:head"], ["mage:site:head", "mage:site:C"], ["mage:four:C", "mage:puppet"],
  ["knight:site:head", "knight:site:C"], ["knight:site:keep", "knight:site:C"], ["knight:four:head", "knight:puppet"],
  ["king:site:C", "king:site:k2"], ["king:four:C", "king:four:k2"], ["king:site:k2", "king:puppet"], ["knight:site:head", "knight:four:C"],
];
let seed = 1127; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const key = pairs.map(([a, b]) => (rnd() < 0.5 ? [a, b] : [b, a]) as [string, string]);
const CELL = 200, GAP = 16, LAB = 34, PW = CELL * 2 + GAP, COLS = 2, ROWS = 5, MARGIN = 24;
const WW = COLS * PW + (COLS + 1) * MARGIN * 2, HH = ROWS * (CELL + LAB + MARGIN) + MARGIN;
const sets = key.map(([a, b]) => [make(a), make(b)]);
const TMP = `${OUT}/_frames`; rmSync(TMP, { recursive: true, force: true }); mkdirSync(TMP, { recursive: true });
const svgText = (t: string, w: number) => Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${LAB}"><text x="${w / 2}" y="26" font-family="Arial" font-weight="bold" font-size="24" fill="#222" text-anchor="middle">${t}</text></svg>`);
const T = 12 * 3; // 4장·6장 모두 맞는 12박자 × 3바퀴
for (let t = 0; t < T; t++) {
  const comps: sharp.OverlayOptions[] = [];
  for (let p = 0; p < sets.length; p++) {
    const col = p % COLS, row = Math.floor(p / COLS), x0 = MARGIN * 2 + col * (PW + MARGIN * 2), y0 = MARGIN + row * (CELL + LAB + MARGIN);
    for (let s = 0; s < 2; s++) {
      const set = sets[p][s], f = set.frames[t % set.frames.length], sc = Math.floor(CELL / Math.max(set.w, set.h));
      const img = await sharp(f, { raw: { width: set.w, height: set.h, channels: 4 } }).resize(set.w * sc, set.h * sc, { kernel: "nearest" }).png().toBuffer();
      const x = x0 + s * (CELL + GAP);
      comps.push({ input: { create: { width: CELL, height: CELL, channels: 4, background: "#e9e6df" } }, left: x, top: y0 + LAB });
      comps.push({ input: img, left: x + Math.floor((CELL - set.w * sc) / 2), top: y0 + LAB + Math.floor((CELL - set.h * sc) / 2) });
      comps.push({ input: svgText(`${p + 1}${s ? "B" : "A"}`, CELL), left: x, top: y0 });
    }
  }
  await sharp({ create: { width: WW, height: HH, channels: 4, background: "#ffffff" } }).composite(comps).png().toFile(`${TMP}/${String(t).padStart(3, "0")}.png`);
}
execFileSync(FF, ["-y", "-loglevel", "error", "-framerate", String(1000 / 180), "-i", `${TMP}/%03d.png`, "-vf", "scale=trunc(iw/2)*2:trunc(ih/2)*2", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", "30", `${OUT}/vote-board.mp4`]);
rmSync(TMP, { recursive: true, force: true });
writeFileSync(`${OUT}/vote-key.json`, JSON.stringify(key.map(([a, b], i) => ({ n: i + 1, A: a, B: b })), null, 1));
console.log(`${OUT}/vote-board.mp4 · ${WW}x${HH}`);
