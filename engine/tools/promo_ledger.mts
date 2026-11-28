/**
 * 로키 홍보 장부(11-28, 돈 0) — 스레드 글 숫자 + 실제로 온 사람·쓴 사람·결제를 한 표로.
 *
 *   npx tsx engine/tools/promo_ledger.mts            가장 최근 스냅숏
 *   npx tsx engine/tools/promo_ledger.mts --snap 2026-11-28
 *
 * 재료:
 *   engine/work/promo/threads-posts.json      글 목록(모양·제품·꼬리표)
 *   engine/work/promo/snapshots/<날짜>.json   그날 걷은 숫자(engine/work/promo/threads_read.js 를 글·인사이트 페이지에서 돌린 것)
 *   DB: auth.users.user_metadata.came_from(꼬리표별 온 사람) · dot_messages(대화까지 간 사람) · dot_purchases(결제)
 *
 * 정직하게: 꼬리표가 글마다 다르지 않으면 "온 사람"을 글 하나에 못 붙인다 → 꼬리표 묶음으로만 보이고, 글 칸엔 "못 붙임".
 * 결제는 source 가 polar·play 인 줄만 진짜로 센다(manual·ad·pixel_free·pixel_use 는 결제가 아니다).
 */
import { createClient } from "@supabase/supabase-js";
import { readFileSync, readdirSync } from "node:fs";

const P = "engine/work/promo";
const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });

type Post = { id: string; date: string; shape: string; product: string | null; tag: string | null; head: string };
type M = { id: string; likes: number; replies: number; reposts: number; views: number | null; viewers: number | null; profile: number | null; follows: number | null };
const posts: Post[] = JSON.parse(readFileSync(`${P}/threads-posts.json`, "utf8")).posts;
const si = process.argv.indexOf("--snap");
const snapName = si > 0 ? `${process.argv[si + 1]}.json` : readdirSync(`${P}/snapshots`).filter((f) => f.endsWith(".json")).sort().at(-1)!;
const snap = JSON.parse(readFileSync(`${P}/snapshots/${snapName}`, "utf8")) as { at: string; profile: { followers: number }; posts: M[] };
const byId = new Map(snap.posts.map((m) => [m.id, m]));

// ── DB: 꼬리표별 온 사람 · 대화까지 간 사람 · 결제한 사람
const users: { id: string; user_metadata?: Record<string, unknown> }[] = [];
for (let page = 1; ; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  users.push(...data.users);
  if (data.users.length < 1000) break;
}
const tagOf = (u: (typeof users)[number]) => String(u.user_metadata?.came_from ?? "(없음)");
const ids = users.map((u) => u.id), talked = new Set<string>();
for (let i = 0; i < ids.length; i += 200) {
  const { data, error } = await db.from("dot_messages").select("user_id").eq("role", "user").in("user_id", ids.slice(i, i + 200));
  if (error) throw error;
  for (const r of data ?? []) talked.add(r.user_id);
}
const { data: buys, error: be } = await db.from("dot_purchases").select("user_id, source, sku");
if (be) throw be;
const paid = new Set((buys ?? []).filter((b) => b.source === "polar" || b.source === "play").map((b) => b.user_id));
const tagRow = new Map<string, { came: number; talked: number; paid: number }>();
for (const u of users) {
  const t = tagOf(u); if (t.includes("selftest")) continue;
  const r = tagRow.get(t) ?? { came: 0, talked: 0, paid: 0 };
  r.came++; if (talked.has(u.id)) r.talked++; if (paid.has(u.id)) r.paid++;
  tagRow.set(t, r);
}
const tagUse = new Map<string, number>(); for (const p of posts) if (p.tag && p.tag !== "?") tagUse.set(p.tag, (tagUse.get(p.tag) ?? 0) + 1);

// ── 표: 글별
const pad = (s: string | number, n: number) => String(s).padStart(n);
console.log(`스냅숏 ${snapName} (${snap.at}) · 팔로워 ${snap.profile.followers}`);
console.log(`글${" ".repeat(26)}조회  좋아요 답글 리포  프로필 팔로우 | 온 사람·대화·결제`);
const rows = posts.map((p) => ({ p, m: byId.get(p.id) })).sort((a, b) => (b.m?.views ?? -1) - (a.m?.views ?? -1));
for (const { p, m } of rows) {
  const t = p.tag && p.tag !== "?" ? tagRow.get(p.tag) : undefined;
  const fun = !p.tag ? "링크 없음" : p.tag === "?" ? "꼬리표 모름" : (tagUse.get(p.tag) ?? 0) > 1 ? `못 붙임(꼬리표 ${p.tag} 를 글 ${tagUse.get(p.tag)}개가 같이 씀)` : `${t?.came ?? 0}·${t?.talked ?? 0}·${t?.paid ?? 0}`;
  console.log(`${p.head.slice(0, 16).padEnd(17)}${p.shape.slice(0, 8).padEnd(9)}${pad(m?.views ?? "못봄", 5)} ${pad(m?.likes ?? "-", 5)} ${pad(m?.replies ?? "-", 4)} ${pad(m?.reposts ?? "-", 4)} ${pad(m?.profile ?? "-", 6)} ${pad(m?.follows ?? "-", 5)} | ${fun}`);
}
// ── 표: 모양별 평균(글이 하나뿐인 모양은 평균이 아니라 한 판이다)
console.log(`\n모양별(글 수 · 평균 조회 · 평균 좋아요 · 평균 답글 · 팔로우 합)`);
const sh = new Map<string, M[]>(); for (const { p, m } of rows) if (m) sh.set(p.shape, [...(sh.get(p.shape) ?? []), m]);
const avg = (a: number[]) => a.reduce((x, y) => x + y, 0) / (a.length || 1);
[...sh.entries()].sort((a, b) => avg(b[1].map((m) => m.views ?? 0)) - avg(a[1].map((m) => m.views ?? 0))).forEach(([s, ms]) =>
  console.log(`  ${s.padEnd(12)} ${ms.length}개 · ${avg(ms.map((m) => m.views ?? 0)).toFixed(0).padStart(5)} · ${avg(ms.map((m) => m.likes)).toFixed(1).padStart(4)} · ${avg(ms.map((m) => m.replies)).toFixed(1).padStart(4)} · ${ms.reduce((x, m) => x + (m.follows ?? 0), 0)}${ms.length === 1 ? "  (한 판)" : ""}`));
// ── 표: 꼬리표 묶음(사이트까지 온 길)
console.log(`\n꼬리표별 전체(온 사람 · 대화 · 결제) — selftest 뺌`);
[...tagRow.entries()].sort((a, b) => b[1].came - a[1].came).forEach(([t, r]) => console.log(`  ${t.padEnd(12)} ${r.came} · ${r.talked} · ${r.paid}`));
console.log(`진짜 결제(polar·play) 한 사람 ${paid.size}명`);
