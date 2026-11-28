// 11-28 결정적 시험: 그림 AI 가 **우리 마네킹의 자세·크기를 그대로 둔 채** 옷·장비를 입힐 수 있나(한 판 ≈ 30원).
// 되면: 마네킹과 달라진 칸 = 장비 → 부위에 붙여 같이 움직인다(장비 층). 안 되면 이 길은 다시 생각.
//   npx tsx engine/tools/rookery_env.mts engine/work/realdot/motion/dress_test.mts
// **잠근 통과(숫자 보기 전)**: 옷 입힌 그림을 1배 격자로 다시 읽어 마네킹과 바닥·가운데를 맞췄을 때
//   ① 키 차이 ≤ 2칸 ② 마네킹 맨살(머리·손·발 칸) 중 입힌 그림에서도 칠해진 칸 ≥ 90%(자세가 그대로) ③ 마네킹 밖으로 나온 칸이 장비(칼·방패) 말고는 적다 — 눈으로.
import sharp from "sharp";
import { readFileSync, writeFileSync } from "node:fs";
const { createImageProvider } = await import("../../../../src/lib/providers/images");
const { costOf } = await import("../../../../src/lib/costs/pricing");
const { realDot } = await import("../../../../src/lib/pixel/realdot");
const { findFrames, cutFrames, dropBgSpecks, PIXEL_BG } = await import("../../../../src/lib/pixel/frames");
const D = "C:/Users/az518/Desktop/두근도트-스레드/mannequin";
// 11-28 모션캡처 마네킹: --base=<1배 png> --name=<이름> --view=front|right|back|left (기본 = 예전 코드 마네킹)
const arg = (k: string) => process.argv.find((a) => a.startsWith(`--${k}=`))?.slice(k.length + 3);
const BASE = arg("base") ?? `${D}/code-front.png`, NAME = arg("name") ?? "dress", VIEW = arg("view") ?? "front";
const WHAT = arg("what") ?? "full", ONTO = arg("onto");
const man = readFileSync(BASE);
const ref = ONTO ? readFileSync(`C:/Users/az518/Desktop/두근도트-스레드/mannequin/${ONTO}-raw.png`) : await sharp(man).flatten({ background: "#B0C4DE" }).resize(512, 512, { kernel: "nearest" }).png().toBuffer();
// --what=armor : 갑옷만(장비 없음) · --what=equip --onto=<이름> : 이미 입힌 그림(<이름>-raw.png)에 칼·방패만 더한다(나머지 그대로) → 차이 = 장비 층
const ARMOR = "plain grey steel plate armour covering the torso, arms and legs, a closed steel helmet with a visor slit";
const EQUIP = "a steel sword held in the character's right hand (on the left side of the picture when seen from the front) pointing down, and a kite shield with a gold cross strapped to the character's left forearm";
// 11-28 칼 둘째 판(로키 판단 c125a215 = regen-dense): 뷰마다 칼 길이가 달랐고(뒤 20칸 vs 앞 28칸) 뒤모습은 손이 뒤바뀌었다 → 길이·손 쪽·테두리를 글로 못 박는다
// 판 2(로키 b87884ee): 앞모습 AI 칼은 발목까지(30칸)인데 "무릎 아래"라 적어 뒤모습이 22칸으로 짧았다 → 앞모습에 맞춰 "발목까지". 옆모습은 AI 가 갑옷을 다시 칠해 떼어 낼 수 없었다 → 갑옷 그대로를 더 세게.
const SWORD_LEN = "The sword is long: from the gold crossguard at the hand, the straight blade reaches all the way down to the ankles, its tip almost touching the ground — the blade alone is as long as the knight's whole leg from hip to ankle, the same sword length in every view. Give the sword a dark outline so it stands out against the grey armour. Do NOT repaint, recolour, shade or redraw the armour: the knight's pixels must stay identical, only the sword and shield pixels are new.";
const SIDE_HINT: Record<string, string> = {
  front: "Seen from the front: sword on the LEFT side of the picture, shield on the RIGHT side of the picture.",
  back: "Seen from the back: the hands are swapped compared with the front view — sword on the RIGHT side of the picture, shield on the LEFT side of the picture (we see the back of the shield).",
  right: "Facing right: the sword hand is the one nearest to us, the shield arm is on the far side, mostly hidden behind the body.",
  left: "Facing left: the shield arm is the one nearest to us, the sword hand is on the far side, partly hidden behind the body.",
};
const prompt = WHAT === "equip" ? [
  "This image is a pixel-art knight. Add ONLY equipment and change nothing else: every existing pixel of the body, armour and helmet must stay exactly the same, same pose, same size, same position, same pixel size.",
  `Add: ${EQUIP}.`, SWORD_LEN, SIDE_HINT[VIEW] ?? "",
  ...(VIEW === "front" ? [] : [`The knight is seen from the ${VIEW === "back" ? "back" : VIEW === "right" ? "side, facing right" : "side, facing left"} — draw the equipment as seen from that side.`]),
  "Same chunky pixel-art style, crisp square pixels, dark outline. Flat solid background color #B0C4DE everywhere, no shadow, no ground, no text.",
].join(" ") : [
  "This image is a pixel-art mannequin. Dress THIS EXACT mannequin: keep exactly the same pose, the same body size, the same position in the picture and the same pixel size — do not move, scale or redraw the body shape.",
  ...(VIEW === "front" ? [] : [`The mannequin is seen from the ${VIEW === "back" ? "back" : VIEW === "right" ? "side, facing right" : "side, facing left"} — draw the clothes and equipment as seen from that side.`]),
  WHAT === "armor" ? `Put on: ${ARMOR}. No weapon, no shield, nothing in the hands.` : `Put on: ${ARMOR}, ${EQUIP}.`,
  "Same chunky pixel-art style, crisp square pixels, dark outline, limited palette. Flat solid background color #B0C4DE everywhere, no shadow, no ground, no text.",
].join(" ");
const p = createImageProvider("gpt-image-2.5-flare");
const t0 = Date.now();
// --reuse: 이미 받은 그림으로 다시 읽기만(돈 0)
let raw: Buffer, usd = 0;
if (process.argv.includes("--reuse")) raw = readFileSync(`${D}/${NAME}-raw.png`);
else { const r = await p.edit("data:image/png;base64," + ref.toString("base64"), prompt, "1024x1024", "medium"); usd = costOf({ backend: r.model, inputTokens: r.inputTokens, outputTokens: r.outputTokens }); raw = Buffer.from(r.dataUrl.split(",")[1], "base64"); writeFileSync(`${D}/${NAME}-raw.png`, raw); }
// 1배로: 마네킹 한 칸 = 512/64 = 8px 로 보여 줬다 → 그 주기 근처로 다시 읽는다
// 첫 판: near 16 으로 읽으니 주기 13.66 → 70칸(AI 가 칸을 더 잘게 그렸다). 그런데 키는 마네킹과 같은 자리(그림의 94%) → **마네킹 칸 크기(16px)로 못 박아** 읽는다.
const rd = await realDot(raw, { colors: 32, period: 1024 / 64 });
const set = await findFrames(rd.small, { clearBg: true });
const [cut] = await cutFrames(rd.small, set);
dropBgSpecks(cut, set.cellW, set.cellH, PIXEL_BG);
const mm = await sharp(man).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
const box = (d: Buffer, w: number, h: number) => { let t = -1, b = -1, l = 1e9, rr = -1; for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4 + 3]) { if (t < 0) t = y; b = y; l = Math.min(l, x); rr = Math.max(rr, x); } return { t, b, l, r: rr }; };
const mb = box(mm.data, 64, 64), db = box(cut, set.cellW, set.cellH);
const mh = mb.b - mb.t + 1, dh = db.b - db.t + 1;
// 바닥·가운데 맞춰 64칸에 얹기
const out = Buffer.alloc(64 * 64 * 4); const ox = Math.round((mb.l + mb.r) / 2 - (db.l + db.r) / 2), oy = mb.b - db.b;
for (let y = 0; y < set.cellH; y++) for (let x = 0; x < set.cellW; x++) { const i = (y * set.cellW + x) * 4; if (!cut[i + 3]) continue; const X = x + ox, Y = y + oy; if (X < 0 || Y < 0 || X >= 64 || Y >= 64) continue; cut.copy(out, (Y * 64 + X) * 4, i, i + 4); }
let skin = 0, kept = 0, outside = 0;
for (let k = 0; k < 64 * 64; k++) { const m = mm.data[k * 4 + 3] > 0, d = out[k * 4 + 3] > 0; if (m) { skin++; if (d) kept++; } else if (d) outside++; }
await sharp(out, { raw: { width: 64, height: 64, channels: 4 } }).png().toFile(`${D}/${NAME}-1x.png`);
const board = await sharp({ create: { width: 128, height: 64, channels: 4, background: "#3c3c46" } }).composite([{ input: man, left: 0, top: 0 }, { input: await sharp(out, { raw: { width: 64, height: 64, channels: 4 } }).png().toBuffer(), left: 64, top: 0 }]).png().toBuffer();
await sharp(board).resize(768, 384, { kernel: "nearest" }).png().toFile(`${D}/${NAME}-board.png`);
const ok1 = Math.abs(dh - mh) <= 2, ok2 = kept / skin >= 0.9;
console.log(`입힌 그림 ${set.cellW}×${set.cellH}칸(주기 ${rd.period[0]}) · 키 ${dh} vs 마네킹 ${mh} ${ok1 ? "✓" : "✗"} · 마네킹 칸 덮임 ${(100 * kept / skin).toFixed(0)}% ${ok2 ? "✓" : "✗"} · 마네킹 밖 칸 ${outside} · $${usd.toFixed(4)} · ${((Date.now() - t0) / 1000).toFixed(0)}초`);
