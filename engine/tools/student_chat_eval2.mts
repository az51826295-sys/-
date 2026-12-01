/**
 * 학생 v-chat 추가 판정 v2 (12-01, 잠금: engine/docs/student-chat-design.md "추가 판정 v2").
 *
 *   npx tsx engine/tools/student_chat_eval2.mts teacher2   ← 시험지(test1+test2)에 운영 모델이 한 번 더 답한 것(천장 대조군)
 *   npx tsx engine/tools/student_chat_eval2.mts judge      ← A/B 두 순서(v2·선생2 vs 운영) + 절대 1~5점(다섯 답 한 번에)
 *
 * 재료: engine/data/distill/chat-test-all.jsonl(시험지), engine/data/student/eval2-{base,chat-v1,chat-v2}.json(GPU 가 뽑은 답).
 * 심판은 DeepSeek 만(약관). 생각 끔 — 모든 후보에 같은 심판.
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, ""); }
import OpenAI from "openai";

type Row = { messages: { role: string; content: string }[]; meta: { slug: string; 결?: string } };
const tests: Row[] = readFileSync("engine/data/distill/chat-test-all.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const ds = new OpenAI({ apiKey: process.env.DEEPSEEK_API_KEY!, baseURL: "https://api.deepseek.com/v1", maxRetries: 3 });
const 읽기 = (t: string) => { const s = t.replace(/<think>[\s\S]*?<\/think>/g, ""); const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b < a) return null; try { return JSON.parse(s.slice(a, b + 1)) as Record<string, unknown>; } catch { return null; } };
const 답 = (t: string) => String(읽기(t)?.reply ?? t.slice(0, 300));
const 동시 = async <T, R>(xs: T[], n: number, f: (x: T, i: number) => Promise<R>) => { const out: R[] = new Array(xs.length); let k = 0; await Promise.all(Array.from({ length: n }, async () => { while (k < xs.length) { const i = k++; out[i] = await f(xs[i], i); } })); return out; };

const mode = process.argv[2];
if (mode === "teacher2") {
  const outs = await 동시(tests, 8, async (t) => {
    const r = await ds.chat.completions.create({ model: "deepseek-v4-flash", max_tokens: 1200, response_format: { type: "json_object" }, thinking: { type: "disabled" },
      messages: [{ role: "system", content: t.messages[0].content }, { role: "user", content: t.messages[1].content }] } as never) as unknown as { choices: { message: { content: string } }[] };
    return { text: r.choices[0].message.content ?? "", cut: false };
  });
  writeFileSync("engine/data/student/eval2-teacher2.json", JSON.stringify({ outs }));
  console.log(`선생2 ${outs.length}줄`);
  process.exit(0);
}

if (mode !== "judge") { console.error("teacher2 | judge"); process.exit(1); }
const load = (n: string) => (JSON.parse(readFileSync(`engine/data/student/eval2-${n}.json`, "utf8")).outs as { text: string }[]).map((o) => o.text);
// 12-01 3판: --학생 chat-v3 이면 v1 대신 그 판을 넣고 A/B 도 그 판으로(절대 점수는 다섯 답을 한 번에 다시 매겨 같은 잣대로 견준다).
const si = process.argv.indexOf("--학생"); const 새판 = si > 0 ? process.argv[si + 1] : null;
const 후보: Record<string, string[]> = 새판
  ? { 선생: tests.map((t) => t.messages[2].content), 선생2: load("teacher2"), 바탕: load("base"), v2: load("chat-v2"), [새판.replace("chat-", "")]: load(새판) }
  : { 선생: tests.map((t) => t.messages[2].content), 선생2: load("teacher2"), 바탕: load("base"), v1: load("chat-v1"), v2: load("chat-v2") };
const 대상 = 새판 ? 새판.replace("chat-", "") : "v2";
const 설정 = (t: Row) => t.messages[0].content.split("## 어떻게 답하나")[0].slice(0, 2500);
const 흐름 = (t: Row) => t.messages[1].content.slice(-1500);

async function ab(t: Row, A: string, B: string): Promise<"A" | "B" | "같음"> {
  const r = await ds.chat.completions.create({ model: "deepseek-v4-pro", max_tokens: 400, thinking: { type: "disabled" },
    messages: [
      { role: "system", content: "너는 캐릭터 채팅 앱의 답을 고르는 심판이다. 캐릭터 설정과 대화 흐름을 보고, 두 답 중 **그 캐릭터답고 자연스러우며 상대 말에 잘 응한** 쪽을 고른다. 비슷하면 같음. 마지막 줄에 정확히 `판정: A` 또는 `판정: B` 또는 `판정: 같음`." },
      { role: "user", content: `## 캐릭터 설정\n${설정(t)}\n\n## 지금까지와 방금 사람 말\n${흐름(t)}\n\n## 답 A\n${A}\n\n## 답 B\n${B}` },
    ] } as never) as unknown as { choices: { message: { content: string } }[] };
  const m = (r.choices[0].message.content ?? "").match(/판정\s*[:：]\s*(A|B|같음)/);
  return (m?.[1] as "A" | "B" | "같음") ?? "같음";
}
async function 점수(t: Row, i: number): Promise<Record<string, number>> {
  const 이름 = Object.keys(후보);
  const 섞음 = [...이름].sort(() => Math.random() - 0.5);
  const 글 = 섞음.map((n, k) => `## 답 ${k + 1}\n${답(후보[n][i])}`).join("\n\n");
  const r = await ds.chat.completions.create({ model: "deepseek-v4-pro", max_tokens: 400, thinking: { type: "disabled" }, response_format: { type: "json_object" },
    messages: [
      { role: "system", content: "너는 캐릭터 채팅 앱의 답을 1~5점으로 매기는 심판이다. 기준: 캐릭터다움, 상대 말에 잘 응함, 뜻이 맞는 자연스러운 문장. 5=그대로 내보내도 좋다, 3=쓸 만하다, 1=못 쓴다. 답마다 따로 매긴다. JSON 으로만: {\"1\":점수,\"2\":점수,...}" },
      { role: "user", content: `## 캐릭터 설정\n${설정(t)}\n\n## 지금까지와 방금 사람 말\n${흐름(t)}\n\n${글}` },
    ] } as never) as unknown as { choices: { message: { content: string } }[] };
  const j = (() => { try { return JSON.parse(r.choices[0].message.content ?? "{}"); } catch { return {}; } })() as Record<string, number>;
  return Object.fromEntries(섞음.map((n, k) => [n, Number(j[String(k + 1)]) || 0]));
}

const 결과: Record<string, unknown> = { n: tests.length };
for (const 이름 of 새판 ? [대상] : ["v2", "선생2"]) {
  const 셈 = await 동시(tests, 8, async (t, i) => {
    const s = 후보[이름][i], o = 후보.선생[i];
    const r1 = await ab(t, 답(s), 답(o));   // 후보가 A
    const r2 = await ab(t, 답(o), 답(s));   // 후보가 B
    return [r1 === "A" ? "승" : r1 === "같음" ? "무" : "패", r2 === "B" ? "승" : r2 === "같음" ? "무" : "패"];
  });
  const flat = 셈.flat(), 승 = flat.filter((x) => x === "승").length, 무 = flat.filter((x) => x === "무").length;
  결과[`AB_${이름}`] = { 승, 무, 패: flat.length - 승 - 무, 승무: (승 + 무) / flat.length };
  console.log(`A/B ${이름} vs 운영 (두 순서, ${flat.length}판): 승 ${승} 무 ${무} 패 ${flat.length - 승 - 무} → 승+무 ${(((승 + 무) / flat.length) * 100).toFixed(1)}%`);
}
const 점수들 = await 동시(tests, 8, (t, i) => 점수(t, i));
const 요약: Record<string, { 평균: number; 셋이상: number }> = {};
for (const n of Object.keys(후보)) { const xs = 점수들.map((s) => s[n]).filter((x) => x > 0); 요약[n] = { 평균: xs.reduce((a, b) => a + b, 0) / xs.length, 셋이상: xs.filter((x) => x >= 3).length / xs.length }; }
결과.절대 = 요약;
for (const [n, s] of Object.entries(요약)) console.log(`절대 ${n.padEnd(3)} 평균 ${s.평균.toFixed(2)} · 3점 이상 ${(s.셋이상 * 100).toFixed(0)}%`);
const v2 = 요약[대상], t0 = 요약.선생;
결과[`${대상}_절대_쓸만함`] = v2.셋이상 >= 0.8 && t0.평균 - v2.평균 <= 0.5;
console.log(`${대상} 절대 판정(3점↑ ≥80% 그리고 선생과 차 ≤0.5): ${결과[`${대상}_절대_쓸만함`] ? "쓸 만함" : "아님"} (차 ${(t0.평균 - v2.평균).toFixed(2)})`);
결과.낱낱 = 점수들.map((s, i) => ({ i, slug: tests[i].meta.slug, 결: tests[i].meta.결 ?? "", ...s }));
writeFileSync(`engine/data/student/eval2-verdict${새판 ? "-" + 새판 : ""}.json`, JSON.stringify(결과, null, 1));
