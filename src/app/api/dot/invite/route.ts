import { userIdFrom } from "@/lib/dot/auth";
import { publicOrigin } from "@/lib/http/origin";
import { createServiceClient } from "@/lib/supabase/service";
import { inviteCodeFor } from "@/lib/dot/invite";

/** 내 초대 링크(11-30). 처음 부르면 꼬리표를 만든다. 보상 조건은 lib/dot/invite.ts. */
export async function GET(request: Request) {
  const userId = await userIdFrom(request);
  if (!userId) return Response.json({ error: "대화방에 한 번 들어갔다 와 주세요." }, { status: 401 });
  const code = await inviteCodeFor(createServiceClient(), userId);
  return Response.json({ ok: true, code, url: `${publicOrigin(request)}/dot/feed?from=${code}` });
}
