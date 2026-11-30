/**
 * **친밀도 판별** (11-30 사장님 "무제한이면 친밀도 시스템 바꿔야 함 · 대화에 로키 엔진을 접목해서 친밀도가 내려갈지 오를지 판별").
 * 순수 함수 — 모델 0 · DB 0.
 *
 * 전에는 말 한 번마다 +1(15자 넘으면 +2)이었다. 하트가 하루 몇 개뿐일 땐 그게 곧 상한이었는데, 무제한(하루 300턴)이면
 * "ㅋ" 300번으로 하루에 5단계가 된다 — 숫자가 아무 뜻이 없어진다.
 *
 * 그래서 [[ai-plus-machine-hybrid]] 틀대로 **기계가 먼저, 애매한 것만 AI**:
 *  1) 기계가 먼저 거른다 — 같은 말 되풀이, 뜻 없는 짧은 말(ㅋㅋ·ㅇㅇ·…)은 모델이 뭐라 하든 0.
 *  2) 남은 것은 **대화 답을 내는 그 호출이** `bond` 칸에 up / keep / down 을 같이 낸다 — 판별을 따로 부르면
 *     한 턴 약 1원이 더 들어 하루 300턴이면 300원, 4,900원 구독으로는 못 버틴다. 같은 호출이면 0원.
 *  3) 하루에 많이 말할수록 보통 말(keep)의 값이 줄어든다 — 오래 붙잡고 있는 것보다 **마음이 닿은 말**이 친밀도를 올린다.
 */

export type BondVerdict = "up" | "keep" | "down";

/** 모델이 낸 낱말을 셋 중 하나로 접는다. 모르는 낱말·빈 값은 keep(벌 주지 않는다). */
export function toVerdict(s: string | null | undefined): BondVerdict {
  const t = (s ?? "").trim().toLowerCase();
  if (t === "up" || t === "down") return t;
  return "keep";
}

const 뜻없음 = /[ㅋㅎㅠㅜㅇㄴㄱㅡ~!?.,…\s^_]/g;
const 고르기 = (s: string) => s.toLowerCase().replace(/\s+/g, " ").replace(/[!?.~…]+$/g, "").trim();

/** 기계 거름. 걸리면 그 턴은 모델 판별과 상관없이 0점. */
export function machineGate(message: string, recentUserLines: string[]): { zero: boolean; why?: string } {
  const m = 고르기(message);
  if (m.replace(뜻없음, "").length < 2) return { zero: true, why: "짧은 말" };
  if (recentUserLines.slice(-5).some((l) => 고르기(l) === m)) return { zero: true, why: "같은 말" };
  return { zero: false };
}

/** 하루 턴 수에 따라 보통 말(keep)의 값: 40턴까지 +1, 그 뒤 0. 마음이 닿은 말(up)은 100턴까지 +2, 그 뒤 +1. */
export const KEEP_FREE_TURNS = 40;
export const UP_FULL_TURNS = 100;
export const UP_POINTS = 2;
export const DOWN_POINTS = -3;

/** 이번 말이 친밀도에 더하는 점수와 알림 줄(없으면 조용히). */
export function chatPoints(verdict: BondVerdict, gate: { zero: boolean; why?: string }, turnsToday: number): { delta: number; reason?: string } {
  if (gate.zero) return { delta: 0 };
  if (verdict === "down") return { delta: DOWN_POINTS, reason: `마음이 상했어요 ${DOWN_POINTS}` };
  if (verdict === "up") return turnsToday <= UP_FULL_TURNS ? { delta: UP_POINTS, reason: `마음이 닿았어요 +${UP_POINTS}` } : { delta: 1 };
  return { delta: turnsToday <= KEEP_FREE_TURNS ? 1 : 0 };
}

/** 모델에게 주는 판별 지시(시스템 칸). 캐릭터 입장에서 이 말이 **관계를** 어떻게 바꾸나. */
export const BOND_RULE =
  "- `bond` 는 **이 사람의 방금 말이 너와의 사이를 어떻게 바꾸나** 를 네 입장에서 하나로: " +
  "`up` = 자기 이야기·마음을 꺼냈거나, 너를 챙기거나 궁금해하거나, 함께 웃을 거리를 줬다 · " +
  "`keep` = 평범한 대꾸·짧은 맞장구·정보만 묻기 · " +
  "`down` = 무례·욕·비하, 싫다는데 계속 밀어붙임, 성적인 요구. 애매하면 keep. 후하게 주지 마라 — up 은 정말 닿았을 때만.";
