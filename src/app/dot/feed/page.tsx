import { createClient } from "@/lib/supabase/server";
import { fillCaptionEn } from "@/lib/dot/translate";
import { createServiceClient } from "@/lib/supabase/service";
import Link from "next/link";
import DotTabs from "../DotTabs";
import { t, shownName as 보일이름 } from "@/lib/dot/lang";
import { langFromCookie } from "@/lib/dot/langServer";
import FeedCard, { type FeedPost } from "./FeedCard";
import StoryRow, { type StoryItem } from "./StoryRow";
import { ensureStarter } from "@/lib/dot/starter";
import { 막힌것인가, 멈춤말 } from "@/lib/dot/outage";
import HeartBadgeServer from "../HeartBadgeServer";

/**
 * 피드 — 캐릭터들이 올린 게시물 (78회차 09-11, 사장님 "카톡 벤치마킹: 캐릭터들이 도트 게시물을 올리고 팔로우하고 채팅").
 * 좋아요는 친밀도 +1(한 번), "답장" 은 그 게시물을 들고 방으로 간다.
 */
export const metadata = { title: "두근도트 — 피드" };
export const viewport = { width: "device-width", viewportFit: "cover" as const, initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#ffffff" };

export default async function DotFeed({ searchParams }: { searchParams: Promise<{ all?: string }> }) {
  const lang = await langFromCookie();
  const { all } = await searchParams;
  const showAll = all === "1";
  const supabase = await createClient();
  const db = createServiceClient();
  const [{ data: { user } }, { data: rows, error: 피드오류 }, { data: 인물들 }] = await Promise.all([
    supabase.auth.getUser(),
    db.from("dot_posts").select("id, image_url, caption, caption_en, likes, created_at, character_id, dot_characters(slug, name, photos, is_public)").order("id", { ascending: false }).limit(60),
    // 11-22: 처음 온 사람에게 "누구랑 얘기할지" 고를 줄 — 공개 캐릭터 전부(고르지 않는다).
    db.from("dot_characters").select("slug, name, photos, tagline, en").eq("is_public", true).order("created_at", { ascending: true }),
  ]);

  /* 10-19: DB 가 한도로 막히자 이 화면이 **맨 500** 이었다(구글 공개 심사 중이었다).
     고장을 숨기지 않되, 쓰는 사람이 읽을 수 있는 말로 적는다. */
  if (피드오류 && 막힌것인가(피드오류)) {
    return (
      <div style={{ minHeight: "100dvh", display: "grid", placeItems: "center", padding: 24,
                    background: "linear-gradient(#2a2140,#1b1430)", color: "#fff", textAlign: "center" }}>
        <div style={{ maxWidth: 320 }}>
          <div style={{ fontSize: 44, marginBottom: 12 }}>🌙</div>
          <h1 style={{ fontSize: 20, fontWeight: 700, marginBottom: 10 }}>{멈춤말.제목}</h1>
          <p style={{ fontSize: 14, lineHeight: 1.7, opacity: 0.85, marginBottom: 20 }}>{멈춤말.본문}</p>
          <a href="/dot/feed" style={{ display: "inline-block", padding: "10px 22px", borderRadius: 999,
             background: "#ff6b8a", color: "#fff", fontSize: 14, fontWeight: 600, textDecoration: "none" }}>
            {멈춤말.단추}
          </a>
        </div>
      </div>
    );
  }
  type Row = { id: number; image_url: string; caption: string; caption_en: string | null; likes: number; created_at: string; character_id: string; dot_characters: { slug: string; name: string; photos: { url: string }[] | null; is_public: boolean } | null };
  // 팔로우 — 기본은 팔로잉한 캐릭터만. 아무도 안 하면 전체를 보여 주고 "팔로우하면 여기 모여요".
  let follows = new Set<string>();
  if (user) {
    // 227회차 09-29: 처음 온 사람에게는 기본 캐릭터 **한 명**만 넣어 준다(사장님 방식 바꾸기).
    // 첫 화면이 피드이므로 여기가 그 자리다. 쓰던 사람은 아무 일도 안 일어난다.
    await ensureStarter(user.id);
    const { data: f } = await db.from("dot_follows").select("character_id").eq("user_id", user.id);
    follows = new Set(((f ?? []) as { character_id: string }[]).map((x) => x.character_id));
  }
  const filterFollowing = !showAll && follows.size > 0;
  const 보일글 = ((rows ?? []) as unknown as Row[])
    .filter((r) => r.dot_characters?.is_public && (!filterFollowing || follows.has(r.character_id)));
  /* 11-22: 영어 화면인데 영어 줄이 없는 글은 여기서 옮겨 적는다(워커가 영어를 안 적는다). 한 번 적으면 다음부턴 바로 나온다. */
  if (lang === "en") await fillCaptionEn(db, 보일글.map((r) => Object.assign(r, { who: r.dot_characters?.slug })));
  const posts: FeedPost[] = 보일글
    /* 10-28: 영어 칸이 비면 한국어 그대로 — 빈 글보다 낫다. 이름은 slug 에서 만든다(표에 또 적지 않는다). */
    .map((r) => ({ id: r.id, image: r.image_url, caption: (lang === "en" ? r.caption_en : null) ?? r.caption, likes: r.likes, at: r.created_at, slug: r.dot_characters!.slug, name: 보일이름(r.dot_characters!.slug, r.dot_characters!.name, lang), avatar: r.dot_characters!.photos?.[0]?.url ?? "", characterId: r.character_id, following: follows.has(r.character_id) }));
  // ── 스토리 줄: 추가한 캐릭터 + 안 읽은 말 수 (227회차 09-29) ──
  let stories: StoryItem[] = [];
  if (user && follows.size) {
    const [{ data: cs }, { data: bs }, { data: ms }] = await Promise.all([
      db.from("dot_characters").select("id, slug, name, photos").in("id", [...follows]),
      db.from("dot_bonds").select("character_id, last_seen_at").eq("user_id", user.id),
      db.from("dot_messages").select("character_id, role, created_at").eq("user_id", user.id).order("id", { ascending: false }).limit(60),
    ]);
    const 본때 = new Map<string, string | null>();
    for (const b of (bs ?? []) as { character_id: string; last_seen_at: string | null }[]) 본때.set(b.character_id, b.last_seen_at);
    const 안읽음 = new Map<string, number>();
    for (const m of (ms ?? []) as { character_id: string; role: string; created_at: string }[]) {
      if (m.role !== "character") continue;
      const at = 본때.get(m.character_id);
      if (!at || m.created_at > at) 안읽음.set(m.character_id, (안읽음.get(m.character_id) ?? 0) + 1);
    }
    stories = ((cs ?? []) as { id: string; slug: string; name: string; photos: { url: string }[] | null }[])
      .map((c) => ({ slug: c.slug, name: 보일이름(c.slug, c.name, lang), avatar: c.photos?.[0]?.url ?? "", unread: 안읽음.get(c.id) ?? 0 }));
  }

  let liked = new Set<number>();
  if (user && posts.length) {
    const { data: l } = await db.from("dot_post_likes").select("post_id").eq("user_id", user.id).in("post_id", posts.map((p) => p.id));
    liked = new Set(((l ?? []) as { post_id: number }[]).map((x) => x.post_id));
  }

  return (
    <div className="fd-root">
      <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css" />
      <style>{CSS}</style>
      <div className="fd-phone">
        <header className="fd-bar">
          {/* 09-29: "피드" 라는 글자 대신 **이름**을 둔다 — 인스타 맨 위가 그렇다. */}
          <span className="fd-title">{t("app_name", lang)}</span>
          <nav className="fd-tabs">
            <Link href="/dot/feed" className={!showAll ? "on" : ""}>{t("feed_following", lang)}</Link>
            <Link href="/dot/feed?all=1" className={showAll ? "on" : ""}>{t("feed_all", lang)}</Link>
          </nav>
          <HeartBadgeServer />
        </header>
        {/* 11-22: 처음 온 사람(아직 자리가 없는 사람)에게는 빈 "팔로우 없음" 대신 **무엇을 하는 곳인지 + 바로 들어갈 문**.
            홍보를 보고 온 사람이 첫 화면에서 갈 곳을 몰라 나가던 자리다. 계정이 생기면(방에 한 번 들어가면) 사라진다. */}
        {!user ? null : !showAll && follows.size === 0 && <div className="fd-hint">{t("feed_no_follow", lang)}</div>}
        <div className="fd-list">
          {!user && (인물들?.length ?? 0) > 0 && (
            <section className="fd-intro">
              <h1 className="fd-intro-title">{t("feed_intro_title", lang)}</h1>
              <p className="fd-intro-body">{t("feed_intro_body", lang)}</p>
              {/* 12-01 사장님 "3일 무료체험이라고 알려줘야지 처음 온 사람한테" — 로그인하면 준다(lib/dot/trial.ts) */}
              <Link href="/dot/login" className="fd-intro-trial">{t("feed_intro_trial", lang)} ›</Link>
              <p className="fd-intro-pick">{t("feed_intro_pick", lang)}</p>
              <div className="fd-intro-row">
                {((인물들 ?? []) as { slug: string; name: string; photos: { url: string }[] | null }[]).map((c) => (
                  <Link key={c.slug} href={`/dot/${c.slug}`} className="fd-intro-one">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {c.photos?.[0]?.url ? <img src={c.photos[0].url} alt="" /> : <span className="fd-intro-none" />}
                    <span>{보일이름(c.slug, c.name, lang)}</span>
                  </Link>
                ))}
              </div>
            </section>
          )}
          <StoryRow items={stories} />
          {posts.length === 0 && <div className="fd-empty">{t("feed_empty", lang)}</div>}
          {posts.map((p) => <FeedCard key={p.id} post={p} liked={liked.has(p.id)} signedIn={!!user} lang={lang} />)}
        </div>
        {/* 11-22 PC 오른쪽 줄(인스타 웹의 "추천" 자리) — 폰에선 숨는다(desktop-skin). 처음 온 사람이면 소개가 여기로 온다. */}
        <aside className="fd-side">
          {!user && (
            <section className="fd-intro">
              <h2 className="fd-intro-title">{t("feed_intro_title", lang)}</h2>
              <p className="fd-intro-body">{t("feed_intro_body", lang)}</p>
              {/* 12-01 사장님 "3일 무료체험이라고 알려줘야지 처음 온 사람한테" — 로그인하면 준다(lib/dot/trial.ts) */}
              <Link href="/dot/login" className="fd-intro-trial">{t("feed_intro_trial", lang)} ›</Link>
            </section>
          )}
          <p className="fd-side-title">{t("feed_intro_pick", lang)}</p>
          {((인물들 ?? []) as { slug: string; name: string; photos: { url: string }[] | null; tagline: string | null; en: { tagline?: string } | null }[]).map((c) => (
            <Link key={c.slug} href={`/dot/${c.slug}`} className="fd-side-one">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {c.photos?.[0]?.url ? <img src={c.photos[0].url} alt="" /> : <span className="fd-side-none" />}
              <span>
                <span className="fd-side-name">{보일이름(c.slug, c.name, lang)}</span>
                {(lang === "ko" ? c.tagline : c.en?.tagline) && <span className="fd-side-tag">{lang === "ko" ? c.tagline : c.en?.tagline}</span>}
              </span>
              <span className="fd-side-go">{t("feed_chat", lang)}</span>
            </Link>
          ))}
        </aside>
        <DotTabs on="feed" />
      </div>
    </div>
  );
}

const CSS = `
* { box-sizing:border-box; }
.fd-root { min-height:100dvh; background:#0b0f14; display:flex; align-items:center; justify-content:center; font-family:"Pretendard Variable", Pretendard, -apple-system, BlinkMacSystemFont, "Apple SD Gothic Neo", "Segoe UI", Roboto, sans-serif; -webkit-font-smoothing:antialiased; }
.fd-phone { width:100%; max-width:430px; height:100dvh; max-height:940px; background:#fff; display:flex; flex-direction:column; overflow:hidden; }
.fd-bar { padding:18px 20px 10px; display:flex; align-items:center; gap:14px; }
.fd-tabs { margin-left:auto; display:flex; gap:4px; background:#f1f3f6; border-radius:999px; padding:3px; }
.fd-tabs a { padding:6px 12px; border-radius:999px; font-size:13px; color:#7b8590; text-decoration:none; }
.fd-tabs a.on { background:#fff; color:#111; font-weight:600; box-shadow:0 1px 2px rgba(0,0,0,.08); }
.fd-hint { margin:0 16px 8px; padding:10px 12px; background:#fff8d6; color:#5a4a00; font-size:13px; border-radius:12px; }
.fd-title { font-size:22px; font-weight:800; letter-spacing:-.6px; color:#111; white-space:nowrap; flex:0 0 auto; }
/* 11-06: 하트 배지가 머리에 들어오면서 제목 칸이 좁아져 "두근도／트" 로 잘렸다 — 셋 다 안 줄어들게 못 박는다. */
.fd-tabs { flex:0 0 auto; }
.fd-list { flex:1; min-height:0; overflow-y:auto; }
.fd-empty { padding:24px 20px; font-size:14px; color:#8a8f98; }
.fd-intro { margin:0 12px 12px; padding:16px 14px 12px; background:#f4f1ff; border-radius:16px; }
.fd-intro-title { font-size:18px; font-weight:800; color:#1c1640; margin:0 0 6px; letter-spacing:-.3px; line-height:1.35; }
.fd-intro-body { font-size:14px; color:#3d3566; margin:0 0 12px; line-height:1.5; }
.fd-intro-trial { display:inline-flex; align-items:center; min-height:44px; margin:-4px 0 10px; padding:0 14px; background:#fff8e6; color:#6b4a00;
  border:1px solid #f1dca6; border-radius:999px; font-size:13px; font-weight:700; text-decoration:none; }
.fd-intro-pick { font-size:13px; font-weight:700; color:#6b5bd2; margin:0 0 8px; }
.fd-intro-row { display:flex; gap:10px; overflow-x:auto; padding-bottom:4px; scrollbar-width:none; }
.fd-intro-row::-webkit-scrollbar { display:none; }
.fd-intro-one { flex:0 0 auto; width:68px; display:flex; flex-direction:column; align-items:center; gap:6px; text-decoration:none; color:#1c1640; font-size:12px; font-weight:600; }
.fd-intro-one img, .fd-intro-none { width:64px; height:64px; border-radius:50%; object-fit:cover; object-position:center top; image-rendering:pixelated; background:#fff; box-shadow:0 0 0 3px #6b5bd2; }
.fc { border-bottom:1px solid #f1f3f6; padding-bottom:12px; margin-bottom:6px; }
.fc-head { display:flex; align-items:center; gap:10px; padding:10px 16px; }
.fc-avatar { width:34px; height:34px; border-radius:50%; object-fit:cover; object-position:center top; image-rendering:pixelated; background:#f1f3f6; }
/* 이름이 한 글자면("린") 누를 자리가 14px 가 된다 — 이름 길이가 손가락 크기를 정하고 있었다
   (11-06 화면 점검). min-width 만 준다: 두 글자 이상은 아무것도 안 바뀌고 한 글자만 넓어진다. */
.fc-name { font-size:14px; font-weight:600; color:#111; text-decoration:none; min-width:26px; }
.fc-dot { font-size:12px; color:#a3aab3; }
.fc-when { font-size:12px; color:#a3aab3; }
.fc-fb { margin-left:auto; }
.fc-likes { padding:4px 16px 0; font-size:13px; font-weight:600; color:#141414; }
.fc-img { display:block; width:100%; aspect-ratio:4/5; object-fit:cover; image-rendering:pixelated; background:#eef2f6; }
.fc-actions { display:flex; align-items:center; gap:6px; padding:8px 12px 0; }
.fc-like { background:none; border:none; font:inherit; color:#141414; cursor:pointer; padding:4px 8px; border-radius:10px; display:flex; align-items:center; }
.fc-like:active { background:#f2f4f7; }
.fc-like .heart { font-size:20px; line-height:1; color:#c5cbd3; }
.fc-like.on .heart { color:#ff5c7a; }
.fc-chat { margin-left:auto; background:#fff; color:#1c1c1c; text-decoration:none; font-size:13px; font-weight:600; padding:8px 14px; border-radius:999px; box-shadow:inset 0 0 0 2px #1c1c1c; margin-right:6px; }
.fc-reply { margin-left:0; background:#6b5bd2; color:#ffffff; text-decoration:none; font-size:13px; font-weight:600; padding:8px 14px; border-radius:999px; }
.fc-cap { padding:6px 16px 0; font-size:14px; line-height:1.55; color:#141414; }
.fc-cap b { margin-right:6px; }
`;
