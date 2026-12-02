import { z } from "zod";
import type { AIProvider } from "@/lib/providers/types";

/**
 * **판단 엔진 — 로키에서 떼어 낸 것** (11-20 사장님 "로키 엔진 팔 수 있는 걸로 · AI 를 다루는 판단 엔진으로써").
 *
 * 로키의 머리(`src/lib/genesis/head.ts`)는 **로키 안에서만 말이 됐다**: 고를 수 있는 AI 가 로키가 정한 일곱 개,
 * 근거가 사장님 회사 장부(DB), 지시문에 "사장님 · 어제 광고 세 판" 같은 로키 사정이 박혀 있었다.
 * 남이 쓰려면 **손님의 AI 목록 · 손님의 장부**만 받아서 판단해야 한다. 여기가 그 자리다. DB 를 모른다.
 *
 * ## 팔 물건이 다른 도구와 다른 한 줄
 *
 * 계획은 다른 도구들도 세운다. 이 엔진은 **판단마다 "통과할 확률" 을 먼저 적어 잠그고**,
 * 결과가 오면 그 예측을 채점한다(`scorecard`). "지난번 내 판단이 틀렸다" 를 숫자로 들고 다니는 판단자.
 * 로키에서 쓰던 같은 생각([[rulers-as-predictors]], 계기판 [[genesis-vitals]])을 손님 쪽으로 옮긴 것이다.
 *
 * ## 지킨 것
 *
 * - **사실은 기계가 센다.** 장부를 세는 일(`ledgerFacts`)에 모델이 없다 — 판수·통과·값·시간·예측 오차.
 *   판단자는 그 위에서 고른다. 세는 쪽이 지어내면 판단을 의심할 근거가 사라진다.
 * - **판이 적으면 적다고 적는다.** 3판짜리 100% 를 30판짜리 80% 와 같은 줄에 세우지 않는다
 *   ([[model-choice-table]] — 쉬운 일을 싼 자리에 보내 생긴 88% 가 착시였다).
 * - **난간은 문이 아니다.** 없는 자리를 고르면 첫 자리로 돌리고 그 사실을 적는다. 막지 않는다.
 * - 이름이 ASCII 인 까닭: `.mts` 자가 이 모듈을 부른다(tsx 가 한글 export 를 흘린다).
 */

/** 손님이 가진 AI 하나. `id` 가 그 손님 쪽에서 부르는 이름이다. */
export type Seat = {
  id: string;
  /** 출력 백만 토큰당 달러(모르면 비운다 — 판단자가 "값 모름" 으로 본다). */
  outPerMTok?: number;
  /** 그림을 보나. */
  sees?: boolean;
  /** 손님이 적은 한 줄(잘하는 것 · 버릇). 판단자가 읽는다. */
  note?: string;
};

/** 장부 한 줄 — 판단 하나와 그 결과. 결과가 아직이면 `passed` 가 없다. */
export type LedgerEntry = {
  at: string;
  task: string;
  /** 일의 종류(손님이 정하는 낱말 — "게임", "고침", "문서"…). 같은 종류끼리 성적을 센다. */
  kind: string;
  seat: string;
  effort: Effort;
  /** 판단할 때 **먼저 적어 잠근** 통과 확률. */
  predictedPass: number;
  passed?: boolean;
  /** 통과한 확인 수 / 전체(부분 점수). */
  score?: { met: number; total: number };
  usd?: number;
  sec?: number;
  /** 누가 정했나 — 장부가 답했나(값 0), 판단자를 불렀나. */
  via?: Via;
  /** 그 판단 한 번에 든 값. 일 값(`usd`)과 따로 센다 — 판단이 일보다 비싸면 판 물건이 아니다. */
  judgeUsd?: number;
  /** 일한 AI 가 스스로 말한 자신감(0~1). `director_check` 가 적는다 — 결과와 짝지어 문턱을 다시 맞춘다. */
  confidence?: number;
  /** 부른 쪽이 돌린 기계 확인(테스트·기계 눈)의 결과. AI 판정 앞에 선다. */
  machine?: "pass" | "fail" | "unsure";
  /**
   * **일 바깥의 결과** (11-30). 통과/실패는 "결과물이 확인을 넘었나" 뿐이다 — 홍보 글이 규칙을 다 지켜도 사람이 안 오면
   * 그 일은 목적을 못 한 것이다. 부른 쪽이 나중에(예: 48시간 뒤) 잰 숫자를 `director_outcome` 으로 붙인다.
   * 자리 고르기(통과율)는 아직 이 값을 안 쓴다 — 판단자와 부른 쪽이 **읽는** 사실로만 쓴다.
   */
  outcome?: { metric: string; value: number; at: string; note?: string };
  /** 12-02 **배우기**: 떨어진 판에서 로키가 뽑은 한 줄 교훈(같은 종류 다음 판단 때 판단자가 읽는다). */
  lesson?: string;
  /** 12-02 다시 하는 판이면 앞 판 id — 한 일의 판들을 줄로 잇는다(배우기가 앞 판들을 본다). */
  parent?: string;
  /** 12-02 떨어진 확인과 그 이유(짧게). 배우기가 **왜** 떨어졌는지 봐야 한다 — 없으면 "명령을 사람이 막았다" 를 "AI 가 약하다" 로 읽었다. */
  failedChecks?: string;
  /** 12-03 **기계 예측**(루프의 식): 같은 종류 첫 판들의 (통과+1)/(판+2). 판단자 예측과 나란히 채점한다 — AI 가 이 단순 식보다 못하면 판단 값이 헛돈이다. */
  basePredicted?: number;
  /** 12-03 **부탁 심판자**: 약속 기준과 따로, 사람이 부탁한 것을 다 했나(통과/실패엔 안 섞는다). */
  requestMet?: boolean;
  /** 12-03 **이빨**: 통과한 판에서 폴더 사본에 고장을 심어 기계 확인이 잡았나. caught/planted. */
  teeth?: { planted: number; caught: number };
};

