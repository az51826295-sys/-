// 11-28 4방향 걷기 영상: 윗줄 = 갑옷만, 아랫줄 = 갑옷+장비(돈 0)
//   npx tsx engine/work/realdot/motion/walk4_video.mts <갑옷=k2-armor> <장비=k2-equip> <출력 이름=knight-4dir-equip>
import sharp from "sharp";
import { mkdirSync, rmSync } from "node:fs";
import { execFileSync } from "node:child_process";
import ffmpeg from "ffmpeg-static";
const MO = "C:/Users/az518/Desktop/두근도트-스레드/mannequin/mocap";
const [a = "k2-armor", e = "k2-equip", out = "knight-4dir-equip"] = process.argv.slice(2);
const V = ["front", "right", "back", "left"], S = 6, C = 64, F = 8;
const rows = [`${MO}/${a}`, `${MO}/${a}+${e}`];
const tmp = `${MO}/_frames`; rmSync(tmp, { recursive: true, force: true }); mkdirSync(tmp);
const strips = await Promise.all(rows.map((r) => Promise.all(V.map((v) => sharp(`${r}/walk-${v}-1x.png`).ensureAlpha().raw().toBuffer({ resolveWithObject: true })))));
for (let f = 0; f < F; f++) {
  const comps = [];
  for (let r = 0; r < 2; r++) for (let c = 0; c < 4; c++) { const s = strips[r][c]; const cell = await sharp(s.data, { raw: { width: s.info.width, height: s.info.height, channels: 4 } }).extract({ left: (f % (s.info.width / C)) * C, top: 0, width: C, height: C }).png().toBuffer(); comps.push({ input: cell, left: c * C, top: r * C }); }
  const g = await sharp({ create: { width: C * 4, height: C * 2, channels: 4, background: "#3c3c46" } }).composite(comps).png().toBuffer();
  await sharp(g).resize(C * 4 * S, C * 2 * S, { kernel: "nearest" }).png().toFile(`${tmp}/f${f}.png`);
  if (f === 0) await sharp(g).resize(C * 4 * S, C * 2 * S, { kernel: "nearest" }).png().toFile(`${MO}/${out}.png`);
}
execFileSync(ffmpeg as unknown as string, ["-y", "-stream_loop", "5", "-framerate", "9", "-i", `${tmp}/f%d.png`, "-c:v", "libx264", "-pix_fmt", "yuv420p", `${MO}/${out}.mp4`], { stdio: "ignore" });
rmSync(tmp, { recursive: true, force: true });
console.log(`${MO}/${out}.mp4`);
