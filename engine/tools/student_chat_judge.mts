/**
 * 학생 v-chat 채점 (12-01) — 판정은 engine/docs/student-chat-design.md 에 잠겨 있다(숫자 보기 전).
 *   npx tsx engine/tools/student_chat_judge.mts
 * 재료: chat-test1.jsonl(선생 답) · engine/data/student/chat-v1-base.json(안 가르친 바탕) · chat-v1-after.json(가르친 학생)
 * 기계 자 넷 + 심판(deepseek-v4-pro, A/B 순서 무작위). 심판도 DeepSeek 만 — 결과를 학습에 다시 넣을 수 있게.
 */
import { readFileSync, writeFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, ""); }
import OpenAI from "openai";

const EMO = new Set(["neutral", "happy", "shy", "sad", "angry", "surprised"]);
type Row = { messages: { role: string; content: string }[]; meta: { slug: string } };
const tests: Row[] = readFileSync("engine/data/distill/chat-test1.jsonl", "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l));
const base = JSON.parse(readFileSync("engine/data/student/chat-v1-base.json", "utf8")).outs as { text: string; cut: boolean }[];
// 12-01 2판: 판 이름을 인자로(기본 chat-v1). 바탕은 늘 1판에서 뽑은 것.
const TAG = process.argv[2] ?? "chat-v1";
const after = JSON.parse(readFileSync(`engine/data/student/${TAG}-after.json`, "utf8")).outs as { text: string; cut: boolean }[];

const 읽기 = (t: string) => { const s = t.replace(/<think>[\s\S]*?<\/think>/g, ""); const a = s.indexOf("{"), b = s.lastIndexOf("}"); if (a < 0 || b < a) return null; try { return JSON.parse(s.slice(a, b + 1)) as Record<string, unknown>; } catch { return null; } };
const 문장들 = (r: string) => r.split(/[\n.!?…~]+/).map((x) => x.trim()).filter((x) => x.length >= 4);
const 되풀이 = (r: string) => { const ss = 문장들(r); return new Set(ss).size < ss.length; };
const 선생길이 = tests.map((t) => String(읽기(t.messages[2].content)?.reply ?? "").length).sort((a, b) => a - b);
const 중앙 = 선생길이[Math.floor(선생길이.length / 2)];

function 기계(outs: { text: string; cut: boolean }[]) {
  let json = 0, emo = 0, rep = 0, len = 0;
  for (const o of outs) {
    const j = 읽기(o.text);
    const ok = !!j && ["emotion", "reply", "remember"].every((k) => typeof j[k] === "string") && !o.cut;
    if (ok) json++;
    if (ok && EMO.has(String(j!.emotion))) emo++;
    const reply = String(j?.reply ?? o.text);
    if (!되풀이(reply)) rep++;
    if (ok && reply.length >= 중앙 * 0.5 && reply.length <= 중앙 * 2) len++;
  }
  const n = outs.length;
  return { json: json / n, emo: emo / n, rep: rep / n, len: len / n };
}

const ds = new OpenAI({ apiKey: process.env.DEEPSEEK_API_KEY!, baseURL: "https://api.deepseek.com/v1", maxRetries: 2 });
async function 심판(t: Row, 다른: string): Promise<"student" | "teacher" | "tie"> {
  const 선생 = String(읽기(t.messages[2].content)?.reply ?? "");
  const 학생 = String(읽기(다른)?.reply ?? 다른.slice(0, 300));
  const 앞이학생 = Math.random() < 0.5;
  const [A, B] = 앞이학생 ? [학생, 선생] : [선생, 학생];
  const 설정 = t.messages[0].content.split("## 어떻게 답하나")[0].slice(0, 2500);
  const r = await ds.chat.completions.create({
    model: "deepseek-v4-pro", max_tokens: 2000,
    messages: [
      { role: "system", content: "너는 캐릭터 채팅 앱의 답을 고르는 심판이다. 캐릭터 설정과 대화 흐름을 보고, 두 답 중 **그 캐릭터답고 자연스러우며 상대 말에 잘 응한** 쪽을 고른다. 길이는 짧은 카톡 말투가 맞다. 마지막 줄에 정확히 `판정: A` 또는 `판정: B` 또는 `판정: 같음`." },
      { role: "user", content: `## 캐릭터 설정\n${설정}\n\n## 지금까지와 방금 사람 말\n${t.messages[1].content.slice(-1500)}\n\n## 답 A\n${A}\n\n## 답 B\n${B}` },
    ],
  } as never) as unknown as { choices: { message: { content: string } }[] };
  const m = (r.choices[0].message.content ?? "").match(/판정\s*[:：]\s*(A|B|같음)/);
  if (!m || m[1] === "같음") return "tie";
  return (m[1] === "A") === 앞이학생 ? "student" : "teacher";
}

const out: Record<string, unknown> = { 중앙길이: 중앙, n: tests.length };
for (const [이름, outs] of (TAG === "chat-v1" ? [["바탕", base], ["학생", after]] : [["학생", after]]) as [string, { text: string; cut: boolean }[]][]) {
  const m = 기계(outs);
  const tally = { student: 0, teacher: 0, tie: 0 };
  const 낱낱: { i: number; slug: string; 결: string; 판정: string }[] = [];   // 2판부터: 진 곳(캐릭터·사람 결)을 골라 다음 재료를 만든다
  for (let i = 0; i < tests.length; i++) { const v = await 심판(tests[i], outs[i].text); tally[v]++; 낱낱.push({ i, slug: tests[i].meta.slug, 결: (tests[i].meta as { 결?: string }).결 ?? "", 판정: v }); }
  (out as Record<string, unknown>)[`${이름}_낱낱`] = 낱낱;
  const 승무 = (tally.student + tally.tie) / tests.length;
  const 기계통과 = m.json >= 0.95 && m.emo >= 0.95 && m.rep >= 0.95;
  const 판정 = !기계통과 ? "못 씀(기계 자 미달)" : 승무 >= 0.4 ? "쓸 만함" : 승무 >= 0.25 ? "애매" : "못 씀";
  out[이름] = { 기계: m, 심판: tally, 승무, 판정 };
  console.log(`${이름}: JSON ${(m.json * 100).toFixed(0)}% · 표정 ${(m.emo * 100).toFixed(0)}% · 되풀이없음 ${(m.rep * 100).toFixed(0)}% · 길이 ${(m.len * 100).toFixed(0)}% | 심판 vs 선생 승 ${tally.student} 무 ${tally.tie} 패 ${tally.teacher} (승+무 ${(승무 * 100).toFixed(0)}%) → ${판정}`);
}
writeFileSync(`engine/data/student/${TAG}-verdict.json`, JSON.stringify(out, null, 1));