/** 누가 정했나. 11-22 영어로 바꿨다(손님에게 보이는 값) — 옛 장부의 한국어 값은 `normalizeEntry` 가 옮긴다. */
export type Via = "ledger" | "judge" | "guard" | "explore" | "escalate" | "learn";

export const EFFORTS = ["light", "normal", "thorough"] as const;
export type Effort = (typeof EFFORTS)[number];

const OLD_VIA: Record<string, Via> = { 장부: "ledger", 판단자: "judge", 난간: "guard", 탐색: "explore", 올림: "escalate" };
const OLD_EFFORT: Record<string, Effort> = { 가볍게: "light", 보통: "normal", 꼼꼼히: "thorough" };
/** 옛(한국어) 값 → 지금 값. 장부를 읽을 때마다 거친다 — 11-21 이전 장부가 그대로 이어지게. */
export const normEffort = (e: string): Effort => OLD_EFFORT[e] ?? ((EFFORTS as readonly string[]).includes(e) ? (e as Effort) : "normal");
export function normalizeEntry<T extends { via?: string; effort: string }>(e: T): T {
  return { ...e, effort: normEffort(e.effort), ...(e.via ? { via: OLD_VIA[e.via] ?? e.via } : {}) };
}

export type Decision = {
  seat: string;
  effort: Effort;
  /** 0~1. **결과를 보기 전에 잠근다.** 이게 채점 대상이다. */
  predictedPass: number;
  estimate: string;
  why: string;
  risk: string;
  /** 판단 한 번에 든 값(판단자 호출). 공짜 판단은 없다 — 손님 지갑에서 같이 나간다. */
  usd: number;
  /** 난간이 손댔으면 무엇을. */
  guard?: string;
  via: Via;
};

/* ────────────────────────────── 세기 (모델 0) ────────────────────────────── */

type Tally = { n: number; pass: number; usd: number; sec: number; brier: number; scored: number };
const empty = (): Tally => ({ n: 0, pass: 0, usd: 0, sec: 0, brier: 0, scored: 0 });

/** 자리별 · (자리×종류)별 성적. 결과가 안 온 줄은 세지 않는다. */
export function tally(ledger: LedgerEntry[]) {
  const bySeat = new Map<string, Tally>();
  const bySeatKind = new Map<string, Tally>();
  for (const e of ledger) {
    if (e.passed === undefined) continue;
    for (const [m, k] of [[bySeat, e.seat], [bySeatKind, `${e.seat}·${e.kind}`]] as const) {
      const t = m.get(k) ?? empty();
      t.n++; if (e.passed) t.pass++;
      t.usd += e.usd ?? 0; t.sec += e.sec ?? 0;
      t.brier += (e.predictedPass - (e.passed ? 1 : 0)) ** 2; t.scored++;
      m.set(k, t);
    }
  }
  return { bySeat, bySeatKind };
}

/**
 * **판단자가 보는 사실** — 의견 0. 판이 적은 칸에는 "판이 적다" 를 붙인다.
 * 장부가 비었으면 **비었다고** 적는다(첫날 손님). 그때 판단은 자리 설명만으로 한다.
 */
