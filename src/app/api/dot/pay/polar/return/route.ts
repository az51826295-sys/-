import { NextResponse } from "next/server";
import { userIdFrom } from "@/lib/dot/auth";
import { publicOrigin } from "@/lib/http/origin";
import { createServiceClient } from "@/lib/supabase/service";
import { claimCheckout, claimUnlimitedCheckout, POLAR_COOKIE } from "@/lib/dot/polar";

/** Polar 결제창에서 돌아오는 자리(11-22). Polar 에 직접 물어 다 냈으면 하트를 주고 하트 가게로 보낸다. */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const go = (q: string) => {
    const res = NextResponse.redirect(new URL(`/dot/pay?${q}`, publicOrigin(request)), 303);
    return res;
  };
  const userId = await userIdFrom(request);
  if (!userId) return go("paid=login");
  const id = url.searchParams.get("checkout_id") ?? "";
  const db = createServiceClient();
  const r = await claimCheckout(db, userId, id);
  /* 11-30 무제한 구독: 하트 묶음이 아니면("없음") 무제한 결제창인지 본다. */
  if (!r.ok && r.reason === "없음") {
    const u = await claimUnlimitedCheckout(db, userId, id);
    if (u.ok) { const res = go("paid=unlimited"); res.cookies.delete(POLAR_COOKIE); return res; }
    return go(`paid=${u.reason === "아직" ? "wait" : "fail"}`);
  }
  if (r.ok) {
    const res = go(`paid=${r.hearts}`);
    res.cookies.delete(POLAR_COOKIE);
    return res;
  }
  return go(`paid=${r.reason === "아직" ? "wait" : "fail"}`);
}
