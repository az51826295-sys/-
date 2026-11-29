/**
 * 두근도트 — 실제로 말을 건 사람들의 대화를 한 파일로 뽑는다 (11-29 사장님 "대화 내용 뽑아줘 분석할거야 나도 볼꺼야").
 * 읽기만 한다. 이메일은 파일에 안 적는다 — 사람마다 "손님 01" 같은 번호만.
 * 본인·시험 계정(사장님 메일, peek-, selftest 꼬리표, 시험용 이름)은 빼고, 몇 개 뺐는지만 적는다.
 *
 *   npx tsx engine/work/promo/dot_chat_export.mts
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, writeFileSync } from "node:fs";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

type U = { id: string; email?: string; created_at: string; user_metadata?: Record<string, unknown>; app_metadata?: Record<string, unknown> };
const users: U[] = [];
for (let page = 1; ; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  users.push(...(data.users as U[]));
  if (data.users.length < 1000) break;
}
const byId = new Map(users.map((u) => [u.id, u]));
const isMine = (u?: U) => {
  const e = String(u?.email ?? "").toLowerCase(), tag = String(u?.user_metadata?.came_from ?? "");
  return e.includes("az5182") || e.startsWith("peek-") || /selftest/.test(tag) || /(^|[._-])(test|dev|rookery|billing)/.test(e.split("@")[0]);
};

// 말을 건(role=user) 사람 모으기
const talkers = new Set<string>();
for (let from = 0; ; from += 1000) {
  const { data, error } = await db.from("dot_messages").select("user_id").eq("role", "user").range(from, from + 999);
  if (error) throw error;
  for (const r of data as { user_id: string }[]) talkers.add(r.user_id);
  if (data.length < 1000) break;
}
const real = [...talkers].filter((id) => !isMine(byId.get(id)));
const skipped = talkers.size - real.length;

// 캐릭터 이름(있으면)
const names = new Map<string, string>();
{ const { data } = await db.from("dot_characters").select("id, name"); for (const c of (data ?? []) as { id: string; name: string }[]) names.set(c.id, c.name); }

type M = { user_id: string; character_id: string; role: string; content: string; created_at: string };
const rows: M[] = [];
for (let i = 0; i < real.length; i += 50) {
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from("dot_messages").select("user_id, character_id, role, content, created_at").in("user_id", real.slice(i, i + 50)).order("created_at").range(from, from + 999);
    if (error) throw error;
    rows.push(...(data as M[]));
    if (data.length < 1000) break;
  }
}
const { data: buys } = await db.from("dot_purchases").select("user_id, credits, created_at");
const realBuys = ((buys ?? []) as { user_id: string; credits: number; created_at: string }[]).filter((b) => !isMine(byId.get(b.user_id)));

const kst = (t: string) => new Date(Date.parse(t) + 9 * 3600_000).toISOString().slice(0, 16).replace("T", " ");
// 처음 온 순서로 번호
const firstAt = new Map<string, string>();
for (const r of rows) if (!firstAt.has(r.user_id)) firstAt.set(r.user_id, r.created_at);
const order = [...firstAt.keys()].sort((a, b) => firstAt.get(a)!.localeCompare(firstAt.get(b)!));

const out: string[] = [];
out.push(`# 두근도트 대화 기록 (뽑은 때 ${kst(new Date().toISOString())} KST)`, "");
out.push(`- 말을 건 사람 **${order.length}명** (본인·시험 계정 ${skipped}개는 뺐다)`);
out.push(`- 메시지 ${rows.length}줄 · 그중 사람이 쓴 것 ${rows.filter((r) => r.role === "user").length}줄`);
out.push(`- 결제(dot_purchases) ${realBuys.length}건`, "");
out.push("| 번호 | 처음 온 때 | 들어온 길 | 사람 말 | 캐릭터 | 마지막 |", "|---|---|---|---|---|---|");
order.forEach((id, i) => {
  const mine = rows.filter((r) => r.user_id === id), u = byId.get(id);
  const chars = [...new Set(mine.map((r) => names.get(r.character_id) ?? r.character_id))].join(", ");
  out.push(`| 손님 ${String(i + 1).padStart(2, "0")} | ${kst(u?.created_at ?? firstAt.get(id)!)} | ${String(u?.user_metadata?.came_from ?? (u?.email ? "가입" : "손님"))} | ${mine.filter((r) => r.role === "user").length} | ${chars} | ${kst(mine[mine.length - 1].created_at)} |`);
});
order.forEach((id, i) => {
  out.push("", `## 손님 ${String(i + 1).padStart(2, "0")}`);
  let cur = "";
  for (const r of rows.filter((x) => x.user_id === id)) {
    const ch = names.get(r.character_id) ?? r.character_id;
    if (ch !== cur) { out.push("", `### ${ch}`); cur = ch; }
    const who = r.role === "user" ? "**손님**" : ch;
    out.push(`- \`${kst(r.created_at).slice(5)}\` ${who}: ${String(r.content).replace(/\s*\n\s*/g, " / ")}`);
  }
});
const file = `engine/work/promo/dot-chats-${kst(new Date().toISOString()).slice(0, 10)}.md`;
writeFileSync(file, out.join("\n") + "\n", "utf8");
console.log(`${file} — ${order.length}명 · ${rows.length}줄 · 뺀 계정 ${skipped} · 결제 ${realBuys.length}`);