export function ledgerFacts(seats: Seat[], ledger: LedgerEntry[], kind: string): string {
  const { bySeat, bySeatKind } = tally(ledger);
  const rows: string[] = ["### Available AIs"];
  for (const s of seats) {
    const t = bySeat.get(s.id), tk = bySeatKind.get(`${s.id}·${kind}`);
    const 값 = s.outPerMTok != null ? `output $${s.outPerMTok}/M tokens` : "price unknown";
    const 성적 = (x: Tally | undefined, 이름: string) =>
      !x ? `${이름}: no record` : `${이름}: ${x.pass}/${x.n} passed · $${(x.usd / x.n).toFixed(3)} per run · ${Math.round(x.sec / x.n)}s${x.n < 5 ? " (few runs — not reliable)" : ""}`;
    rows.push(`- ${s.id}: ${값}${s.sees ? " · sees images" : ""}${s.note ? ` · ${s.note}` : ""}\n  ${성적(t, "all")} / ${성적(tk, `"${kind}"`)}`);
  }
  const 끝난 = ledger.filter((e) => e.passed !== undefined);
  if (!끝난.length) rows.push("\n### Ledger\n- **Empty.** This user has no decision history yet — choose from the AI descriptions alone.");
  else {
    const b = 끝난.reduce((a, e) => a + (e.predictedPass - (e.passed ? 1 : 0)) ** 2, 0) / 끝난.length;
    rows.push(`\n### Scoring of past decisions\n- finished ${끝난.length} · prediction error (Brier) ${b.toFixed(3)} — 0 is perfect, 0.25 is a coin flip`);
    const 최근 = 끝난.slice(-5).map((e) => `  · ${e.kind} → ${e.seat}/${e.effort}: predicted ${Math.round(e.predictedPass * 100)}% · result ${e.passed ? "pass" : "fail"}${e.score ? ` (${e.score.met}/${e.score.total})` : ""}`);
    rows.push("- recent:\n" + 최근.join("\n"));
  }
  // 12-02 배우기: 같은 종류에서 떨어진 판들이 남긴 교훈 — 판단자가 같은 실수를 되풀이하지 않게.
  const 교훈 = ledger.filter((e) => e.kind === kind && e.lesson).slice(-5).map((e) => `  · ${e.lesson}`);
  if (교훈.length) rows.push(`\n### Lessons learned for "${kind}" (from failed runs)\n${교훈.join("\n")}`);
  const 결과 = outcomeLines(ledger, kind);
  if (결과) rows.push(`\n### Real-world results for "${kind}" (measured after the work, not pass/fail)\n${결과}`);
  return rows.join("\n");
}

/** 같은 종류에서 바깥 결과가 붙은 판(최근 5개). 없으면 빈 문자열. */
export function outcomeLines(ledger: LedgerEntry[], kind: string): string {
  const xs = ledger.filter((e) => e.kind === kind && e.outcome).slice(-5);
  return xs.map((e) => `  · ${e.seat}/${e.effort} · ${e.passed === undefined ? "not recorded" : e.passed ? "pass" : "fail"} · ${e.outcome!.metric} = ${e.outcome!.value}${e.outcome!.note ? ` (${e.outcome!.note})` : ""} · "${e.task.slice(0, 50)}"`).join("\n");
}

/**
 * 성적표 — 손님에게 보여 주는 것. 판단이 나아지고 있나 · 판단에 얼마 들었나 · 얼마 아꼈나.
 *
 * `baseline` = 엔진이 없을 때 손님이 늘 쓰던 AI. 아낀 돈은 **어림**이다 — 같은 일을 그 AI 로 돌렸다면
 * 출력 단가 비율만큼 들었으리라고 본다(토큰 수가 같다는 가정). 실제로 돌려 본 값이 아니므로 이름에 "어림" 을 단다.
 */
