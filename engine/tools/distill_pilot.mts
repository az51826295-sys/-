/**
 * **증류 첫 바퀴** (11-27, 사장님 "언어 먼저 · 사람 손 없이 · LLM 을 이용해 학습").
 *
 *   npx tsx engine/tools/rookery_env.mts engine/tools/distill_pilot.mts [문항수=10]
 *
 * 선생(DeepSeek 판단 자리) 이 수능 시험지를 풀고 → 정답과 **기계로** 맞대고 → 맞힌 풀이만
 * `engine/data/distill/suneung-teacher.jsonl` 에 학생 학습 형식(messages)으로 쌓는다. 사람도 AI 심판도 안 낀다.
 * 틀린 문항은 `...-miss.jsonl` 에 따로(배우는 자가 "약한 쪽" 을 고를 재료).
 *
 * 선생은 DeepSeek 만 — 클로드·GPT·제미나이 출력은 약관상 경쟁 모델 학습 재료로 못 쓴다.
 * DeepSeek Open Platform 약관(2026-04-29 시행) 4.2(3): 출력을 "training other models (such as model distillation)" 에 써도 된다고 명시.
 * 출력 권리는 4.2(2) 로 사용자에게 넘어온다. 상표 "DeepSeek" 은 못 쓴다(5.2) — 우리 모델 이름에 넣지 말 것.
 * 이미 쌓인 문항(같은 번호·과목)은 다시 안 푼다(돈 아끼기).
 */
import { z } from "zod";
import { readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
const { createDeepSeekProvider } = await import("../../src/lib/providers/deepseek");
const { deepSeekWallet } = await import("../../src/lib/providers/balance");

type 문항 = { 번호: number; 과목: string; 배점: number; 문제: string; 정답: string; 검산방식: "셈" | "식" };
const 전체 = (JSON.parse(readFileSync("engine/data/suneung-v0.json", "utf-8")) as { 문항: 문항[] }).문항;
const N = Number(process.argv[2] ?? 10);
const DIR = "engine/data/distill", OK = `${DIR}/suneung-teacher.jsonl`, MISS = `${DIR}/suneung-teacher-miss.jsonl`;
mkdirSync(DIR, { recursive: true });
const done = new Set<string>();
for (const f of [OK, MISS]) if (existsSync(f)) for (const l of readFileSync(f, "utf8").split("\n").filter(Boolean)) { const r = JSON.parse(l); done.add(`${r.과목}#${r.번호}`); }
// 과목을 고르게 섞어 N 개
const 과목들 = [...new Set(전체.map((q) => q.과목))];
const 남은 = 과목들.map((k) => 전체.filter((q) => q.과목 === k && !done.has(`${q.과목}#${q.번호}`)));
const 고른: 문항[] = [];
for (let i = 0; 고른.length < N && 남은.some((a) => a.length > i); i++) for (const a of 남은) if (a[i] && 고른.length < N) 고른.push(a[i]);

const SYS = [
  "너는 고3 학생에게 알려 준다. 한국어로.",
  "- 끝까지 풀어라. 계산은 다른 길로 한 번 더 확인한다.",
  "- 풀이에는 학생이 다음 문제를 혼자 풀 수 있을 만큼 단계를 쓴다. 짧게, 필요한 단계만.",
  "`답` 칸에는 숫자만 적는다. 분수는 a/b 로.",
].join("\n");
const schema = z.object({ 답: z.string(), 풀이: z.string() });
function 값(t: string): number | null {
  const s = t.replace(/\\d?frac\s*\{([^}]*)\}\s*\{([^}]*)\}/g, "($1)/($2)").replace(/\\(left|right|,|;|!|\s)/g, "").replace(/[≈=、,\s개가지원점]/g, "").replace(/[()]/g, "");
  if (/^[+-]?\d+(\.\d+)?\/[+-]?\d+(\.\d+)?$/.test(s)) { const [a, b] = s.split("/").map(Number); return b === 0 ? null : a / b; }
  return /^[+-]?\d+(\.\d+)?$/.test(s) ? Number(s) : null;
}

const ai = createDeepSeekProvider();
const before = (await deepSeekWallet()).usd;
const t0 = Date.now();
let ok = 0;
for (const q of 고른) {
  const t1 = Date.now();
  let 답 = "(떨어짐)", 풀이 = "", model = "";
  try {
    const r = await ai.generateStructuredOutput({ systemInstructions: SYS, input: q.문제, schema, schemaName: "suneung", maxTokens: 16000, tier: "judgment" });
    답 = r.output.답; 풀이 = r.output.풀이; model = (r as { model?: string }).model ?? "deepseek-v4-pro";
  } catch (e) { 답 = `(떨어짐 ${e instanceof Error ? e.message.slice(0, 40) : e})`; }
  const got = 값(답), 기대 = 값(q.정답)!, hit = got !== null && Math.abs(got - 기대) < 1e-9;
  const row = { 과목: q.과목, 번호: q.번호, 배점: q.배점, 검산방식: q.검산방식, teacher: model, at: new Date().toISOString(), 답, 정답: q.정답,
    messages: [{ role: "user", content: q.문제 }, { role: "assistant", content: `${풀이}\n\n답: ${답}` }] };
  appendFileSync(hit ? OK : MISS, JSON.stringify(row) + "\n");
  if (hit) ok++;
  console.log(`${hit ? "✓" : "✗"} ${q.과목} ${q.번호}번 답 ${답.slice(0, 12)} / 정답 ${q.정답} · 풀이 ${풀이.length}자 · ${((Date.now() - t1) / 1000).toFixed(0)}초`);
}
const after = (await deepSeekWallet()).usd;
const spent = before !== null && after !== null ? before - after : null;
console.log(`\n${고른.length}문항 중 ${ok}개 맞힘 → 학습 재료 ${ok}줄 저장 · ${((Date.now() - t0) / 60000).toFixed(1)}분 · 지갑 $${before?.toFixed(2)} → $${after?.toFixed(2)}${spent !== null ? ` (−$${spent.toFixed(3)}, 잔액 반영이 늦으면 0 으로 보임)` : ""}`);
