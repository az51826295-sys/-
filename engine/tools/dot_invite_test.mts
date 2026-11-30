/**
 * 친구 초대 시험 (11-30) — 모델 0 · 실제 DB(시험 계정 만들고 지움).
 *   npx tsx engine/tools/dot_invite_test.mts
 * 보는 것: 꼬리표가 한 번 만들어지면 같은 값 · 초대받은 친구 → 보낸 사람 +1일 · 같은 친구 두 번은 한 번만 ·
 * 하루 3명 상한 · 자기 자신·초대 아님·봇은 안 줌 · 결제 세기(source polar·play)에 안 섞임.
 */
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, ""); }
const { createServiceClient } = await import("../../src/lib/supabase/service");
const { inviteCodeFor, grantInviteReward } = await import("../../src/lib/dot/invite");
const db = createServiceClient();
let ok = 0, bad = 0;
const t = (n: string, c: boolean, x = "") => { c ? ok++ : bad++; console.log(`${c ? "✅" : "❌"} ${n}${x ? "  ← " + x : ""}`); };
const made: string[] = [];
const mk = async (meta: Record<string, string> = {}) => { const u = (await db.auth.admin.createUser({ email: `inv-try-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@dugeun.local`, password: `t-${Math.random().toString(36).slice(2)}!`, email_confirm: true, user_metadata: meta })).data!.user!.id; made.push(u); return u; };
const until = async (u: string) => (await db.from("dot_entitlements").select("menhera_until").eq("user_id", u).maybeSingle()).data?.menhera_until as string | undefined;
try {
  const A = await mk();
  const code = await inviteCodeFor(db, A);
  t("꼬리표 모양 inv-xxxxxxxx", /^inv-[a-z0-9]{6,8}$/.test(code), code);
  t("다시 불러도 같은 꼬리표", (await inviteCodeFor(db, A)) === code);
  const F1 = await mk({ came_from: code, ua_kind: "mobile" });
  const r1 = await grantInviteReward(db, F1);
  const u1 = await until(A);
  t("친구 3턴 → 보낸 사람 무제한 +1일", r1.startsWith("줌") && !!u1 && Date.parse(u1) > Date.now() + 23 * 3600e3, r1);
  t("같은 친구 두 번은 한 번만", (await grantInviteReward(db, F1)) === "이미 줌" && (await until(A)) === u1);
  const F2 = await mk({ came_from: code }), F3 = await mk({ came_from: code }), F4 = await mk({ came_from: code });
  const r2 = await grantInviteReward(db, F2), r3 = await grantInviteReward(db, F3), r4 = await grantInviteReward(db, F4);
  t("하루 3명까지(넷째는 상한)", r2.startsWith("줌") && r3.startsWith("줌") && r4 === "오늘 상한", `${r2.slice(0, 3)} ${r3.slice(0, 3)} ${r4}`);
  const B = await mk({ came_from: "th-goblin" });
  t("초대 아님은 안 줌", (await grantInviteReward(db, B)) === "초대 아님");
  const Bot = await mk({ came_from: code, ua_kind: "headless" });
  t("headless 는 안 셈", (await grantInviteReward(db, Bot)) === "봇");
  const C = await mk(); const cc = await inviteCodeFor(db, C);
  await db.auth.admin.updateUserById(C, { user_metadata: { came_from: cc } });
  t("자기 링크로는 안 줌", (await grantInviteReward(db, C)) === "보낸 사람 없음");
  const { count } = await db.from("dot_purchases").select("id", { count: "exact", head: true }).in("user_id", made).in("source", ["polar", "play"]);
  t("결제 세기에 안 섞임", (count ?? 0) === 0);
} finally {
  for (const u of made) { for (const tb of ["dot_entitlements", "dot_purchases"]) await db.from(tb).delete().eq("user_id", u); await db.auth.admin.deleteUser(u); }
}
console.log(`\n${ok}/${ok + bad} 통과`); process.exit(bad ? 1 : 0);
