import type { SupabaseClient } from "@supabase/supabase-js";
import { HEART_PACKS } from "@/lib/dot/money";
import { grantHearts } from "@/lib/dot/grant-hearts";
import { PIXEL_PACK, grantPixelPack } from "@/lib/pixel/credits";
import { UNLIMITED_PLANS, unlimitedOffer } from "@/lib/dot/unlimited";

/**
 * **웹 결제 — Polar** (11-22 사장님 "도도 말고" → Polar, "건전하자나 그냥해").
 *
 * 앱 안은 Play 결제(구글 정책), 앱 밖 웹은 이 길. 둘 다 `grantHearts` 한 자리로 모인다.
 *
 * 흐름: 하트 묶음 누름 → 서버가 Polar 결제창을 만든다(`metadata.user`·`metadata.pack`) →
 * 돈 내고 돌아오면 `/api/dot/pay/polar/return?checkout_id=…` 가 **Polar 에 직접 물어** `succeeded`
 * 이고 주인이 같을 때만 하트를 준다. 화면이 하는 말은 믿지 않는다.
 * 탭을 닫고 안 돌아온 사람은 하트 가게에 다시 오면 쿠키(`dot_polar_co`)로 같은 확인을 한 번 더 한다.
 *
 * 설정(Railway dot-web):
 *   POLAR_DOT_TOKEN     — Polar 조직 열쇠(checkouts:read·write). **비밀, 사장님 손으로 넣는다.**
 *   POLAR_DOT_PRODUCTS  — `hearts_10=<상품id>,hearts_30=<id>,hearts_60=<id>` (비밀 아님)
 * 둘 다 있어야 웹 결제가 열린다.
 */
const API = "https://api.polar.sh/v1";
export const POLAR_COOKIE = "dot_polar_co";

function 상품표(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const kv of (process.env.POLAR_DOT_PRODUCTS ?? "").split(",")) {
    const [k, v] = kv.split("=").map((x) => x?.trim());
    if (k && v) out[k] = v;
  }
  return out;
}

export const polarOpen = () => !!(process.env.POLAR_DOT_TOKEN ?? "").trim() && HEART_PACKS.every((p) => 상품표()[p.key]);

async function polar(path: string, init?: RequestInit) {
  const res = await fetch(API + path, {
    ...init,
    headers: { authorization: `Bearer ${(process.env.POLAR_DOT_TOKEN ?? "").trim()}`, "content-type": "application/json", ...(init?.headers ?? {}) },
    cache: "no-store",
  });
  const body = await res.json().catch(() => ({}));
  return { ok: res.ok, status: res.status, body: body as Record<string, unknown> };
}

export async function createHeartCheckout(a: { userId: string; pack: string; origin: string; ip?: string | null }) {
  const pack = HEART_PACKS.find((p) => p.key === a.pack);
  const product = 상품표()[a.pack];
  if (!pack || !product) return { ok: false as const, error: "그런 묶음이 없어요." };
  const r = await polar("/checkouts/", {
    method: "POST",
    body: JSON.stringify({
      products: [product],
      external_customer_id: a.userId,
      metadata: { user: a.userId, pack: pack.key },
      success_url: `${a.origin}/api/dot/pay/polar/return?checkout_id={CHECKOUT_ID}`,
      ...(a.ip ? { customer_ip_address: a.ip } : {}),
      locale: "ko",
    }),
  });
  const url = typeof r.body.url === "string" ? r.body.url : "";
  const id = typeof r.body.id === "string" ? r.body.id : "";
  if (!r.ok || !url || !id) return { ok: false as const, error: "결제창을 못 열었어요. 잠시 뒤 다시 눌러 주세요.", note: `${r.status} ${JSON.stringify(r.body.detail ?? r.body.error ?? "").slice(0, 200)}` };
  return { ok: true as const, url, id };
}

export type ClaimResult =
  | { ok: true; hearts: number; already: boolean }
  | { ok: false; reason: "아직" | "남의것" | "없음" | "못물어봄" | "못줌"; note?: string };

