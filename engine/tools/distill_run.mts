/**
 * **증류 고리 v2** (11-27) — 선생의 **속 생각까지** 저장한다(v1 풀이는 100자 안팎이라 학생이 답만 외운다).
 *
 *   npx tsx engine/tools/rookery_env.mts engine/tools/distill_run.mts <suneung|gsm8k> [문항수=10]
 *   …distill_run.mts gsm8k 2000 engine/data/student/base-train-miss-ids.txt   ← 그 번호들만(배우는 자가 고른 "학생이 틀린 문제")
 *
 * 선생 = DeepSeek 판단 자리(deepseek-v4-pro, 생각 모드). JSON 모드 대신 그냥 대화로 부른다 —
 * 학생이 배울 모양이 "생각 → 풀이 → 마지막 줄 `답: 숫자`" 이기 때문.
 * 정답과 **기계로** 맞대 맞힌 것만 `engine/data/distill/<이름>-r.jsonl`, 틀린 것은 `-r-miss.jsonl`.
 * 저장 형식: messages(user=문제, assistant=`<think>생각</think>\n\n풀이`) + 원자료(과목·번호·정답·토큰).
 *
 * 선생은 DeepSeek 만 — Open Platform 약관(2026-04-29 시행) 4.2(3) 이 출력을 "training other models (such as model distillation)" 에 쓰는 것을 허락한다.
 * "DeepSeek" 상표는 우리 모델 이름에 못 쓴다(5.2). 클로드·GPT·제미나이 출력은 섞지 않는다.
 */
import OpenAI from "openai";
import { readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";

type Q = { id: string; 문제: string; 정답: string; 과목?: string };
const set = process.argv[2] ?? "suneung", N = Number(process.argv[3] ?? 10);
function loadSet(): Q[] {
  if (set === "suneung") return (JSON.parse(readFileSync("engine/data/suneung-v0.json", "utf8")).문항 as { 번호: number; 과목: string; 문제: string; 정답: string }[]).map((q) => ({ id: `${q.과목}#${q.번호}`, 문제: q.문제, 정답: q.정답, 과목: q.과목 }));
  if (set === "gsm8k") return readFileSync("engine/data/open/gsm8k/train.jsonl", "utf8").split("\n").filter(Boolean).map((l, i) => { const r = JSON.parse(l); return { id: `gsm8k#${i}`, 문제: r.question, 정답: String(r.answer).split("####").pop()!.trim().replace(/,/g, "") }; });
  throw new Error(`모르는 시험지 ${set}`);
}
function 값(t: string): number | null {
  const s = t.replace(/\\d?frac\s*\{([^}]*)\}\s*\{([^}]*)\}/g, "($1)/($2)").replace(/\\(left|right|,|;|!|\s)/g, "").replace(/[$≈=、,\s개가지원점]/g, "").replace(/[()]/g, "");
  if (/^[+-]?\d+(\.\d+)?\/[+-]?\d+(\.\d+)?$/.test(s)) { const [a, b] = s.split("/").map(Number); return b === 0 ? null : a / b; }
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}
const SYS = set === "gsm8k"
  ? "Solve the problem step by step. Check the arithmetic another way before answering. End with a final line exactly: `Answer: <number>` (number only)."
  : "너는 고3 학생에게 알려 준다. 한국어로. 끝까지 풀고, 계산은 다른 길로 한 번 더 확인한다. 풀이는 학생이 다음 문제를 혼자 풀 수 있을 만큼. 마지막 줄은 정확히 `답: <숫자>`(분수는 a/b).";

const DIR = "engine/data/distill", OK = `${DIR}/${set}-r.jsonl`, MISS = `${DIR}/${set}-r-miss.jsonl`;
mkdirSync(DIR, { recursive: true });
const done = new Set<string>();
for (const f of [OK, MISS]) if (existsSync(f)) for (const l of readFileSync(f, "utf8").split("\n").filter(Boolean)) done.add(JSON.parse(l).id);
const only = process.argv[4] ? new Set(readFileSync(process.argv[4], "utf8").split(/\s+/).filter(Boolean)) : null;
const todo = loadSet().filter((q) => !done.has(q.id) && (!only || only.has(q.id))).slice(0, N);
console.log(`할 문항 ${todo.length}개${only ? ` (번호표 ${only.size}개 중 아직 안 푼 것)` : ""}`);
const ai = new OpenAI({ apiKey: process.env.DEEPSEEK_API_KEY, baseURL: "https://api.deepseek.com/v1", maxRetries: 5 });
const MODEL = "deepseek-v4-pro";

const t0 = Date.now(); let ok = 0, inT = 0, outT = 0;
const one = async (q: Q) => {
  const t1 = Date.now();
  let think = "", text = "", err = "";
  try {
    const r = await ai.chat.completions.create({
      model: MODEL, max_tokens: 16000, reasoning_effort: "high",
      // @ts-expect-error DeepSeek 확장
      thinking: { type: "enabled" },
      messages: [{ role: "system", content: SYS }, { role: "user", content: q.문제 }],
    });
    const m = r.choices[0]?.message as { content?: string; reasoning_content?: string };
    think = m.reasoning_content ?? ""; text = m.content ?? "";
    inT += r.usage?.prompt_tokens ?? 0; outT += r.usage?.completion_tokens ?? 0;
    if (r.choices[0]?.finish_reason === "length") err = "잘림";
  } catch (e) { err = e instanceof Error ? e.message.slice(0, 60) : String(e); }
  const last = text.trim().split("\n").reverse().find((l) => /(답|Answer)\s*[:：]/i.test(l)) ?? "";
  const 답 = last.replace(/^.*(답|Answer)\s*[:：]\s*/i, "").replace(/[*`]/g, "").trim();
  const got = 값(답), 기대 = 값(q.정답), hit = !err && got !== null && 기대 !== null && Math.abs(got - 기대) < 1e-9;
  const row = { id: q.id, 과목: q.과목, teacher: MODEL, at: new Date().toISOString(), 답, 정답: q.정답, err: err || undefined, thinkChars: think.length,
    messages: [{ role: "user", content: q.문제 }, { role: "assistant", content: `<think>\n${think}\n</think>\n\n${text}` }] };
  appendFileSync(hit ? OK : MISS, JSON.stringify(row) + "\n");
  if (hit) ok++;
  console.log(`${hit ? "✓" : "✗"} ${q.id} 답 ${답.slice(0, 12) || "(없음)"} / 정답 ${q.정답}${err ? ` [${err}]` : ""} · 생각 ${think.length}자 · 풀이 ${text.length}자 · ${((Date.now() - t1) / 1000).toFixed(0)}초`);
};
// 4개씩 동시에
for (let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map(one));
// 값: deepseek-v4-pro 는 src/lib/providers 의 가격표를 따른다
const { PRICING } = (await import("../../src/lib/costs/pricing")) as unknown as { PRICING?: Record<string, { input: number; output: number }> };
const p = PRICING?.[MODEL] ?? { input: 1.32, output: 3.96 }; // src/lib/costs/pricing.ts 와 같은 값($/100만 토큰)
const usd = (inT * p.input + outT * p.output) / 1e6;
console.log(`\n${todo.length}문항 중 ${ok}개 맞힘 → 학습 재료 +${ok}줄 · ${((Date.now() - t0) / 60000).toFixed(1)}분 · 토큰 입력 ${inT} · 출력 ${outT}${Number.isFinite(usd) ? ` · $${usd.toFixed(4)}` : ""}`);
