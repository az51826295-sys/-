/**
 * 두근도트 캐릭터 대화 증류 재료 만들기 (12-01 사장님 "실험해").
 *
 *   npx tsx engine/tools/dot_distill_chat.mts <대화 수> [턴=6] [--out 이름]
 *   → engine/data/distill/chat-<이름>.jsonl  (한 줄 = {messages:[system,user,assistant], meta})
 *
 * 무엇을 배우나: **지금 운영에서 손님이 받는 답** 그대로. 그래서 운영과 같은 길을 탄다 —
 * prepareTurn(실제 시스템 프롬프트·기억·친밀도·이야기 장) → 선생 호출(운영과 같은 모델·같은 인자) → finishTurn(다음 턴이 이어지게 DB 에 적음).
 * 사람 쪽 말은 **손님 기록을 쓰지 않는다**(사장님 11-27 거절) — 선생과 같은 회사 모델이 "사용자 역" 으로 만든다.
 *
 * 약관: 선생은 DeepSeek 만(4.2(3) 증류 허용). 클로드·GPT·제미나이 출력은 섞지 않는다. 우리 모델 이름에 "DeepSeek" 금지(5.2).
 * 값: 한 턴 ≈ 캐릭터 0.5원 + 사용자 역 0.2원. 시험 계정은 만들고 지운다(무제한 자격을 잠깐 넣어 하트에 안 막히게).
 */
import { readFileSync, appendFileSync, mkdirSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0, i).trim()] ||= l.slice(i + 1).trim().replace(/^"|"$/g, ""); }
import OpenAI from "openai";
import { z } from "zod";
const { createServiceClient } = await import("../../src/lib/supabase/service");
const T = await import("../../src/lib/dot/turn");

const args = process.argv.slice(2);
const N = Number(args[0] ?? 2), TURNS = Number(args[1] ?? 6);
const oi = args.indexOf("--out"); const 이름 = oi >= 0 ? args[oi + 1] : `run-${Date.now()}`;
mkdirSync("engine/data/distill", { recursive: true });
const OUT = `engine/data/distill/chat-${이름}.jsonl`;
const db = createServiceClient();
const ds = new OpenAI({ apiKey: process.env.DEEPSEEK_API_KEY!, baseURL: "https://api.deepseek.com/v1", maxRetries: 2 });

const SLUGS = ["yuna", "seoha", "rin", "doyun", "nabi", "haru", "yeonu", "taeo", "soeun", "jiwoo", "goblin", "maou", "dragon", "vampire"];
// 사용자 역의 결만 정한다(말 자체는 선생 회사 모델이 만든다).
const 사람결 = [
  "고등학생, 시험 스트레스, 반말, 짧게", "대학생, 새벽에 심심해서 들어옴, ㅋㅋ 자주", "직장인, 퇴근길, 존댓말, 피곤함",
  "고민 상담: 친구와 싸움, 길게 털어놓음", "고민 상담: 진로 걱정, 망설이며 말함", "장난꾸러기, 캐릭터를 놀림",
  "말수 적음, 'ㅇㅇ' '음' 같은 짧은 대답 위주", "캐릭터 설정이 궁금해서 질문을 많이 함", "외로움, 위로받고 싶어함",
  "게임·애니 좋아함, 덕질 얘기", "무례하게 굴다가 사과함", "영어 섞어 씀",
];
const pick = <X,>(xs: X[]) => xs[Math.floor(Math.random() * xs.length)];
// 12-01 3판: --결 "장난|영어" 처럼 주면 그 낱말이 든 사람 결만 쓴다(심판에게 진 약한 상황만 재료로 — 로키 고리의 "배우기").
const gi = args.indexOf("--결");
const 결들 = gi >= 0 ? 사람결.filter((x) => args[gi + 1].split("|").some((w) => x.includes(w))) : 사람결;
if (!결들.length) { console.error("--결 에 맞는 사람 결이 없다"); process.exit(1); }

