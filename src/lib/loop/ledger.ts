import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * **루프** (11-29 사장님 이름) — 만들기 · 판단 · 예측 · 배우기 넷을 한 고리로 돌리는 엔진의 장부.
 *
 *   예측  만들기 **전에** "이 일이 기계 판정을 통과할 확률"을 적는다(지난 판들로, 잠근 식).
 *   만들기 도트 작업실 생성기(글→캐릭터, 걷기, 4방향, 동작).
 *   판단  생성기에 이미 붙은 기계 검사(격자·캐릭터 수·다리 문…)가 통과/실패를 낸다.
 *   배우기 예측과 판정의 차이로 (1) 다음 예측을 고치고 (2) **규칙 숫자 하나**를 바꾼다 — 지금은 걷기의 최대 시도 횟수.
 *          코드는 못 바꾼다. 바꾸는 건 근거가 LOOP_MIN 판 이상 쌓였을 때만.
 *
 * **손님 반응(받음·다시·나감)은 적지 않는다** — 사장님이 그 방식을 거절했다(11-27). 배우는 재료는 기계 판정뿐이다.
 * 새 표를 안 만든다(이 기계엔 DDL 열쇠가 없다) — 도트 장부와 같은 `dot_purchases` 에 sku `loop`, credits 0, source `loop` 로 한 줄씩.
 * credits 가 0 이고 sku 가 달라 토큰 잔액·하트·결제 세기 어디에도 안 섞인다. 그림·글 원문은 안 남긴다(종류·방식·숫자만).
 */
export const LOOP_MIN = 20;
const SKU = "loop";

export type LoopRun = { at: string; kind: string; m: string; p: number; n: number; ok: boolean; t: number; usd: number };

const fmt = (r: Omit<LoopRun, "at">) =>
  `loop1|k=${r.kind}|m=${r.m}|p=${r.p.toFixed(3)}|n=${r.n}|ok=${r.ok ? 1 : 0}|t=${r.t}|usd=${r.usd.toFixed(4)}`.slice(0, 120);

function parse(ref: string, at: string): LoopRun | null {
  if (!ref?.startsWith("loop1|")) return null;
  const kv = Object.fromEntries(ref.split("|").slice(1).map((s) => [s.slice(0, s.indexOf("=")), s.slice(s.indexOf("=") + 1)]));
  if (!kv.k) return null;
  return { at, kind: kv.k, m: kv.m ?? "", p: Number(kv.p), n: Number(kv.n), ok: kv.ok === "1", t: Number(kv.t), usd: Number(kv.usd) };
}

export async function loopRuns(db: SupabaseClient, kind?: string, limit = 2000): Promise<LoopRun[]> {
  const { data, error } = await db.from("dot_purchases").select("ref, created_at").eq("sku", SKU).eq("source", "loop")
    .order("created_at", { ascending: false }).limit(limit);
  if (error) throw new Error(error.message);
  const xs = (data ?? []).map((r) => parse(String(r.ref ?? ""), String(r.created_at))).filter((r): r is LoopRun => !!r);
  return kind ? xs.filter((r) => r.kind === kind) : xs;
}

/**
 * 예측(잠근 식, 11-29): 같은 종류의 최근 300판에서 (통과+1)/(판수+2). 판이 없으면 0.5 = "모름".
 * 모델을 부르지 않는다(돈 0). 판이 쌓일수록 실제 통과율로 간다 — 그게 배우기의 첫째 몫이다.
 */
export function predictFrom(runs: LoopRun[]): { p: number; n: number } {
  const xs = runs.slice(0, 300);
  const ok = xs.filter((r) => r.ok).length;
  return { p: (ok + 1) / (xs.length + 2), n: xs.length };
}

export async function loopPredict(db: SupabaseClient, kind: string): Promise<{ p: number; n: number }> {
  try { return predictFrom(await loopRuns(db, kind, 600)); } catch { return { p: 0.5, n: 0 }; }
}

/** 한 판을 적는다. 장부가 막혀도 손님 일은 멈추지 않는다(적기 실패는 로그만). */
export async function loopRecord(db: SupabaseClient, userId: string, r: Omit<LoopRun, "at">): Promise<void> {
  const { error } = await db.from("dot_purchases").insert({ user_id: userId, sku: SKU, credits: 0, menhera_days: 0, source: "loop", ref: fmt(r) });
  if (error) console.log(`[loop] 못 적음: ${error.message}`);
}

