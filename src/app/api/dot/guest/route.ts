import { cookies, headers } from "next/headers";
import { entryPath, visitorKind } from "@/lib/dot/visitor";
import { createServiceClient } from "@/lib/supabase/service";
import { UNLIMITED_TRIAL_DAYS } from "@/lib/dot/unlimited";
import { createClient } from "@/lib/supabase/server";
import { FROM_COOKIE, cleanFrom } from "@/lib/dot/from";

/**
 * **로그인 없이 쓰는 사람에게 자리를 하나 준다** (10-28 사장님 "버튼이 안 눌려").
 *
 * 두근도트는 로그인 없이 쓰는 앱이라고 화면마다 적혀 있는데(*"대화는 이 기기에 저장돼요"*),
 * **익명 세션을 만드는 코드가 어디에도 없었다.** 그래서 사람이 없고, 사람이 없으니
 * 입력칸이 꺼지고, 선물·스티커·보내기가 전부 말없이 아무 일도 안 했다.
 *
 * 구글 연결도 같은 이유로 막혀 있었다 — `/api/dot/google` 은 `linkIdentity` 를 쓰는데
 * 그건 **붙일 계정이 이미 있어야** 한다. 아무 세션도 없으면 401 "로그인 정보가 없어요" 다.
 * 그래서 이 자리가 먼저다: 익명 계정이 생겨야 거기에 구글을 붙일 수 있다.
 *
 * ## 왜 서버인가
 *
 * 세션은 쿠키에 담겨야 서버가 그리는 화면이 그 사람을 안다. 브라우저에서 만들면 쿠키가
 * 안 생기는 길이 있어서, 화면은 로그인 안 된 것으로 그려진다 — 지금 그 모양이다.
 *
 * ## 이미 있으면 안 만든다
 *
 * 부를 때마다 새 계정을 만들면 **대화와 친밀도가 매번 사라진다.** 있으면 그대로 돌려준다.
 */
export async function POST() {
  const supabase = await createClient();

  const { data: { user } } = await supabase.auth.getUser();
  if (user) return Response.json({ ok: true, 새로만듦: false });

  // 11-22: 홍보 꼬리표(FromTag 가 남긴 쿠키)를 계정 정보에 같이 적는다 — 어디서 온 사람이 대화까지 갔나를 센다.
  const cameFrom = cleanFrom((await cookies()).get(FROM_COOKIE)?.value);
  /* 11-30: 누가 열었나(봇·앱 안 브라우저·폰·PC)와 들어온 화면을 같이 적는다 — 새 계정 284개 중 대화 13명이
     "사람이 말을 안 한다" 인지 "봇이 섞였다" 인지 못 읽었다. 봇이면 계정을 만들지 않는다. 원문 UA 는 안 남긴다. */
  const h = await headers();
  const kind = visitorKind(h.get("user-agent"));
  if (kind === "bot") return Response.json({ ok: false, 봇: true });
  const meta: Record<string, string> = { ua_kind: kind };
  if (cameFrom) meta.came_from = cameFrom;
  const entry = entryPath(h.get("referer"));
  if (entry) meta.entry = entry;
  const { data, error } = await supabase.auth.signInAnonymously({ options: { data: meta } });
  if (error || !data.user) {
    /* **오류를 그대로 전한다.** 10-28 에 이 설정이 꺼져 있어서(`anonymous_provider_disabled`)
       앱 전체가 말없이 죽어 있었다 — 삼키면 다음에도 못 찾는다. */
    return Response.json({ ok: false, error: error?.message ?? "자리를 못 만들었어요." }, { status: 503 });
  }
  /* 11-30 처음 온 사람은 무제한 3일 체험 — 11-28 진짜 손님 9명이 대부분 출석 하트 5개에서 끝났다(고민상담이 끊김).
     표식: dot_purchases sku `unlimited_trial` · source `trial`(결제 세기는 polar·play 만 센다). 실패해도 자리는 그대로 준다. */
  try {
    const db = createServiceClient();
    await db.from("dot_entitlements").upsert({ user_id: data.user.id, menhera_until: new Date(Date.now() + UNLIMITED_TRIAL_DAYS * 86_400_000).toISOString(), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
    await db.from("dot_purchases").insert({ user_id: data.user.id, sku: "unlimited_trial", credits: 0, menhera_days: UNLIMITED_TRIAL_DAYS, source: "trial", ref: `trial:${data.user.id}` });
  } catch (e) { console.log(`[dot] 체험 못 줌: ${(e as Error).message}`); }
  return Response.json({ ok: true, 새로만듦: true });
}