/** 결제창 하나를 확인하고, 다 냈으면 하트를 준다. 몇 번 불러도 한 번만 준다(번호표 = checkout id). */
export async function claimCheckout(db: SupabaseClient, userId: string, checkoutId: string): Promise<ClaimResult> {
  if (!/^[0-9a-f-]{36}$/i.test(checkoutId)) return { ok: false, reason: "없음" };
  const r = await polar(`/checkouts/${checkoutId}`);
  if (r.status === 404) return { ok: false, reason: "없음" };
  if (!r.ok) return { ok: false, reason: "못물어봄", note: String(r.status) };
  const meta = (r.body.metadata ?? {}) as Record<string, string>;
  if (meta.user !== userId) return { ok: false, reason: "남의것" };
  if (r.body.status !== "succeeded") return { ok: false, reason: "아직", note: String(r.body.status) };
  const pack = HEART_PACKS.find((p) => p.key === meta.pack);
  if (!pack) return { ok: false, reason: "없음", note: `pack ${meta.pack}` };
  const 줌 = await grantHearts(db, { userId, hearts: pack.hearts, sku: pack.key, source: "polar", ref: checkoutId });
  if (!줌.ok) return { ok: false, reason: "못줌", note: 줌.error };
  return { ok: true, hearts: pack.hearts, already: 줌.already };
}

/* ── 진짜 도트 변환 10장(11-24) — 같은 Polar 조직·같은 확인 방식, 주는 자리만 다르다(하트 지갑 말고 장수 장부). ── */

export const pixelPayOpen = () => !!(process.env.POLAR_DOT_TOKEN ?? "").trim() && !!상품표()[PIXEL_PACK.key];

export async function createPixelCheckout(a: { userId: string; origin: string; ip?: string | null; en: boolean }) {
  const product = 상품표()[PIXEL_PACK.key];
  if (!product) return { ok: false as const, error: a.en ? "Payments aren't open yet." : "결제가 아직 안 열렸어요." };
  const r = await polar("/checkouts/", {
    method: "POST",
    body: JSON.stringify({
      products: [product],
      external_customer_id: a.userId,
      metadata: { user: a.userId, pack: PIXEL_PACK.key },
      success_url: `${a.origin}/api/pixel/pay/return?checkout_id={CHECKOUT_ID}`,
      ...(a.ip ? { customer_ip_address: a.ip } : {}),
      locale: a.en ? "en" : "ko",
    }),
  });
  const url = typeof r.body.url === "string" ? r.body.url : "";
  const id = typeof r.body.id === "string" ? r.body.id : "";
  if (!r.ok || !url || !id) return { ok: false as const, error: a.en ? "Couldn't open checkout. Try again." : "결제창을 못 열었어요. 잠시 뒤 다시 눌러 주세요.", note: `${r.status} ${JSON.stringify(r.body.detail ?? r.body.error ?? "").slice(0, 200)}` };
  return { ok: true as const, url, id };
}

export async function claimPixelCheckout(db: SupabaseClient, userId: string, checkoutId: string):
  Promise<{ ok: true; already: boolean } | { ok: false; reason: "아직" | "남의것" | "없음" | "못물어봄" | "못줌"; note?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(checkoutId)) return { ok: false, reason: "없음" };
  const r = await polar(`/checkouts/${checkoutId}`);
  if (r.status === 404) return { ok: false, reason: "없음" };
  if (!r.ok) return { ok: false, reason: "못물어봄", note: String(r.status) };
  const meta = (r.body.metadata ?? {}) as Record<string, string>;
  if (meta.user !== userId) return { ok: false, reason: "남의것" };
  if (meta.pack !== PIXEL_PACK.key) return { ok: false, reason: "없음", note: `pack ${meta.pack}` };
  if (r.body.status !== "succeeded") return { ok: false, reason: "아직", note: String(r.body.status) };
  try { return { ok: true, ...(await grantPixelPack(db, userId, checkoutId)) }; }
  catch (e) { return { ok: false, reason: "못줌", note: (e as Error).message }; }
}