/**
 * 배우기의 둘째 몫 — **걷기 최대 시도 횟수**(기본 3).
 * 잠근 규칙(11-29, 숫자 보기 전): 마지막 시도(3번째)가 **LOOP_MIN 판 넘게 한 번도 통과를 살리지 못했으면** 그 시도를 뺀다(3→2).
 * 2번째도 같은 근거로 0 이면 2→1. 살린 적이 한 번이라도 있으면 그대로 둔다. 지어낸 문턱이 아니라 "더한 것이 0" 만 본다.
 * 근거가 LOOP_MIN 판이 안 되면 바꾸지 않는다.
 */
export function walkTriesFrom(runs: LoopRun[]): { max: number; why: string; byTry: number[]; n: number } {
  const xs = runs.filter((r) => r.m === "hybrid" && r.t >= 1);
  const byTry = [1, 2, 3].map((k) => xs.filter((r) => r.ok && r.t === k).length);
  const reached = (k: number) => xs.filter((r) => r.t >= k).length; // k번째 시도까지 간 판
  let max = 3;
  for (const k of [3, 2]) {
    if (max !== k) break;
    if (reached(k) >= LOOP_MIN && byTry[k - 1] === 0) max = k - 1;
  }
  const why = xs.length < LOOP_MIN
    ? `근거 ${xs.length}판 — ${LOOP_MIN}판 전엔 안 바꾼다(기본 3)`
    : max < 3 ? `${max + 1}번째 시도가 ${reached(max + 1)}판 동안 통과를 한 번도 못 살렸다 → ${max}번까지만` : `늦은 시도도 통과를 살렸다(2번째 ${byTry[1]}판·3번째 ${byTry[2]}판) → 3번 그대로`;
  return { max, why, byTry, n: xs.length };
}

export async function walkMaxTries(db: SupabaseClient): Promise<number> {
  try { return walkTriesFrom(await loopRuns(db, "walk", 2000)).max; } catch { return 3; }
}

/** 예측이 맞았나 — 브라이어 점수(낮을수록 좋다). "모름"(0.5)으로만 찍으면 0.25. 그보다 낮아야 배운 것이다. */
const brier = (xs: LoopRun[]) => (xs.length ? xs.reduce((s, r) => s + (r.p - (r.ok ? 1 : 0)) ** 2, 0) / xs.length : null);

export const KIND_LABEL: Record<string, { ko: string; en: string }> = {
  create: { ko: "글 → 캐릭터", en: "Text → character" },
  walk: { ko: "걷기", en: "Walk" },
  "motion-turn": { ko: "4방향", en: "4 directions" },
  "motion-idle": { ko: "숨쉬기", en: "Idle" },
  "motion-wave": { ko: "손 흔들기", en: "Wave" },
  "motion-custom": { ko: "글로 적은 동작", en: "Custom motion" },
};

export type LoopState = {
  total: number; since: string | null; usd: number;
  kinds: { kind: string; n: number; pass: number; nextP: number; brier: number | null; brierFirst: number | null; brierLast: number | null; usd: number }[];
  walk: ReturnType<typeof walkTriesFrom>;
  recent: { at: string; kind: string; p: number; ok: boolean }[];
};

export async function loopState(db: SupabaseClient): Promise<LoopState> {
  const all = await loopRuns(db, undefined, 5000);
  const kinds = [...new Set(all.map((r) => r.kind))].map((kind) => {
    const xs = all.filter((r) => r.kind === kind);           // 새것이 앞
    const old = [...xs].reverse();
    const half = Math.floor(old.length / 2);
    return {
      kind, n: xs.length, pass: xs.filter((r) => r.ok).length, nextP: predictFrom(xs).p,
      brier: brier(xs), brierFirst: half >= 5 ? brier(old.slice(0, half)) : null, brierLast: half >= 5 ? brier(old.slice(half)) : null,
      usd: xs.reduce((s, r) => s + (r.usd || 0), 0),
    };
  }).sort((a, b) => b.n - a.n);
  return {
    total: all.length, since: all.at(-1)?.at ?? null, usd: all.reduce((s, r) => s + (r.usd || 0), 0), kinds,
    walk: walkTriesFrom(all.filter((r) => r.kind === "walk")),
    recent: all.slice(0, 12).map((r) => ({ at: r.at, kind: r.kind, p: r.p, ok: r.ok })),
  };
}