async function 사용자말(결: string, 캐릭터: string, 지난: { who: string; text: string }[]): Promise<string> {
  const r = await ds.chat.completions.create({
    model: "deepseek-v4-flash", max_tokens: 120, temperature: 1.0,
    thinking: { type: "disabled" },
    messages: [
      { role: "system", content: `너는 카톡처럼 캐릭터와 대화하는 앱을 쓰는 한국 사람이다. 너의 결: ${결}. 상대 캐릭터: ${캐릭터}. 지금 할 **한 마디만** 쓴다 — 따옴표·설명·이름표 없이, 1~2문장. 실제 사람처럼 오타·줄임말도 괜찮다.` },
      { role: "user", content: 지난.length ? 지난.slice(-6).map((m) => `${m.who}: ${m.text}`).join("\n") + "\n\n(네 차례. 한 마디만)" : "(대화 시작. 첫 마디만)" },
    ],
  } as never);
  return String((r as { choices: { message: { content: string } }[] }).choices[0].message.content ?? "").trim().replace(/^["'「]|["'」]$/g, "").slice(0, 300);
}

const 꼬리 = `\n\n---\n답은 **오직 JSON 하나**로 낸다. 키 순서는 emotion, reply, remember, bond. 이 JSON Schema 를 그대로 따른다 (dot_reply):\n` + JSON.stringify(z.toJSONSchema(T.answer));
let 줄 = 0, 실패 = 0, 원 = 0;
for (let d = 0; d < N; d++) {
  const slug = SLUGS[d % SLUGS.length];
  const { data: ch } = await db.from("dot_characters").select("id, name").eq("slug", slug).single();
  const 결 = pick(결들);
  const U = (await db.auth.admin.createUser({ email: `distill-${Date.now()}-${d}@dugeun.local`, password: `t-${Math.random().toString(36).slice(2)}!`, email_confirm: true, user_metadata: { ua_kind: "headless", came_from: "selftest" } })).data!.user!.id;
  await db.from("dot_entitlements").upsert({ user_id: U, menhera_until: new Date(Date.now() + 3600e3).toISOString(), updated_at: new Date().toISOString() }, { onConflict: "user_id" });
  const 지난: { who: string; text: string }[] = [];
  try {
    for (let t = 0; t < TURNS; t++) {
      const 말 = await 사용자말(결, ch!.name, 지난);
      if (!말) break;
      const p = await T.prepareTurn(db, U, ch!.id, 말, {});
      if ("ok" in p) { console.log("  준비 실패", JSON.stringify(p).slice(0, 120)); 실패++; break; }
      const t0 = Date.now();
      const r = await ds.chat.completions.create({
        model: "deepseek-v4-flash", max_tokens: 1200, response_format: { type: "json_object" }, thinking: { type: "disabled" },
        messages: [{ role: "system", content: p.system + 꼬리 }, { role: "user", content: p.input }],
      } as never) as unknown as { choices: { message: { content: string } }[]; usage?: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number } };
      const raw = r.choices[0].message.content ?? "";
      const parsed = T.answer.safeParse((() => { try { return JSON.parse(raw); } catch { return null; } })());
      if (!parsed.success) { 실패++; console.log("  모양 틀림 — 버림"); continue; }
      const u = r.usage ?? {};
      원 += (((u.prompt_tokens ?? 0) - (u.prompt_cache_hit_tokens ?? 0)) * 0.14 + (u.prompt_cache_hit_tokens ?? 0) * 0.028 + (u.completion_tokens ?? 0) * 0.28) / 1e6 * 1400;
      const done = await T.finishTurn(db, U, p, parsed.data, { model: "deepseek-v4-flash", inputTokens: u.prompt_tokens ?? 0, outputTokens: u.completion_tokens ?? 0, tModel: Date.now() - t0 });
      appendFileSync(OUT, JSON.stringify({
        messages: [{ role: "system", content: p.system + 꼬리 }, { role: "user", content: p.input }, { role: "assistant", content: raw }],
        meta: { slug, 결, dialogue: `${이름}#${d}`, turn: t },
      }) + "\n");
      줄++;
      지난.push({ who: "사람", text: 말 }, { who: ch!.name, text: done.reply });
      console.log(`  [${slug} ${d}:${t}] 사람: ${말.slice(0, 40)} → ${done.reply.replace(/\n/g, " / ").slice(0, 50)}`);
    }
  } finally {
    for (const tb of ["dot_messages", "dot_bonds", "dot_follows", "dot_usage", "dot_entitlements", "dot_purchases"]) await db.from(tb).delete().eq("user_id", U);
    await db.auth.admin.deleteUser(U);
  }
}
console.log(`\n${OUT} · ${줄}줄 · 버림 ${실패} · 캐릭터 쪽 값 약 ${Math.round(원)}원(사용자 역 별도, 그보다 작다)`);
