/**
 * 학습 재료에서 버릇 거르기 (12-01 3판, 로키 판단 10e8d7a6 "이름·밥 묻기 습관은 재료에서 기계로 거른다").
 *   npx tsx engine/tools/student_chat_filter.mts <입력.jsonl...> --out <출력.jsonl>
 *
 * 버리는 줄(모델 0 · 돈 0):
 *  1) 이름을 묻는 답인데, 앞 대화에서 캐릭터가 **이미** 이름을 물었다(되풀이) — 운영 규칙(first.ts)도 막는 것.
 *  2) 밥을 묻는 답인데, 앞 대화에 이미 밥 얘기가 있었다(되풀이).
 * 처음 한 번 이름을 묻는 건 남긴다 — 그건 운영이 일부러 하는 일이다.
 * 정규식은 운영과 같은 것(src/lib/dot/first.ts)을 가져다 쓴다 — 복사본을 만들지 않는다.
 */
import { readFileSync, writeFileSync } from "node:fs";
const { NAME_ASK, MEAL_ASK } = await import("../../src/lib/dot/first");

const args = process.argv.slice(2);
const oi = args.indexOf("--out");
const ins = args.filter((_, i) => i !== oi && i !== oi + 1);
const out = args[oi + 1];
let 남김 = 0, 이름 = 0, 밥 = 0;
const keep: string[] = [];
for (const f of ins) for (const line of readFileSync(f, "utf8").split("\n").filter(Boolean)) {
  const r = JSON.parse(line) as { messages: { content: string }[] };
  const input = r.messages[1].content;
  let reply = "";
  try { reply = String(JSON.parse(r.messages[2].content).reply ?? ""); } catch { continue; }
  // 앞 대화 = 입력에서 마지막 "사람:" 줄 앞까지(캐릭터 이름표 줄 포함)
  const 앞 = input.slice(0, input.lastIndexOf("\n사람:") >= 0 ? input.lastIndexOf("\n사람:") : 0);
  if (NAME_ASK.test(reply) && NAME_ASK.test(앞)) { 이름++; continue; }
  if (MEAL_ASK.test(reply) && /(밥|먹었|점심|저녁|아침)/.test(앞)) { 밥++; continue; }
  keep.push(line); 남김++;
}
writeFileSync(out, keep.join("\n") + "\n");
console.log(`${out} · 남김 ${남김} · 버림: 이름 되풀이 ${이름} · 밥 되풀이 ${밥}`);