/* ── 무제한 구독(11-30) — 같은 Polar 조직, 매달 자동 결제. 값·날짜는 unlimited.ts 한 곳. ──
 *
 * 알림(webhook)을 안 받는다 — 받는 쪽을 새로 열면 서명·재시도·순서를 다 지어야 한다. 대신 **필요할 때 Polar 에 직접 묻는다**:
 *  · 결제창에서 돌아올 때(claimUnlimitedCheckout)
 *  · 무제한이 끝난 직후 7일 안에 대화할 때(turn.ts → syncUnlimited) — 갱신 결제가 났으면 끝나는 때를 밀어 준다
 * 토큰에 `subscriptions:read` · `customer_sessions:write` 권한이 있어야 한다(없으면 못 물어봄으로 떨어지고, 자격은 안 준다).
 */

export const unlimitedPayOpen = (now = Date.now()) => !!(process.env.POLAR_DOT_TOKEN ?? "").trim() && !!상품표()[unlimitedOffer(now).plan.key];

export async function createUnlimitedCheckout(a: { userId: string; origin: string; ip?: string | null; en: boolean }) {
  const { plan } = unlimitedOffer();
  const product = 상품표()[plan.key];
  if (!product) return { ok: false as const, error: a.en ? "Payments aren't open yet." : "결제가 아직 안 열렸어요." };
  const r = await polar("/checkouts/", {
    method: "POST",
    body: JSON.stringify({
      products: [product],
      external_customer_id: a.userId,
      metadata: { user: a.userId, pack: plan.key },
      success_url: `${a.origin}/api/dot/pay/polar/return?checkout_id={CHECKOUT_ID}`,
      ...(a.ip ? { customer_ip_address: a.ip } : {}),
      locale: a.en ? "en" : "ko",
    }),
  });
  const url = typeof r.body.url === "string" ? r.body.url : "";
  const id = typeof r.body.id === "string" ? r.body.id : "";
  if (!r.ok || !url || !id) return { ok: false as const, error: a.en ? "Couldn't open checkout. Try again." : "결제창을 못 열었어요. 잠시 뒤 다시 눌러 주세요.", note: `${r.status} ${JSON.stringify(r.body.detail ?? r.body.error ?? "").slice(0, 200)}` };
  return { ok: true as const, url, id };
}

