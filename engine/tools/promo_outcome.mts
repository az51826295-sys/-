/**
 * 홍보 글 → 결과 (11-30 사장님 "해"). 돈 0 · 모델 0.
 *   npx tsx engine/tools/promo_outcome.mts            48시간 지난 글만 적는다
 *   npx tsx engine/tools/promo_outcome.mts --hours 0  지금 바로(시험용, 숫자는 적되 "덜 익음" 표시)
 *
 * 왜: 로키 홍보 판단의 장부엔 "규칙을 지켰나" 만 있었다 — 그 글로 몇 명이 와서 몇 명이 말하고 결제했는지는 없었다.
 * 그래서 로키는 "팔리는 글" 을 배울 수 없었다. 이 도구가 글마다 꼬리표로 세서 두 곳에 붙인다:
 *   1) engine/work/promo/threads-posts.json 의 그 글 `outcome`
 *   2) ~/.rookery/director/ledger.json 의 그 판단 줄 `outcome` (글의 `by` 칸에 적힌 판단 id)
 *
 * 세는 것(사람 수만 — 대화 내용은 안 본다, 사장님 11-30 허락 범위):
 *   온 사람  = came_from 이 그 꼬리표인 손님 계정. ua_kind 가 bot·headless 면 뺀다(11-30 부터 적힘).
 *             ua_kind 가 없는 옛 계정은 "가림 없음" 으로 따로 센다 — 링크 미리보기 봇이 섞였을 수 있다.
 *   말한 사람 = 그중 dot_messages 에 사람 줄이 하나라도 있는 계정
 *   3턴 넘긴 사람 = 사람 줄이 4개 이상
 *   결제한 사람 = dot_purchases source 가 polar·play 인 줄이 있는 계정(pixel·ad·manual 은 돈이 아니다)
 */
