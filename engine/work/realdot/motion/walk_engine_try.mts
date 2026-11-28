// 11-28 엔진 v3: v2 값(배우는 5명에서 찾음) + 몸 흔들기 bob 1·sway 1 — 화가 걷기 칸 비교에서 직접 잰 값(가장 든 장에서 윗몸이 디딘 발 쪽 1칸·아래 1칸).
// 자(±1칸 너그러움)는 1칸 몸 흔들기를 못 본다 → 점수로 고르지 않고 잰 값을 넣는다. 점수는 떨어지지 않는지만 본다.
// 우리 팩 캐릭터(itch-pack6)에 걸어 GIF 로 — 사장님 눈. 돈 0.
//   npx tsx engine/work/realdot/motion/walk_engine_try.mts
import sharp from "sharp";
import { readFileSync, writeFileSync, mkdirSync, readdirSync } from "node:fs";
process.argv.length = 2; // walk_engine 이 가져올 때 값 찾기를 다시 안 돌게 — 아래에서 함수만 쓴다
const R = JSON.parse(readFileSync("engine/work/realdot/motion/walk_engine-result.json", "utf8"));
const { walkV1 } = await import("./walk_engine_fn.mts");
const { teacher } = await import("./codewalk_bench_lib.mts");
const { gifOf } = await import("../../../../src/lib/pixel/frames");
const load = async (p: string) => { const { data, info } = await sharp(p).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, w: info.width, h: info.height }; };
const cellsOf = (s: { data: Buffer; w: number; h: number }, n: number) => Array.from({ length: n }, (_, k) => { const W = s.w / n, b = Buffer.alloc(W * s.h * 4); for (let y = 0; y < s.h; y++) s.data.copy(b, y * W * 4, (y * s.w + k * W) * 4, (y * s.w + (k + 1) * W) * 4); return b; });
const v2 = R.best.p, v3 = { ...v2, bob: 1, sway: 1 };
const CH = "C:/Users/az518/Desktop/두근도트-스레드/selflearn/chars";
let a = 0, b = 0;
for (const n of R.TEST) { const base = await load(`${CH}/${n}/front.png`), truth = cellsOf(await load(`${CH}/${n}/truth-1x.png`), 8); a += teacher(base, truth, walkV1(base, v2)).total; b += teacher(base, truth, walkV1(base, v3)).total; }
console.log(`시험 5명 v2 ${(a / 5).toFixed(1)} · v3(몸 흔들기 넣음) ${(b / 5).toFixed(1)}`);
const P6 = "C:/Users/az518/Desktop/두근도트-스레드/itch-pack6", OUT = "C:/Users/az518/Desktop/두근도트-스레드/selflearn/engine-v3";
mkdirSync(OUT, { recursive: true });
for (const n of ["knight", "mage", "rogue", "goblin", "merchant", "skeleton"]) {
  const base = await load(`${P6}/${n}/front.png`);
  const fr = walkV1(base, { ...v3, ext: Math.max(1, Math.round(v3.ext * base.h / 64)), lift: Math.max(1, Math.round(v3.lift * base.h / 64)), stance: Math.max(1, Math.round((v3.stance ?? 0) * base.h / 64)) });
  const set = { frames: [], cellW: base.w, cellH: base.h, bg: null, how: "grid" as const };
  writeFileSync(`${OUT}/${n}.gif`, await gifOf(fr, set, { scale: Math.max(1, Math.floor(384 / base.h)), ms: 120 }));
}
console.log("GIF →", OUT);
