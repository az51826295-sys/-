// 11-27 스스로 배우기 재료(돈 0): 받은 LPC 부품(walk.png, 9칸×4줄, 64칸)을 겹쳐 캐릭터 10명.
//   정면 = 셋째 줄(아래 보기). 0번 칸 = 서 있는 장 → front.png(엔진 입력), 1~8번 칸 = 화가가 그린 진짜 걷기 → truth-1x.png(정답, 엔진엔 안 보임)
//   LPC: GPL-3.0 / CC-BY-SA — 안에서 채점용으로만. 밖에 다시 올리지 않는다.
import sharp from "sharp";
import { mkdirSync, writeFileSync } from "node:fs";
const L = "C:/Users/az518/Desktop/두근도트-스레드/selflearn/lpc", OUT = "C:/Users/az518/Desktop/두근도트-스레드/selflearn/chars";
const p = (s: string) => `${L}/${s.replace(/\//g, "_")}.png`;
const chars: Record<string, string[]> = {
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
const C = 64, ROW = 2;
for (const [name, layers] of Object.entries(chars)) {
  const sheet = await sharp({ create: { width: 576, height: 256, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
    .composite(layers.map((s) => ({ input: p(s) }))).png().toBuffer();
  const cell = (k: number) => sharp(sheet).extract({ left: k * C, top: ROW * C, width: C, height: C }).png().toBuffer();
  mkdirSync(`${OUT}/${name}`, { recursive: true });
  writeFileSync(`${OUT}/${name}/front.png`, await cell(0));
  writeFileSync(`${OUT}/${name}/truth-1x.png`, await sharp(sheet).extract({ left: C, top: ROW * C, width: 8 * C, height: C }).png().toBuffer());
}
// 한눈에 보기(서 있는 장 10개를 4배로)
const fronts = await Promise.all(Object.keys(chars).map(async (n, i) => ({ input: await sharp(`${OUT}/${n}/front.png`).resize(256, 256, { kernel: "nearest" }).png().toBuffer(), left: i * 256, top: 0 })));
await sharp({ create: { width: 2560, height: 256, channels: 4, background: "#e9e6df" } }).composite(fronts).png().toFile(`${OUT}/_all.png`);
console.log(Object.keys(chars).join(" "));
