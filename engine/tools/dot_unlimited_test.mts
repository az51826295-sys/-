/**
 * 무제한 구독 시험 (11-30). 값·날짜는 돈 0, 실제 대화 1턴(약 0.46원) · 시험 계정은 만들고 지운다.
 *   npx tsx engine/tools/dot_unlimited_test.mts
 * 보는 것: 12-31 까지 4,900 · 그 뒤 10,000(거짓 할인이 안 되게 날짜가 바꾼다) · 구독 중이면 출석 안 해도 대화된다 ·
 * 구독 없으면 막힌다 · 하트 표시가 하루 300 기준 · 끝난 구독은 안 통한다.
 */
import { readFileSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, ""); }
const { unlimitedOffer, unlimitedActive, unlimitedJustLapsed, UNLIMITED_DAILY_CAP } = await import("../../src/lib/dot/unlimited");
let ok = 0, bad = 0;
const t = (n: string, c: boolean) => { c ? ok++ : bad++; console.log(`${c ? "✅" : "❌"} ${n}`); };

t("12-31 23:59 KST 는 4,900", unlimitedOffer(Date.parse("2026-12-31T23:59:00+09:00")).plan.won === 4900);
t("1-1 00:00 KST 는 10,000 · 세일 아님", (() => { const o = unlimitedOffer(Date.parse("2027-01-01T00:00:00+09:00")); return o.plan.won === 10000 && !o.onSale; })());
t("정가 표시는 10,000원", unlimitedOffer(Date.parse("2026-12-01T00:00:00+09:00")).listPrice === "10,000원");
t("내일까지면 살아 있음", unlimitedActive(new Date(Date.now() + 86400e3).toISOString()));
t("어제 끝났으면 아님", !unlimitedActive(new Date(Date.now() - 86400e3).toISOString()));
t("어제 끝났으면 다시 물어볼 때", unlimitedJustLapsed(new Date(Date.now() - 86400e3).toISOString()));
t("열흘 전 끝났으면 안 물음", !unlimitedJustLapsed(new Date(Date.now() - 10 * 86400e3).toISOString()));

const { createServiceClient } = await import("../../src/lib/supabase/service");
const { runDotTurn } = await import("../../src/lib/dot/turn");
const { balanceFor } = await import("../../src/lib/dot/money");
const { todayKST } = await import("../../src/lib/dot/bond");
const db = createServiceClient();
const { data: ch } = await db.from("dot_characters").select("id").eq("slug", "yuna").single();
const mk = async () => (await db.auth.admin.createUser({ email: `unl-try-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@dugeun.local`, password: `t-${Math.random().toString(36).slice(2)}!`, email_confirm: true })).data!.user!.id;
const 지움 = async (u: string) => { for (const tb of ["dot_messages", "dot_bonds", "dot_usage", "dot_entitlements", "dot_purchases"]) await db.from(tb).delete().eq("user_id", u); await db.auth.admin.deleteUser(u); };

const A = await mk(), B = await mk(), C = await mk();
try {
  await db.from("dot_entitlements").upsert({ user_id: A, menhera_until: new Date(Date.now() + 20 * 86400e3).toISOString(), updated_at: new Date().toISOString() });
  await db.from("dot_entitlements").upsert({ user_id: C, menhera_until: new Date(Date.now() - 20 * 86400e3).toISOString(), updated_at: new Date().toISOString() });
  const ba = await balanceFor(db, A, todayKST());
  t(`구독자 하트 표시 = ${UNLIMITED_DAILY_CAP}(출석 없이) · 구독까지 있음`, ba.remaining === UNLIMITED_DAILY_CAP && !!ba.구독까지);
  const ra = await runDotTurn(db, A, ch!.id, "안녕", {});
  t("구독자는 출석 안 해도 대화된다", ra.ok === true);
  const bb = await balanceFor(db, B, todayKST());
  t("구독 없으면 하트 0 · 구독까지 없음", bb.remaining === 0 && !bb.구독까지);
  const rb = await runDotTurn(db, B, ch!.id, "안녕", {});
  t("구독 없고 출석 안 했으면 막힌다", rb.ok === false && (rb as { reason?: string }).reason === "limit");
  const rc = await runDotTurn(db, C, ch!.id, "안녕", {});
  t("20일 전에 끝난 구독은 막힌다", rc.ok === false);
  const { data: ua } = await db.from("dot_usage").select("turns").eq("user_id", A).eq("day", todayKST()).maybeSingle();
  t("구독자 턴도 센다(상한을 지키려고)", Number(ua?.turns ?? 0) === 1);
} finally { await 지움(A); await 지움(B); await 지움(C); }
console.log(`\n${ok}/${ok + bad} 통과`); process.exit(bad ? 1 : 0);
