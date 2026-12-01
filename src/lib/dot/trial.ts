import type { SupabaseClient } from "@supabase/supabase-js";
import { UNLIMITED_TRIAL_DAYS } from "./unlimited";

/**
 * **로그인하면 무제한 3일 무료** (12-01 사장님 "아니 로그인 한 사람만" · "3일 무료체험이라고 알려줘야지 처음 온 사람한테").
 *
 * 11-30 에는 손님 계정이 생길 때 바로 줬다 — 이제는 **구글로 로그인(연결)한 순간** 한 번만 준다.
 * 로그인하게 만드는 미끼이자, 브라우저를 지워도 자격이 안 사라지게(계정에 붙음).
 * 한 사람에 한 번: 번호표 `trial:<user id>`(dot_purchases source `trial`) — 11-30 에 손님으로 이미 받은 사람도 다시 안 받는다.
 * 이미 더 긴 무제한(돈 낸 구독)이 있으면 줄이지 않는다.
 */
export async function grantLoginTrial(db: SupabaseClient, userId: string): Promise<"줌" | "이미" | "실패"> {
  const ref = `trial:${userId}`;
  const { data: 있던 } = await db.from("dot_purchases").select("id").eq("ref", ref).eq("source", "trial").maybeSingle();
  if (있던) return "이미";
  const { data: ent } = await db.from("dot_entitlements").select("menhera_until").eq("user_id", userId).maybeSingle();
  const 끝 = Date.now() + UNLIMITED_TRIAL_DAYS * 86_400_000;
  const 지금끝 = ent?.menhera_until ? Date.parse(ent.menhera_until as string) : 0;
  const { error: e1 } = await db.from("dot_purchases").insert({ user_id: userId, sku: "unlimited_trial", credits: 0, menhera_days: UNLIMITED_TRIAL_DAYS, source: "trial", ref });
  if (e1) return "실패";
  if (지금끝 < 끝) await db.from("dot_entitlements").upsert({ user_id: userId, menhera_until: new Date(끝).toISOString(), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  return "줌";
}