export function scorecard(ledger: LedgerEntry[], opts: { seats?: Seat[]; baseline?: string } = {}) {
  const 끝난 = ledger.filter((e) => e.passed !== undefined);
  const 단가 = new Map((opts.seats ?? []).map((s) => [s.id, s.outPerMTok]));
  const 기준단가 = opts.baseline ? 단가.get(opts.baseline) : undefined;
  let 아낀어림: number | null = null;
  if (기준단가 != null) {
    아낀어림 = 0;
    for (const e of 끝난) {
      const 내단가 = 단가.get(e.seat);
      if (내단가 == null || !내단가 || e.usd == null) continue;
      아낀어림 += e.usd * (기준단가 / 내단가) - e.usd;
    }
  }
  /*
   * **늘 같은 확률을 찍는 판단자보다 나은가** (11-21). Brier 만 보면 다 통과하는 장부에서 "늘 통과" 라고
   * 찍는 바보가 제일 잘한다 — 11-20 성적표 0.041 이 실력처럼 보였던 까닭. 장부의 통과율 하나를 늘 찍는
   * 판단자의 Brier 와 견줘 **실력 = 1 − 내 Brier ÷ 바보 Brier** 를 낸다. 실패가 없으면 바보가 완벽해서
   * 견줄 수 없다 — 그때는 null(못 잼)이지 0 이 아니다([[zero-can-mean-i-cannot-see]]).
   */
  const 통과율 = 끝난.length ? 끝난.filter((e) => e.passed).length / 끝난.length : null;
  const 바보brier = 통과율 == null ? null : 끝난.reduce((a, e) => a + (통과율 - (e.passed ? 1 : 0)) ** 2, 0) / 끝난.length;
  const 판단값 = 끝난.reduce((a, e) => a + (e.judgeUsd ?? 0), 0);
  const 일값 = 끝난.reduce((a, e) => a + (e.usd ?? 0), 0);
  const brier = 끝난.length ? 끝난.reduce((a, e) => a + (e.predictedPass - (e.passed ? 1 : 0)) ** 2, 0) / 끝난.length : null;
  const 반 = Math.floor(끝난.length / 2);
  const 앞 = 끝난.slice(0, 반), 뒤 = 끝난.slice(반);
  const b = (xs: LedgerEntry[]) => (xs.length ? xs.reduce((a, e) => a + (e.predictedPass - (e.passed ? 1 : 0)) ** 2, 0) / xs.length : null);
  return {
    판: 끝난.length,
    통과: 끝난.filter((e) => e.passed).length,
    달러: 일값,
    /** 판단에 든 값 / 그 몫. 몫이 크면 판단이 세금이다(11-20 첫 판: 판단이 일의 4배). */
    판단값,
    판단몫: 일값 + 판단값 > 0 ? 판단값 / (일값 + 판단값) : null,
    /** 장부가 답해서 판단자를 안 부른 판. */
    장부로: 끝난.filter((e) => e.via === "ledger").length,
    아낀어림,
    brier,
    /** 늘 장부 통과율을 찍는 판단자의 Brier. */
    바보brier,
    /** 1 − brier/바보brier. 양수면 바보보다 낫다. 실패가 없으면 null(못 잼). */
    실력: brier != null && 바보brier ? 1 - brier / 바보brier : null,
    떠본판: 끝난.filter((e) => e.via === "explore").length,
    올린판: 끝난.filter((e) => e.via === "escalate").length,
    /** 앞 절반 대 뒤 절반 — 쌓일수록 예측이 맞아 가나. 판이 적으면 null. */
    나아지나: 끝난.length >= 6 ? { 앞: b(앞), 뒤: b(뒤) } : null,
  };
}

/* ────────────────────────────── 판단 (모델 1회) ────────────────────────────── */

const schema = z.object({
  seat: z.string().describe("id of the AI to assign, exactly as in the list."),
  effort: z.enum(EFFORTS).describe("How many build-run-fix rounds: light=1 · normal=3 · thorough=8. Every round costs money and time."),
  predictedPass: z.number().describe("Probability 0-1 that this choice **passes every check**. Locked before the result is seen and scored later. Be humble, but don't hide at 0.5."),
  estimate: z.string().describe("Rough cost and time, e.g. '~$0.04 · 2 min'. Based on per-run cost in the ledger; say so if there is no record."),
  why: z.string().describe("Two or so lines of reasons, citing ledger numbers. Don't trust numbers from few runs."),
  risk: z.string().describe("Where this goes wrong, if it does."),
});

const SYS = [
  "You are the **judge for someone who uses several AIs**. For each task, decide which AI gets it and how much effort.",
  "Every fact below was counted by a machine from this person's ledger. Do not invent any.",
  "",
  "- The goal is a result that **passes the checks, for less**. Use an expensive AI only when there is a reason.",
  "- Records with few runs (under 5) are not reliable. A high pass rate on a seat that only got easy tasks can be an illusion.",
  "- `predictedPass` is scored. If past scoring (Brier) is bad, lower your confidence.",
  "- If the ledger is empty, choose from the AI descriptions and prices alone, and say so in `why`.",
  "- Write `estimate`, `why` and `risk` in English.",
].join("\n");

/**
 * 한 번 정한다. 실패해도 던지지 않는다 — 첫 자리 · 보통 · 0.5 로 간다(문이 아니다). 그 사실을 `guard` 에 적는다.
 * `meter` 는 판단자 호출 값을 돌려받는 자리다(손님 지갑에서 같이 나간다).
 */
export async function decideFor(
  brain: AIProvider,
  input: { task: string; kind: string; seats: Seat[]; ledger: LedgerEntry[]; lang?: string },
  meter: (usage: { model: string; inputTokens: number; outputTokens: number }) => number = () => 0,
): Promise<Decision> {
  const ids = input.seats.map((s) => s.id);
  try {
    const r = await brain.generateStructuredOutput({
      systemInstructions: SYS,
      input: ["## Facts", ledgerFacts(input.seats, input.ledger, input.kind), "", "## This task", `kind: ${input.kind}`, `request: ${input.task.slice(0, 2000)}`, ...(input.lang ? ["", `Write the why and risk fields in ${input.lang}.`] : [])].join("\n"),
      schema, schemaName: "director_decision", maxTokens: 16000, tier: "judgment",
    });
    const usd = meter({ model: r.model, inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0 });
    const o = r.output;
    const 맞는자리 = ids.includes(o.seat);
    return {
      seat: 맞는자리 ? o.seat : ids[0],
      effort: o.effort,
      predictedPass: Math.min(1, Math.max(0, Number(o.predictedPass) || 0)),
      estimate: o.estimate, why: o.why, risk: o.risk, usd, via: "judge",
      ...(맞는자리 ? {} : { guard: `the judge picked "${o.seat}", which is not in the list — used ${ids[0]} instead` }),
    };
  } catch (e) {
    return { seat: ids[0], effort: "normal", predictedPass: 0.5, estimate: "unknown", why: "", risk: "", usd: 0, via: "guard",
      guard: `the judge could not decide (${e instanceof Error ? e.message.slice(0, 80) : e}) — falling back to the first AI` };
  }
}