import { readFileSync, writeFileSync, existsSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";

const env = Object.fromEntries(readFileSync(".env.local", "utf8").split(/\r?\n/).filter((l) => /^[A-Z_]+=/.test(l)).map((l) => [l.slice(0, l.indexOf("=")), l.slice(l.indexOf("=") + 1).replace(/^"|"$/g, "")]));
const db = createClient(env.NEXT_PUBLIC_SUPABASE_URL, env.SUPABASE_SECRET_KEY, { auth: { persistSession: false } });
const hi = process.argv.indexOf("--hours");
const ripeHours = hi > 0 ? Number(process.argv[hi + 1]) : 48;

const PREVIEW_SEC = 120;
const POSTS = "engine/work/promo/threads-posts.json";
const LEDGER = join(homedir(), ".rookery", "director", "ledger.json");
type Post = { id: string; date: string; tag?: string | null; by?: string; postedAt?: string; outcome?: unknown };
const doc = JSON.parse(readFileSync(POSTS, "utf8")) as { posts: Post[] };

const users: { id: string; created_at: string; user_metadata?: Record<string, unknown> }[] = [];
for (let page = 1; ; page++) {
  const { data, error } = await db.auth.admin.listUsers({ page, perPage: 1000 });
  if (error) throw error;
  users.push(...data.users);
  if (data.users.length < 1000) break;
}

const decisionId = (by?: string) => by?.match(/\b([0-9a-f]{8})\b/)?.[1] ?? null;
const ledger = existsSync(LEDGER) ? (JSON.parse(readFileSync(LEDGER, "utf8")) as { id: string; outcome?: unknown }[]) : [];
let wrote = 0;

for (const post of doc.posts) {
  if (!post.tag || !post.tag.startsWith("th-")) continue;
  const posted = Date.parse(post.postedAt ?? `${post.date}T00:00:00+09:00`);
  const ageH = (Date.now() - posted) / 3_600_000;
  const ripe = ageH >= ripeHours;
  if (!ripe && hi < 0) continue;

  // 글 하나에 꼬리표가 여럿일 수 있다(셋 묶음 글: "th-maou,th-dragon,th-vampire").
  const tags = post.tag.split(",").map((t) => t.trim()).filter(Boolean);
  const mine = users.filter((u) => tags.includes(String(u.user_metadata?.came_from ?? "")));
  const kind = (u: (typeof users)[number]) => u.user_metadata?.ua_kind as string | undefined;
  /* 11-30 실측: 글을 올리고 1분 안에 생긴 계정은 사람이 아니라 스레드가 링크 미리보기를 만들러 온 것이다
     (09:08 게시 → 09:08:53 desktop 1명, 어제 글들도 몇 초 안에 몰렸다). UA 로는 못 가른다 — 보통 브라우저 UA 다.
     그래서 postedAt 이 적힌 글은 게시 뒤 ${PREVIEW_SEC}초 안의 계정을 미리보기로 뺀다. */
  const isPreview = (u: (typeof users)[number]) => !!post.postedAt && Date.parse(u.created_at) - posted >= 0 && Date.parse(u.created_at) - posted < PREVIEW_SEC * 1000;
  const previews = mine.filter(isPreview);
  const people = mine.filter((u) => !isPreview(u) && kind(u) && kind(u) !== "bot" && kind(u) !== "headless");
  const unlabeled = mine.filter((u) => !isPreview(u) && !kind(u));
  const ids = [...people, ...unlabeled].map((u) => u.id);

  const turns = new Map<string, number>();
  const paid = new Set<string>();
  for (let i = 0; i < ids.length; i += 200) {
    const part = ids.slice(i, i + 200);
    const { data: m, error: e1 } = await db.from("dot_messages").select("user_id").eq("role", "user").in("user_id", part);
    if (e1) throw e1;
    for (const r of (m ?? []) as { user_id: string }[]) turns.set(r.user_id, (turns.get(r.user_id) ?? 0) + 1);
    const { data: p, error: e2 } = await db.from("dot_purchases").select("user_id, source").in("user_id", part).in("source", ["polar", "play"]);
    if (e2) throw e2;
    for (const r of (p ?? []) as { user_id: string }[]) paid.add(r.user_id);
  }
  const count = (list: typeof users) => ({
    came: list.length,
    talked: list.filter((u) => (turns.get(u.id) ?? 0) > 0).length,
    past3: list.filter((u) => (turns.get(u.id) ?? 0) >= 4).length,
    paid: list.filter((u) => paid.has(u.id)).length,
  });
  const outcome = { at: new Date().toISOString(), ageHours: Math.round(ageH), ripe, labeled: count(people), unlabeled: count(unlabeled), botsSkipped: mine.length - people.length - unlabeled.length, previews: previews.length, kinds: Object.fromEntries([...new Set(people.map((u) => kind(u)!))].map((k) => [k, people.filter((u) => kind(u) === k).length])) };
  post.outcome = outcome;

  const did = decisionId(post.by);
  const row = did ? ledger.find((r) => r.id === did) : undefined;
  // 로키 엔진의 outcome 칸 모양(src/lib/director/index.ts LedgerEntry.outcome)에 맞춘다 — 대표 숫자는 "말한 사람".
  const 합 = (k: "came" | "talked" | "past3" | "paid") => outcome.labeled[k] + outcome.unlabeled[k];
  if (row) row.outcome = { metric: "talked", value: 합("talked"), at: outcome.at,
    note: `${post.id} ${post.tag} · came ${합("came")} · past3 ${합("past3")} · paid ${합("paid")} · previews ${outcome.previews} · ${outcome.ageHours}h${ripe ? "" : " (early)"}` };

  const L = outcome.labeled, U = outcome.unlabeled;
  console.log(`${post.id} ${post.tag.padEnd(12)} ${Math.round(ageH)}h${ripe ? "" : "(덜 익음)"} · 온 ${L.came}(+가림없음 ${U.came}) · 말함 ${L.talked + U.talked} · 3턴↑ ${L.past3 + U.past3} · 결제 ${L.paid + U.paid} · 봇 뺌 ${outcome.botsSkipped}${row ? ` → 로키 ${did}` : ""}`);
  wrote++;
}

writeFileSync(POSTS, JSON.stringify(doc, null, 1));
if (existsSync(LEDGER)) { const t = `${LEDGER}.tmp`; writeFileSync(t, JSON.stringify(ledger, null, 1)); (await import("node:fs")).renameSync(t, LEDGER); }
console.log(`\n${wrote}개 글에 결과를 적었다(익는 기준 ${ripeHours}시간).`);
