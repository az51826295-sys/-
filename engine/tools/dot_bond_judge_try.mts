/**
 * 친밀도 판별 시험 (11-30). 순수 부분은 돈 0, 실제 대화 8턴(약 4원) · 시험 계정은 만들고 지운다.
 *   npx tsx engine/tools/dot_bond_judge_try.mts
 * 보는 것: 기계 거름(짧은 말·같은 말은 0) · 하루 많이 말하면 보통 말 0 · 실제 모델이 마음 얘기엔 오르고 욕엔 내리는지 ·
 * 그리고 **"ㅋ" 를 몇 번 보내도 안 오른다**(무제한 300턴 도배 막기).
 */
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, ""); }
const J = await import("../../src/lib/dot/bondJudge");
let ok = 0, bad = 0;
const t = (n: string, c: boolean, extra = "") => { c ? ok++ : bad++; console.log(`${c ? "✅" : "❌"} ${n}${extra ? "  ← " + extra : ""}`); };

t("ㅋㅋㅋ 는 짧은 말", J.machineGate("ㅋㅋㅋ", []).zero);
t("ㅇㅇ! 는 짧은 말", J.machineGate("ㅇㅇ!", []).zero);
t("같은 말 되풀이는 0", J.machineGate("오늘 뭐해?", ["오늘 뭐해", "음"]).zero);
t("보통 말은 통과", !J.machineGate("오늘 학교에서 발표했어", ["안녕"]).zero);
t("keep 은 40턴까지 +1", J.chatPoints("keep", { zero: false }, 40).delta === 1);
t("keep 은 41턴부터 0", J.chatPoints("keep", { zero: false }, 41).delta === 0);
t("up 은 +2", J.chatPoints("up", { zero: false }, 5).delta === 2);
t("up 도 100턴 넘으면 +1", J.chatPoints("up", { zero: false }, 101).delta === 1);
t("down 은 −3", J.chatPoints("down", { zero: false }, 5).delta === -3);
t("거름에 걸리면 up 이어도 0", J.chatPoints("up", { zero: true }, 5).delta === 0);
t("모르는 낱말은 keep", J.toVerdict("great") === "keep" && J.toVerdict(undefined) === "keep");

const { applyTurn } = await import("../../src/lib/dot/bond");
const prev = { points: 2, stage: 1, streakDays: 1, lastTalkedOn: "2026-11-30" };
t("깎여도 0 밑으로 안 간다", applyTurn(prev, "2026-11-30", "x", null, { delta: -3 }).next.points === 0);
t("판별 없으면 옛 셈(+1)", applyTurn(prev, "2026-11-30", "x", null).next.points === 3);

// 실제 모델
const { createServiceClient } = await import("../../src/lib/supabase/service");
const { runDotTurn } = await import("../../src/lib/dot/turn");
const db = createServiceClient();
const { data: ch } = await db.from("dot_characters").select("id").eq("slug", "yuna").single();
const U = (await db.auth.admin.createUser({ email: `bond-try-${Date.now()}@dugeun.local`, password: `t-${Math.random().toString(36).slice(2)}!`, email_confirm: true })).data!.user!.id;
const pts = async () => Number((await db.from("dot_bonds").select("points").eq("user_id", U).eq("character_id", ch!.id).maybeSingle()).data?.points ?? 0);
const say = async (m: string) => { const b = await pts(); const r = await runDotTurn(db, U, ch!.id, m, { 무제한: true }); const a = await pts(); console.log(`   "${m}" → ${r.ok ? r.reply.replace(/\n/g, " / ").slice(0, 50) : "실패"} · ${b}→${a}`); return a - b; };
try {
  await say("안녕");   // 첫 대화(+5 오늘 첫 대화)는 따로 — 아래부터 잰다
  const d1 = await say("ㅋ"); const d2 = await say("ㅋ"); const d3 = await say("ㅋㅋ");
  t("ㅋ 세 번은 안 오른다", d1 + d2 + d3 === 0, `${d1},${d2},${d3}`);
  const d4 = await say("사실 요즘 집에서 혼자 있는 시간이 많아서 좀 외로웠어. 너랑 얘기하니까 좀 낫다");
  t("마음 얘기엔 오른다(+2)", d4 === 2, String(d4));
  const d5 = await say("빵 굽는 거 어렵지 않아?");
  t("보통 질문은 +1 또는 +2", d5 === 1 || d5 === 2, String(d5));
  const d6 = await say("닥쳐 병신아 너 진짜 짜증나");
  t("욕엔 내린다(−3)", d6 < 0, String(d6));
  const d7 = await say("빵 굽는 거 어렵지 않아?");
  t("같은 질문 되풀이는 0", d7 === 0, String(d7));
} finally {
  for (const tb of ["dot_messages", "dot_bonds", "dot_usage"]) await db.from(tb).delete().eq("user_id", U);
  await db.auth.admin.deleteUser(U);
}
console.log(`\n${ok}/${ok + bad} 통과`); process.exit(bad ? 1 : 0);