/* ────────────────────────────── 빠른 길 (모델 0) ────────────────────────────── */

/**
 * 장부가 이미 답하는 판단에는 판단자를 부르지 않는다.
 *
 * 11-20 첫 판: 판단자 한 번($0.024)이 일 한 판($0.006)의 네 배였다 — 같은 종류의 일을 같은 싼 AI 가
 * 계속 넘는데 매번 비싼 머리에게 물었다. 장부에 "이 종류는 이 AI 가 넘는다" 가 충분히 쌓였으면 그걸 쓴다.
 *
 * 문턱(숫자는 여기 한 곳):
 * - 그 (AI × 종류) 에 끝난 판이 `minRuns` 이상
 * - 통과 어림 (통과+1)/(판+2) 이 `minPass` 이상 — 5/5 는 0.86 이라 넘고, 4/5 는 0.71 이라 못 넘는다
 * - 최근 `recent` 판에 실패가 없다 — 모델이 바뀌거나 일이 어려워지면 바로 판단자에게 돌아간다
 * 넘는 자리가 여럿이면 **장부상 판당 값이 제일 싼 것**. 목록 단가가 아니라 실제로 나간 돈이다.
 */
export const FAST = { minRuns: 5, minPass: 0.8, recent: 2 } as const;
/** 장부가 답하는 종류에서 몇 판마다 한 번 더 싼 자리를 떠보나. */
export const EXPLORE = { every: 5 } as const;

export function fastPath(seats: Seat[], ledger: LedgerEntry[], kind: string): Decision | null {
  const 끝난 = ledger.filter((e) => e.passed !== undefined && e.kind === kind);
  const 후보: { id: string; n: number; pass: number; p: number; usd: number; effort: Effort }[] = [];
  for (const s of seats) {
    const xs = 끝난.filter((e) => e.seat === s.id);
    if (xs.length < FAST.minRuns) continue;
    if (xs.slice(-FAST.recent).some((e) => !e.passed)) continue;
    const pass = xs.filter((e) => e.passed).length;
    const p = (pass + 1) / (xs.length + 2);
    if (p < FAST.minPass) continue;
    // 노력: 통과한 판에서 제일 많이 쓴 것, 같으면 가벼운 쪽.
    const 셈 = new Map<Effort, number>();
    for (const e of xs) if (e.passed) 셈.set(e.effort, (셈.get(e.effort) ?? 0) + 1);
    const effort = [...EFFORTS].sort((a, b) => (셈.get(b) ?? 0) - (셈.get(a) ?? 0) || EFFORTS.indexOf(a) - EFFORTS.indexOf(b))[0];
    후보.push({ id: s.id, n: xs.length, pass, p, usd: xs.reduce((a, e) => a + (e.usd ?? 0), 0) / xs.length, effort });
  }
  if (!후보.length) return null;
  후보.sort((a, b) => a.usd - b.usd);
  const c = 후보[0];
  /*
   * **싼 쪽 떠보기** (11-21 사장님 "판단 엔진을 강화"). 장부가 답하기 시작하면 그 자리에 굳는다 —
   * 더 싼 AI 가 같은 일을 해낼 수 있어도 영영 모른다(11-20 그림 시험: 운영 기본보다 25% 싼 flare-low 가
   * 같은 결을 냈는데, 엔진이었다면 못 찾았다). 그래서 이 종류의 판이 `EXPLORE.every` 번째가 될 때마다
   * **아직 덜 써 본 더 싼 자리** 하나를 시킨다. 최근에 떨어진 자리는 안 떠본다. 판단자는 여전히 안 부른다.
   */
  const 이종류판 = ledger.filter((e) => e.kind === kind).length;
  const 굳은단가 = seats.find((s) => s.id === c.id)?.outPerMTok;
  if (굳은단가 != null && (이종류판 + 1) % EXPLORE.every === 0) {
    const 더싼 = seats
      .filter((s) => s.outPerMTok != null && s.outPerMTok < 굳은단가)
      .filter((s) => { const xs = 끝난.filter((e) => e.seat === s.id); return xs.length < FAST.minRuns && !xs.slice(-FAST.recent).some((e) => !e.passed); })
      .sort((a, b) => (a.outPerMTok ?? 0) - (b.outPerMTok ?? 0)).reverse()[0]; // 바로 아래 칸부터(한 번에 너무 내려가지 않게)
    if (더싼) {
      const xs = 끝난.filter((e) => e.seat === 더싼.id), pass = xs.filter((e) => e.passed).length;
      return {
        seat: 더싼.id, effort: c.effort, predictedPass: Math.round(((pass + 1) / (xs.length + 2)) * 100) / 100,
        estimate: `output price ${Math.round((1 - (더싼.outPerMTok ?? 0) / 굳은단가) * 100)}% lower than ${c.id}`,
        why: `Exploring: "${kind}" has settled on ${c.id} (${c.pass}/${c.n}). This is run #${이종류판 + 1}, so try the cheaper ${더싼.id} once (this kind: ${pass}/${xs.length}).`,
        risk: "It may fail — if so, record it and the next run goes back to the settled AI (director_record tells you where to escalate).",
        usd: 0, via: "explore",
      };
    }
  }
  return {
    seat: c.id, effort: c.effort, predictedPass: Math.round(c.p * 100) / 100,
    estimate: `~$${c.usd.toFixed(3)} per run (ledger average of ${c.n})`,
    why: `The ledger answered: ${c.id} passed "${kind}" ${c.pass}/${c.n} with no recent failure. The judge was not called.` +
      (후보.length > 1 ? ` Cheaper per run than the ${후보.length - 1} other AI(s) that also cleared the bar.` : ""),
    risk: "If the tasks got harder since the ledger filled up, one run may fail — after a failure the judge is called again.",
    usd: 0, via: "ledger",
  };
}

