/**
 * **무제한 구독** (11-30 사장님 "결제로 이어질라면 10000원에 무제한 팔자 · 할인이라고 4900원에").
 * 순수 값·함수만 — DB·Polar 는 polar.ts / turn.ts 가 부른다.
 *
 * 사장님이 정한 것: 매달 자동 결제 · **12월 31일까지 출시 기념 4,900원, 그 뒤 10,000원** · 하루 300턴 상한(화면엔 "무제한").
 *
 * ## 할인 표시가 거짓이 안 되게
 * "10,000원 → 4,900원" 은 **끝나는 날이 있고 그 뒤 실제로 10,000원** 이어야 맞는 말이다(허위 할인 표시 금지).
 * 그래서 값은 날짜가 고른다 — 12월 31일(한국 시간)이 지나면 화면도 결제창도 **스스로** 10,000원 상품으로 바뀐다.
 * 사람이 날짜를 기억해 바꾸는 구조면 잊는 날 거짓 할인이 된다([[standard-copied-into-three-tools]] "문은 만드는 자리에").
 *
 * ## 저장
 * 새 표를 못 만든다(DDL 열쇠 없음). 11-11 에 멘헤라를 빼며 안 쓰게 된 `dot_entitlements.menhera_until` 을
 * **"무제한 끝나는 때"** 로 다시 쓴다 — 그때 살아 있는 구독 0건을 확인하고 뺀 칸이라 섞일 값이 없다(money.ts 101줄).
 */

/** 하루 상한 — 사람은 거의 안 닿고, 자동 반복은 막는다. 한 턴 약 0.46원 → 하루 최대 약 140원. */
export const UNLIMITED_DAILY_CAP = 300;

/** 처음 온 사람의 무료 체험 일수(11-30 사장님 "일단 다 해봐" — 첫날 5턴 벽을 낮춘다). */
export const UNLIMITED_TRIAL_DAYS = 3;

/** 출시 기념가가 끝나는 순간: 2026-12-31 24:00 한국 시간. */
export const LAUNCH_SALE_ENDS = Date.parse("2027-01-01T00:00:00+09:00");

export const UNLIMITED_PLANS = {
  sale: { key: "unlimited", won: 4900, price: "4,900원", usd: "$3.99" },
  full: { key: "unlimited_full", won: 10000, price: "10,000원", usd: "$7.99" },
} as const;

/** 지금 파는 값. 세일 중이면 정가도 같이 준다(화면이 줄을 긋는다). */
export function unlimitedOffer(now = Date.now()) {
  const onSale = now < LAUNCH_SALE_ENDS;
  return {
    onSale,
    plan: onSale ? UNLIMITED_PLANS.sale : UNLIMITED_PLANS.full,
    listPrice: UNLIMITED_PLANS.full.price,
    saleEndsLabel: "12월 31일",
    saleEndsLabelEn: "Dec 31",
  };
}

/** 무제한이 살아 있나. `until` 은 dot_entitlements.menhera_until(ISO) 그대로. */
export function unlimitedActive(until: string | null | undefined, now = Date.now()): boolean {
  if (!until) return false;
  const t = Date.parse(until);
  return Number.isFinite(t) && t > now;
}

/**
 * 끝난 지 얼마 안 됐나 — 갱신 결제가 났는지 Polar 에 다시 물어볼 때. 끝난 뒤 7일까지만 묻는다
 * (그 뒤는 해지한 사람이다. 매 턴 바깥에 묻지 않는다 — 첫 글자 속도가 이 앱의 전부다).
 */
export function unlimitedJustLapsed(until: string | null | undefined, now = Date.now()): boolean {
  if (!until) return false;
  const t = Date.parse(until);
  return Number.isFinite(t) && t <= now && now - t < 7 * 86_400_000;
}
