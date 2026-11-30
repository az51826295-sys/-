import { NextResponse } from "next/server";
import { userIdFrom } from "@/lib/dot/auth";
import { publicOrigin } from "@/lib/http/origin";
import { unlimitedPortalUrl } from "@/lib/dot/polar";

/** 무제한 구독 관리(해지·카드) — Polar 고객 화면으로 보낸다(11-30). 못 열면 하트 가게로 돌아가 안내한다. */
export async function GET(request: Request) {
  const origin = publicOrigin(request);
  const userId = await userIdFrom(request);
  if (!userId) return NextResponse.redirect(new URL("/dot/pay?paid=login", origin), 303);
  const url = await unlimitedPortalUrl(userId, `${origin}/dot/pay`).catch(() => null);
  return NextResponse.redirect(url ?? new URL("/dot/pay?paid=portal", origin), 303);
}