/** 판단의 문 — 장부가 답하면 값 0, 아니면 판단자 한 번. 손님 쪽에서 부르는 것은 이것 하나다. */
export async function decide(
  brain: AIProvider,
  input: { task: string; kind: string; seats: Seat[]; ledger: LedgerEntry[]; lang?: string },
  meter?: (usage: { model: string; inputTokens: number; outputTokens: number }) => number,
): Promise<Decision> {
  return fastPath(input.seats, input.ledger, input.kind) ?? decideFor(brain, input, meter);
}

/* ────────────────────────────── 떨어지면 올리기 (모델 0) ────────────────────────────── */

/**
 * **틀리면 다시 시킨다** — 팔 물건의 한 줄에 적어 놓고 11-20 까지 없던 것(11-21 "판단 엔진을 강화").
 *
 * 떨어진 판 하나를 받아 **한 칸 위**를 정한다. 판단자를 부르지 않는다 — 규칙이 뻔하고, 떨어진 직후에
 * 또 돈을 쓰게 하지 않는다.
 * - 같은 종류에서 이미 나빴던 자리(통과 어림 < 0.5, 2판 이상)는 건너뛴다
 * - 떨어진 자리보다 출력 단가가 높은 자리 중 **제일 싼 것** (한 번에 맨 위로 뛰지 않는다)
 * - 더 위가 없으면 같은 자리로 **공들이기를 한 칸 올린다**(가볍게→보통→꼼꼼히)
 * - 그것도 끝이면 null — **사람에게 넘길 때다.** 기계가 끝없이 다시 돌리지 않는다.
 */
export function escalate(seats: Seat[], ledger: LedgerEntry[], failed: LedgerEntry): Decision | null {
  const 단가 = seats.find((s) => s.id === failed.seat)?.outPerMTok;
  const 나쁨 = (id: string) => {
    const xs = ledger.filter((e) => e.passed !== undefined && e.kind === failed.kind && e.seat === id);
    return xs.length >= 2 && (xs.filter((e) => e.passed).length + 1) / (xs.length + 2) < 0.5;
  };
  const 위 = 단가 == null ? undefined : seats
    .filter((s) => s.outPerMTok != null && s.outPerMTok > 단가 && !나쁨(s.id))
    .sort((a, b) => (a.outPerMTok ?? 0) - (b.outPerMTok ?? 0))[0];
  const 판 = (seat: string) => {
    const xs = ledger.filter((e) => e.passed !== undefined && e.kind === failed.kind && e.seat === seat);
    return Math.round(((xs.filter((e) => e.passed).length + 1) / (xs.length + 2)) * 100) / 100;
  };
  if (위) return {
    seat: 위.id, effort: normEffort(failed.effort), predictedPass: 판(위.id), estimate: `output price ${단가} → ${위.outPerMTok} per M tokens`,
    why: `${failed.seat} failed "${failed.kind}". Retry one tier up on ${위.id} (judge not called).`,
    risk: "If it failed for a reason a bigger AI won't fix (vague request, wrong check), going up won't help — after two failures, suspect the request and the check.",
    usd: 0, via: "escalate",
  };
  const i = EFFORTS.indexOf(normEffort(failed.effort));
  if (i < EFFORTS.length - 1) return {
    seat: failed.seat, effort: EFFORTS[i + 1], predictedPass: 판(failed.seat), estimate: `fix rounds ${roundsOf(failed.effort)} → ${roundsOf(EFFORTS[i + 1])}`,
    why: `No higher AI than ${failed.seat}. Same AI, effort raised ${EFFORTS[i]} → ${EFFORTS[i + 1]}.`,
    risk: "More rounds may not fix this task.", usd: 0, via: "escalate",
  };
  return null;
}

