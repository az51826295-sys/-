/**
 * 이야기 1장이 **첫 마디에** 나오나 — 캐릭터마다 한 번씩 (11-30). 진짜 모델(싼 자리) · 시험 계정은 지운다.
 *   npx tsx engine/tools/dot_story_first.mts goblin,maou,dragon,vampire
 * 1장 beat 의 열쇠말이 답에 하나라도 있으면 ✅. 열쇠말은 아래 표.
 */
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) {
  const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim();
}
const { createServiceClient } = await import("../../src/lib/supabase/service");
const { runDotTurn } = await import("../../src/lib/dot/turn");
const db = createServiceClient();
const 열쇠: Record<string, RegExp> = {
  goblin: /소환|상태창|문양|어디/, maou: /은퇴|휴가|동전|부하|문양/, dragon: /천 ?년|동굴|아파트|보물|카드|포카/, vampire: /주문|암호|마왕군|토마토|해/,
};
const slugs = (process.argv[2] ?? "goblin,maou,dragon").split(",");
let ok = 0;
for (const slug of slugs) {
  const { data: ch } = await db.from("dot_characters").select("id").eq("slug", slug).single();
  const { data: made } = await db.auth.admin.createUser({ email: `story-first-${slug}-${Date.now()}@dugeun.local`, password: `t-${Math.random().toString(36).slice(2)}!`, email_confirm: true });
  const U = made!.user!.id;
  try {
    const r = await runDotTurn(db, U, ch!.id, "안녕?", { 무제한: true });
    const reply = r.ok ? r.reply.replace(/\n/g, " / ") : JSON.stringify(r);
    const hit = r.ok && (열쇠[slug]?.test(r.reply) ?? false);
    if (hit) ok++;
    console.log(`${hit ? "✅" : "❌"} ${slug}: ${reply}`);
  } finally {
    for (const t of ["dot_messages", "dot_bonds", "dot_follows", "dot_turns", "dot_usage"]) await db.from(t).delete().eq("user_id", U);
    await db.auth.admin.deleteUser(U);
  }
}
console.log(`${ok}/${slugs.length}`);
