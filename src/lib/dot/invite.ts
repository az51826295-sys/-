import type { SupabaseClient } from "@supabase/supabase-js";
import { randomBytes } from "node:crypto";
import { todayKST } from "./bond";

/**
 * **친구 초대** (11-30 사장님 "해보자" — 스토어는 사업자등록이 없어 못 가고, 글 속 링크는 아무도 안 눌렀다.
 * 실제로 사람이 온 길은 카톡 공유·프로필 링크였다 → 쓰는 사람이 직접 전하게 한다).
 *
 * - 초대 링크: `/dot/feed?from=inv-<8자>` — FromTag 가 꼬리표를 쿠키에 남기고, 손님 계정이 생길 때 `came_from` 에 적힌다(새 표 없음).
 * - 번호표: `dot_purchases` sku `invite_code` · source `invite_code` · ref = 꼬리표 · user_id = 보낸 사람(DDL 없음).
 * - 보상: 받은 친구가 **그날 3턴째**를 말하면 보낸 사람에게 무제한 +1일(`dot_entitlements.menhera_until`).
 *   한 친구당 한 번(ref `inviteok:<친구 id>`), 보낸 사람당 하루 3명까지 — 자기 링크를 새 창에 열어 날짜만 늘리는 걸 늦춘다.
 *   봇·headless 계정은 안 센다(visitor.ts 의 ua_kind).
 */

export const INVITE_REWARD_DAYS = 1;
export const INVITE_DAILY_CAP = 3;
export const INVITE_TURN = 3;

/** 이 사람의 초대 꼬리표(없으면 만든다). */
export async function inviteCodeFor(db: SupabaseClient, userId: string): Promise<string> {
  const { data } = await db.from("dot_purchases").select("ref").eq("user_id", userId).eq("source", "invite_code").limit(1).maybeSingle();
  if (data?.ref) return data.ref as string;
  const code = `inv-${randomBytes(6).toString("base64url").toLowerCase().replace(/[^a-z0-9]/g, "").slice(0, 8)}`;
  await db.from("dot_purchases").insert({ user_id: userId, sku: "invite_code", credits: 0, menhera_days: 0, source: "invite_code", ref: code });
  return code;
}

/**
 * 받은 친구가 3턴째를 말했을 때 부른다. 조건이 맞으면 보낸 사람에게 +1일. 몇 번 불려도 한 번만 준다.
 * 돌려주는 값은 기록용(무엇을 했나).
 */
export async function grantInviteReward(db: SupabaseClient, friendId: string): Promise<string> {
  const { data: u } = await db.auth.admin.getUserById(friendId);
  const meta = (u?.user?.user_metadata ?? {}) as Record<string, unknown>;
  const code = String(meta.came_from ?? "");
  if (!code.startsWith("inv-")) return "초대 아님";
  if (meta.ua_kind === "bot" || meta.ua_kind === "headless") return "봇";
  const ref = `inviteok:${friendId}`;
  const { data: 이미 } = await db.from("dot_purchases").select("id").eq("ref", ref).eq("source", "invite").maybeSingle();
  if (이미) return "이미 줌";
  const { data: 주인 } = await db.from("dot_purchases").select("user_id").eq("ref", code).eq("source", "invite_code").maybeSingle();
  const inviter = 주인?.user_id as string | undefined;
  if (!inviter || inviter === friendId) return "보낸 사람 없음";
  const 오늘0 = new Date(`${todayKST()}T00:00:00+09:00`);   // 한국 자정
  const { count } = await db.from("dot_purchases").select("id", { count: "exact", head: true })
    .eq("user_id", inviter).eq("source", "invite").gte("created_at", 오늘0.toISOString());
  if ((count ?? 0) >= INVITE_DAILY_CAP) return "오늘 상한";
  const { data: ent } = await db.from("dot_entitlements").select("menhera_until").eq("user_id", inviter).maybeSingle();
  const 지금끝 = ent?.menhera_until ? Date.parse(ent.menhera_until as string) : 0;
  const until = new Date(Math.max(Date.now(), 지금끝) + INVITE_REWARD_DAYS * 86_400_000).toISOString();
  const { error: e1 } = await db.from("dot_purchases").insert({ user_id: inviter, sku: "invite_reward", credits: 0, menhera_days: INVITE_REWARD_DAYS, source: "invite", ref });
  if (e1) return `못 적음 ${e1.message}`;   // 같은 친구로 동시에 두 번 오면 여기서 하나가 진다(23505)
  await db.from("dot_entitlements").upsert({ user_id: inviter, menhera_until: until, updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  return `줌 → ${until}`;
}