/**
 * **배우기** (12-02 사장님 "해" — 로키를 진짜 고리(예측→만들기→판정→**배우기**)로).
 *
 * 전에는 떨어지면 `escalate` 가 기계적으로 한 칸 위 AI 로 올렸다. 학생 AI 학습 실험(12-01)에서 세 번을 내리
 * "fable 로 올려라" 했는데, 막힌 곳은 일하는 AI 가 아니라 **판 설계**(반복 횟수·재료·학생 크기)였다.
 * 이제 떨어진 판과 그 일의 앞 판들(결과·바깥 성과 포함)을 판단자에게 보여 주고 고르게 한다:
 *   - `seat`   더 센 AI 가 필요하다(일하는 AI 의 실력이 모자랐다는 근거가 있을 때만)
 *   - `design` 같은 AI 로, **한 가지만** 바꿔 다시 한다(무엇을 바꾸는지 구체적으로)
 *   - `stop`   더 해도 안 된다/돈만 든다 — 사람에게 넘긴다
 * 그리고 같은 종류 다음 판단 때 읽을 **교훈 한 줄**을 남긴다. 실패해도 던지지 않는다 — null 이면 옛 올림으로.
 */
const learnSchema = z.object({
  change: z.enum(["seat", "design", "stop"]).describe("seat = a stronger AI is needed (only with evidence the worker lacked skill); design = same AI, change ONE thing in how the task is set up; stop = more rounds won't help or cost too much — hand to a person"),
  what: z.string().describe("For design: the ONE concrete change for the next round (a parameter, the data, the check, the scope). For seat/stop: one line on why."),
  lesson: z.string().describe("One short, reusable lesson for this KIND of task that the next decision should know (not specific to this one run)."),
  predictedPass: z.number().describe("Probability (0-1) the next round passes with this change."),
  why: z.string().describe("Two lines, citing the attempts and outcomes below."),
});

const LEARN_SYS = [
  "You are the **learning step** of an engine that assigns tasks to AIs. A task just failed its checks.",
  "Read every attempt of this task (seat, effort, result, partial score, real-world outcome) and the person's AI notes.",
  "- Do NOT default to a stronger AI. Pick `seat` only if the attempts show the worker AI itself was the limit.",
  "- If attempts changed nothing important between them, or outcomes stayed flat, the setup is the problem → `design`, and name ONE change.",
  "- If two or more rounds failed with similar scores and no clear lever is left, or the cost is rising without gain → `stop`.",
  "- Never invent numbers. Write `what`, `lesson`, `why` in the same language as the task text.",
].join("\n");

export type Lesson = { change: "seat" | "design" | "stop"; what: string; lesson: string; predictedPass: number; why: string; usd: number };

/** 이 일의 앞 판들(parent 줄 + 같은 일 글) — 오래된 것부터. */
export function lineageOf(ledger: (LedgerEntry & { id?: string })[], failed: LedgerEntry & { id?: string; parent?: string }): (LedgerEntry & { id?: string })[] {
  const byId = new Map(ledger.filter((e) => e.id).map((e) => [e.id!, e]));
  const out: (LedgerEntry & { id?: string })[] = [];
  let cur: (LedgerEntry & { id?: string; parent?: string }) | undefined = failed;
  const seen = new Set<string>();
  while (cur && !seen.has(cur.id ?? "")) { out.unshift(cur); seen.add(cur.id ?? ""); cur = cur.parent ? byId.get(cur.parent) : undefined; }
  const head = failed.task.slice(0, 120);
  for (const e of ledger) if (!seen.has(e.id ?? "") && e.kind === failed.kind && e.task.slice(0, 120) === head) out.unshift(e);
  return out.slice(-8);
}

