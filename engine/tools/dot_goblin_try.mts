/**
 * 고블린 이야기 실제로 돌려 보기 (11-29). 진짜 모델(싼 자리, 한 턴 약 0.46원) · 시험 계정은 만들고 지운다.
 *   npx tsx engine/tools/dot_goblin_try.mts
 *
 * 보는 것: 1장이 첫 마디에 나오나 · 20점에 2장 · 60점에 3장(이름 부탁) · 이름을 주면 §호칭 으로 남나 · 알림 줄에 "이야기 N장".
 * 점수는 DB 에서 직접 올려 문턱 바로 앞에 세운다(며칠 치 대화를 기다릴 수 없으니).
 */
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) {
  const i = l.indexOf("=");
  if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim();
}
const { createServiceClient } = await import("../../src/lib/supabase/service");
const { runDotTurn } = await import("../../src/lib/dot/turn");
const { todayKST } = await import("../../src/lib/dot/bond");
const db = createServiceClient();

const { data: ch } = await db.from("dot_characters").select("id").eq("slug", "goblin").single();
const CH = ch!.id as string;
const { data: made, error } = await db.auth.admin.createUser({ email: `goblin-try-${Date.now()}@dugeun.local`, password: `t-${Math.random().toString(36).slice(2)}!`, email_confirm: true });
if (error || !made?.user) { console.error("시험 계정 실패", error?.message); process.exit(1); }
const U = made.user.id;

let ok = 0, bad = 0;
const t = (name: string, cond: boolean) => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}`); };
const say = async (text: string) => {
  const r = await runDotTurn(db, U, CH, text, { 무제한: true });
  if (!r.ok) { console.log("  ✖ 답 없음:", JSON.stringify(r)); return null; }
  console.log(`  사람: ${text}\n  고블린(${r.emotion}): ${r.reply.replace(/\n/g, " / ")}\n  알림: ${r.bond.reasons.join(" · ")}`);
  return r;
};
const bond = async () => (await db.from("dot_bonds").select("points, memo").eq("user_id", U).eq("character_id", CH).single()).data as { points: number; memo: string[] };
const setPoints = async (points: number) => { await db.from("dot_bonds").update({ points, last_talked_on: todayKST() }).eq("user_id", U).eq("character_id", CH); };

try {
  console.log("\n— 1장(첫 마디)");
  const r1 = await say("안녕?");
  t("1장 알림", !!r1?.bond.reasons.some((x) => x.includes("이야기 1장")));
  t("1장 내용(소환·상태창·문양 중 하나)", !!r1 && /소환|상태창|문양|어디/.test(r1.reply));
  t("표식 §이야기 1", (await bond()).memo.includes("§이야기 1"));

  console.log("\n— 같은 날 한 마디 더(장 안 열림)");
  const r1b = await say("여기 한국이야");
  t("장 알림 없음", !!r1b && !r1b.bond.reasons.some((x) => x.includes("이야기")));

  console.log("\n— 2장(19점에서 한 마디 → 20점)");
  await setPoints(19);
  const r2 = await say("컵라면 먹어 봤어?");
  t("2장 알림", !!r2?.bond.reasons.some((x) => x.includes("이야기 2장")));
  t("2장 내용(문양·빛·소환)", !!r2 && /문양|빛|소환/.test(r2.reply));

  console.log("\n— 3장(59점 → 60점, 이름 부탁)");
  await setPoints(59);
  const r3 = await say("오늘은 뭐 했어?");
  t("3장 알림", !!r3?.bond.reasons.some((x) => x.includes("이야기 3장")));
  t("3장 내용(이름 부탁)", !!r3 && /이름/.test(r3.reply));

  console.log("\n— 이름 지어 주기");
  const r4 = await say("음 그럼 너는 이제 꾸깃이야");
  const m = (await bond()).memo;
  console.log("  기억:", JSON.stringify(m));
  t("§호칭 꾸깃이 로 남음", m.some((x) => x.startsWith("§호칭") && x.includes("꾸깃")));
  t("사실 기억엔 '내 이름' 이 안 섞임", !m.some((x) => !x.startsWith("§") && /내\s*이름/.test(x)));
  t("답에 그 이름", !!r4 && /꾸깃/.test(r4.reply));
} finally {
  await db.from("dot_messages").delete().eq("user_id", U);
  await db.from("dot_bonds").delete().eq("user_id", U);
  await db.from("dot_follows").delete().eq("user_id", U);
  await db.from("dot_turns").delete().eq("user_id", U);
  await db.from("dot_usage").delete().eq("user_id", U);
  const { error: e } = await db.auth.admin.deleteUser(U);
  console.log(e ? `\n시험 계정 못 지움: ${e.message}` : "\n시험 계정 지움");
}
console.log(`${ok}/${ok + bad} 통과`);
