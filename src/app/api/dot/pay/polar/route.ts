import { cookies } from "next/headers";
import { userIdFrom } from "@/lib/dot/auth";
import { publicOrigin } from "@/lib/http/origin";
import { createHeartCheckout, createUnlimitedCheckout, polarOpen, unlimitedPayOpen, POLAR_COOKIE } from "@/lib/dot/polar";

/** 웹에서 하트 묶음을 누르면 Polar 결제창 주소를 돌려준다(11-22). 하트는 여기서 안 준다 — 돌아올 때 확인하고 준다. */
export async function POST(request: Request) {
  const userId = await userIdFrom(request);
  if (!userId) return Response.json({ error: "대화방에 한 번 들어갔다 와 주세요." }, { status: 401 });
  const body = (await request.json().catch(() => ({}))) as { pack?: string };
  const ip = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || null;
  // 11-30 무제한 구독 — 값(4,900/10,000)은 서버가 날짜로 고른다. 화면이 보낸 값은 안 믿는다.
  const 무제한 = body.pack === "unlimited";
  if (무제한 ? !unlimitedPayOpen() : !polarOpen()) return Response.json({ error: "결제는 곧 열려요. 지금은 출석과 광고로 받아 주세요." }, { status: 503 });
  const en = (request.headers.get("accept-language") ?? "").toLowerCase().startsWith("en");
  const r = 무제한
    ? await createUnlimitedCheckout({ userId, origin: publicOrigin(request), ip, en })
    : await createHeartCheckout({ userId, pack: body.pack ?? "", origin: publicOrigin(request) /* request.url 은 Railway 안에서 localhost:8080 이다 */, ip });
  if (!r.ok) return Response.json({ error: r.error, note: "note" in r ? r.note : undefined }, { status: 502 });
  /* 탭을 닫고 안 돌아와도 하트 가게에 다시 오면 확인할 수 있게 적어 둔다. */
  (await cookies()).set(POLAR_COOKIE, r.id, { httpOnly: true, sameSite: "lax", secure: true, path: "/", maxAge: 60 * 60 * 24 * 3 });
  return Response.json({ ok: true, url: r.url });
}

/** 설정이 들어왔는지만 말한다(값은 절대 안 내보낸다) — 11-22 "넣었는데 꺼져 있다" 를 가리는 자. */
export async function GET() {
  const t = (process.env.POLAR_DOT_TOKEN ?? "").trim();
  const keys = (process.env.POLAR_DOT_PRODUCTS ?? "").split(",").map((kv) => kv.split("=")[0]?.trim()).filter(Boolean);
  return Response.json({ open: polarOpen(), unlimitedOpen: unlimitedPayOpen(), token: t.length > 0, tokenLooksRight: t.startsWith("polar_oat_"), products: keys });
}