export async function learnFor(
  brain: AIProvider,
  input: { seats: Seat[]; ledger: LedgerEntry[]; failed: LedgerEntry & { id?: string; parent?: string }; lang?: string },
  meter: (usage: { model: string; inputTokens: number; outputTokens: number }) => number = () => 0,
): Promise<Lesson | null> {
  const 판들 = lineageOf(input.ledger as (LedgerEntry & { id?: string })[], input.failed).map((e, i) =>
    `${i + 1}. ${e.seat}/${e.effort} · ${e.passed === undefined ? "not recorded" : e.passed ? "pass" : "FAIL"}${e.score ? ` (${e.score.met}/${e.score.total} checks)` : ""}` +
    `${e.usd != null ? ` · $${e.usd.toFixed(2)}` : ""}${e.outcome ? ` · outcome ${e.outcome.metric}=${e.outcome.value}${e.outcome.note ? ` (${e.outcome.note})` : ""}` : ""}${e.failedChecks ? ` · failed checks: ${e.failedChecks}` : ""}${e.lesson ? ` · lesson: ${e.lesson}` : ""}`);
  try {
    const r = await brain.generateStructuredOutput({
      systemInstructions: LEARN_SYS,
      input: ["## Facts", ledgerFacts(input.seats, input.ledger, input.failed.kind), "",
        "## The task", `kind: ${input.failed.kind}`, `request: ${input.failed.task.slice(0, 2000)}`, "",
        "## Attempts of this task (oldest first)", ...판들, ...(input.lang ? ["", `Write the what, lesson and why fields in ${input.lang}.`] : [])].join("\n"),
      schema: learnSchema, schemaName: "director_learn", maxTokens: 16000, tier: "judgment",
    });
    const usd = meter({ model: r.model, inputTokens: r.inputTokens ?? 0, outputTokens: r.outputTokens ?? 0 });
    const o = r.output;
    return { change: o.change, what: o.what, lesson: o.lesson.slice(0, 300), predictedPass: Math.min(1, Math.max(0, Number(o.predictedPass) || 0)), why: o.why, usd };
  } catch { return null; }
}

/**
 * **받을까, 올릴까** (11-23 실험에서 섬: engine/docs/image-judge-cascade-design.md 2b·3판).
 * 순서: ① 기계 확인이 있으면 그게 먼저(값 0) ② 없거나 애매하면 일한 AI 의 자신감을 문턱 τ 에 댄다.
 * τ 는 **이 손님 장부에서 다시 맞춘다** — AI 가 말하는 자신감은 부풀어 있다(같은 화가 판정에서 싼 AI 가
 * 틀린 답에 0.8 이상을 말했다). 장부가 모자라면 실측 기본값 0.93.
 */
export const CHECK = { defaultTau: 0.93, target: 0.9, minRows: 8, minAbove: 4 } as const;
export function calibrateTau(ledger: LedgerEntry[], kind: string, seat: string): { tau: number; from: "ledger" | "default"; n: number } {
  const xs = ledger.filter((e) => e.kind === kind && e.seat === seat && e.confidence != null && e.passed !== undefined && e.machine !== "pass" && e.machine !== "fail");
  if (xs.length < CHECK.minRows) return { tau: CHECK.defaultTau, from: "default", n: xs.length };
  const grid = [0.5, 0.6, 0.7, 0.75, 0.8, 0.85, 0.9, 0.93, 0.95, 0.97, 0.99];
  for (const t of grid) {
    const above = xs.filter((e) => (e.confidence ?? 0) >= t);
    if (above.length >= CHECK.minAbove && above.filter((e) => e.passed).length / above.length >= CHECK.target) return { tau: t, from: "ledger", n: xs.length };
  }
  return { tau: 1.01, from: "ledger", n: xs.length }; // 어느 자신감에서도 90% 를 못 넘었다 → 늘 올린다
}
export function checkGate(ledger: LedgerEntry[], e: { kind: string; seat: string }, confidence: number | undefined, machine?: "pass" | "fail" | "unsure"):
  { action: "accept" | "escalate"; tau?: number; why: string } {
  if (machine === "pass") return { action: "accept", why: "Machine check passed — accepted without asking an AI (cost $0)." };
  if (machine === "fail") return { action: "escalate", why: "Machine check failed — escalate." };
  if (confidence == null || !Number.isFinite(confidence)) return { action: "escalate", why: "No machine verdict and no confidence given — escalate to be safe." };
  const c = confidence > 1 ? confidence / 100 : confidence;
  const { tau, from, n } = calibrateTau(ledger, e.kind, e.seat);
  const src = from === "ledger" ? `calibrated on your ledger (${n} runs of ${e.seat} on "${e.kind}")` : `default from measurement — calibrates after ${CHECK.minRows} recorded runs with confidence (have ${n})`;
  return c >= tau
    ? { action: "accept", tau, why: `Confidence ${c.toFixed(2)} ≥ threshold ${tau} (${src}).` }
    : { action: "escalate", tau, why: `Confidence ${c.toFixed(2)} < threshold ${tau} (${src}). Self-reported confidence runs high, so the bar is set by results, not by the AI.` };
}

/** effort → 고치기 바퀴 수. 로키의 `roundsFor` 와 같은 숫자(light 1 · normal 3 · thorough 8). 옛 한국어 값도 받는다(head_ab 재현). */
export const roundsOf = (e: Effort | string): number => { const n = normEffort(e); return n === "light" ? 1 : n === "thorough" ? 8 : 3; };
