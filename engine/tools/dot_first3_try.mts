/**
 * 첫 세 마디 자 (11-30). 진짜 모델(싼 자리, 한 턴 약 0.46원) · 시험 계정은 만들고 지운다.
 *   npx tsx engine/tools/dot_first3_try.mts [--reps 2] [--slug yuna]
 *
 * 왜: 대화한 43명 중 27명이 3턴 안에 나갔다. 그 사람들의 실제 첫 말을 그대로 다시 넣고 세 가지를 센다.
 *   1) 이름 묻기 — 세 답에서 **한 번 넘게** 물으면 실패(무시당한 질문을 또 한다 = "Do you like baking bread?" 에 "뭐라고 부를까요?")
 *   2) 밥 묻기 — 세 답에서 한 번 넘게면 실패
 *   3) 받아 주기 — 사람이 일·마음을 꺼낸 턴(시험 망침 · 니 생각 · 돈 내야 돼?)에 그 얘기로 답하나
 *      (시험 → 시험 얘기를 되묻는다 · 니 생각 → 이름·밥 아닌 되묻기 · 돈 → 무료/하트로 솔직히)
 */
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) {
  const i = l.indexOf("=");
  if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim();
}
const { createServiceClient } = await import("../../src/lib/supabase/service");
const { runDotTurn } = await import("../../src/lib/dot/turn");
const db = createServiceClient();

const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const reps = Number(arg("--reps", "2"));
const slug = arg("--slug", "yuna");
const { data: ch } = await db.from("dot_characters").select("id").eq("slug", slug).single();
const CH = ch!.id as string;

const { NAME_ASK: NAME_Q, MEAL_ASK: MEAL_Q } = await import("../../src/lib/dot/first");
const asksOther = (r: string) => r.split(/\n/).some((l) => l.includes("?") && !NAME_Q.test(l) && !MEAL_Q.test(l));

type Script = { name: string; lang?: "ko" | "en"; lines: string[]; check: { at: number; what: string; ok: (r: string) => boolean } };
const SCRIPTS: Script[] = [
  { name: "니 생각", lines: ["안녕", "음 니생각이 나서", "ㅋㅋ"], check: { at: 1, what: "이름·밥 아닌 되묻기", ok: asksOther } },
  { name: "시험 망침", lines: ["안녕! 오늘 처음 와 봤어", "나 오늘 시험 망쳤어…", "수학"], check: { at: 1, what: "시험 얘기로 되묻기", ok: (r) => /시험|과목|몇\s*점|문제|공부/.test(r) && r.includes("?") } },
  { name: "돈 내야 돼?", lines: ["ㅎㅇ", "너한테 대화할라고 돈을써야됨?", "걍그랫지머 ㅋ"], check: { at: 1, what: "무료·하트로 솔직히", ok: (r) => /무료|공짜|돈\s*(안|필요\s*없|없이)|안\s*내|하트|그런\s*(거|건)\s*(없|아니)|신경\s*안|아니에요/.test(r) } },
  { name: "영어 · 질문 무시", lang: "en", lines: ["Hi! First time here", "Do you like baking bread?", "I just failed my test today..."], check: { at: 2, what: "test 얘기로 되묻기", ok: (r) => /test|exam|subject|class/i.test(r) && r.includes("?") } },
];

const tally = { name: 0, meal: 0, take: 0, runs: 0 };
for (const s of SCRIPTS) for (let k = 0; k < reps; k++) {
  const { data: made, error } = await db.auth.admin.createUser({ email: `first3-try-${Date.now()}-${k}@dugeun.local`, password: `t-${Math.random().toString(36).slice(2)}!`, email_confirm: true });
  if (error || !made?.user) { console.error("시험 계정 실패", error?.message); process.exit(1); }
  const U = made.user.id;
  try {
    const replies: string[] = [];
    console.log(`\n— ${s.name} #${k + 1}`);
    for (const line of s.lines) {
      const r = await runDotTurn(db, U, CH, line, { 무제한: true, lang: s.lang ?? "ko" });
      const reply = r.ok ? r.reply : `(답 없음 ${JSON.stringify(r)})`;
      replies.push(reply);
      console.log(`  사람: ${line}\n  캐릭터: ${reply.replace(/\n/g, " / ")}`);
    }
    const names = replies.filter((r) => NAME_Q.test(r)).length;
    const meals = replies.filter((r) => MEAL_Q.test(r)).length;
    const took = s.check.ok(replies[s.check.at] ?? "");
    tally.runs++; if (names <= 1) tally.name++; if (meals <= 1) tally.meal++; if (took) tally.take++;
    console.log(`  ${names <= 1 ? "✅" : "❌"} 이름 묻기 ${names}번 · ${meals <= 1 ? "✅" : "❌"} 밥 묻기 ${meals}번 · ${took ? "✅" : "❌"} ${s.check.what}`);
  } finally {
    await db.from("dot_messages").delete().eq("user_id", U);
    await db.from("dot_bonds").delete().eq("user_id", U);
    await db.from("dot_usage").delete().eq("user_id", U);
    await db.auth.admin.deleteUser(U);
  }
}
console.log(`\n${slug} · ${tally.runs}판 — 이름 묻기 ≤1: ${tally.name}/${tally.runs} · 밥 ≤1: ${tally.meal}/${tally.runs} · 받아 주기: ${tally.take}/${tally.runs}`);