/** 무제한 결제창 하나를 확인한다. 다 냈으면 구독을 Polar 에서 읽어 끝나는 때를 적는다. 몇 번 불러도 같다. */
export async function claimUnlimitedCheckout(db: SupabaseClient, userId: string, checkoutId: string):
  Promise<{ ok: true; until: string } | { ok: false; reason: "아직" | "남의것" | "없음" | "못물어봄" | "못줌"; note?: string }> {
  if (!/^[0-9a-f-]{36}$/i.test(checkoutId)) return { ok: false, reason: "없음" };
  const r = await polar(`/checkouts/${checkoutId}`);
  if (r.status === 404) return { ok: false, reason: "없음" };
  if (!r.ok) return { ok: false, reason: "못물어봄", note: String(r.status) };
  const meta = (r.body.metadata ?? {}) as Record<string, string>;
  if (meta.user !== userId) return { ok: false, reason: "남의것" };
  if (meta.pack !== UNLIMITED_PLANS.sale.key && meta.pack !== UNLIMITED_PLANS.full.key) return { ok: false, reason: "없음", note: `pack ${meta.pack}` };
  if (r.body.status !== "succeeded") return { ok: false, reason: "아직", note: String(r.body.status) };
  const s = await syncUnlimited(db, userId);
  if (!s.ok && s.reason === "못물어봄") {
    /* 구독을 못 읽어도(열쇠 권한·Polar 장애) **돈은 이미 냈다** — 결제창 확인만으로 31일을 먼저 켠다.
       "돈은 빠졌는데 무제한이 안 켜졌다" 가 제일 나쁜 고장이다. 갱신은 권한이 생긴 뒤 syncUnlimited 가 잡는다. */
    const until = new Date(Date.now() + 31 * 86_400_000).toISOString();
    const 지금 = await readUnlimitedUntil(db, userId);
    const 늦은쪽 = 지금 && Date.parse(지금) > Date.parse(until) ? 지금 : until;
    const { error } = await db.from("dot_entitlements").upsert({ user_id: userId, menhera_until: 늦은쪽, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    if (error) return { ok: false, reason: "못줌", note: error.message };
    const { data: 있던 } = await db.from("dot_purchases").select("id").eq("ref", checkoutId).eq("source", "polar").maybeSingle();
    if (!있던) await db.from("dot_purchases").insert({ user_id: userId, sku: "unlimited", credits: 0, menhera_days: 31, source: "polar", ref: checkoutId });
    console.log(`[dot] 무제한: 구독을 못 읽어 결제창 확인만으로 31일 켬(${s.note})`);
    return { ok: true, until: 늦은쪽 };
  }
  if (!s.ok) return { ok: false, reason: s.reason, note: s.note };
  if (!s.until) return { ok: false, reason: "아직", note: "결제는 됐는데 구독이 아직 active 가 아니다" };
  return { ok: true, until: s.until };
}

/**
 * Polar 에서 이 사람의 살아 있는 구독을 읽어 **끝나는 때**를 적는다. 기간마다 `dot_purchases` 한 줄(번호표 `sub:<id>:<기간 시작>`)
 * — 결제 세기(promo_ledger·promo_outcome)가 source `polar` 줄을 센다. 한 번 적은 기간은 다시 안 적는다.
 */
export async function syncUnlimited(db: SupabaseClient, userId: string):
  Promise<{ ok: true; until: string | null } | { ok: false; reason: "못물어봄" | "못줌"; note?: string }> {
  const q = new URLSearchParams({ external_customer_id: userId, status: "active", limit: "10" });
  const r = await polar(`/subscriptions/?${q}`);
  if (!r.ok) return { ok: false, reason: "못물어봄", note: `${r.status} ${JSON.stringify(r.body.detail ?? "").slice(0, 120)}` };
  type Sub = { id: string; status: string; current_period_start?: string; current_period_end?: string; product_id?: string; customer?: { external_id?: string | null } };
  const subs = ((r.body.items ?? []) as Sub[]).filter((s) => s.status === "active" && s.customer?.external_id === userId && s.current_period_end);
  if (!subs.length) return { ok: true, until: null };
  const 우리상품 = new Set([상품표()[UNLIMITED_PLANS.sale.key], 상품표()[UNLIMITED_PLANS.full.key]].filter(Boolean));
  const mine = subs.filter((s) => !s.product_id || 우리상품.has(s.product_id));
  if (!mine.length) return { ok: true, until: null };
  const until = mine.map((s) => s.current_period_end!).sort().at(-1)!;
  const { error } = await db.from("dot_entitlements").upsert({ user_id: userId, menhera_until: until, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  if (error) return { ok: false, reason: "못줌", note: error.message };
  for (const s of mine) {
    const ref = `sub:${s.id}:${s.current_period_start ?? s.current_period_end}`;
    const { data: 있던 } = await db.from("dot_purchases").select("id").eq("ref", ref).eq("source", "polar").maybeSingle();
    if (!있던) await db.from("dot_purchases").insert({ user_id: userId, sku: "unlimited", credits: 0, menhera_days: 0, source: "polar", ref });
  }
  return { ok: true, until };
}

/** 구독 관리(해지·카드 바꾸기) 화면 주소 — Polar 고객 화면. */
export async function unlimitedPortalUrl(userId: string, returnUrl: string): Promise<string | null> {
  const r = await polar("/customer-sessions/", { method: "POST", body: JSON.stringify({ external_customer_id: userId, return_url: returnUrl }) });
  return r.ok && typeof r.body.customer_portal_url === "string" ? r.body.customer_portal_url : null;
}

/** 무제한 끝나는 때(없으면 null). */
export async function readUnlimitedUntil(db: SupabaseClient, userId: string): Promise<string | null> {
  const { data } = await db.from("dot_entitlements").select("menhera_until").eq("user_id", userId).maybeSingle();
  return (data?.menhera_until as string | null | undefined) ?? null;
}
