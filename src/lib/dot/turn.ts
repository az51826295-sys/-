import OpenAI from "openai";
import { z } from "zod";
import { defaultProviders } from "@/lib/execution/shared";
import { createDeepSeekProvider } from "@/lib/providers/deepseek";
import { mergeMemo } from "./memo";
import { awaitingName, chapterToTell, joinMemo, splitMemo, storyBlock, storyCue, takeGivenName, type Chapter } from "./story";
import { eunNeun } from "./josa";
import { balanceFor } from "./money";
import { faceEmotion, faceStage, faceTell, isFaceSticker, USER_STICKERS } from "./stickers";
import {
  EMOTIONS,
  AUTO_HEARTS_PER_DAY,
  applyTurn,
  stageVoiceFor,
  toVoiceLadder,
  giftFor,
  giftPoints,
  lengthRule,
  timeHint,
  toEmotion,
  todayKST,
  toNextStage,
  type BondState,
  type Emotion,
} from "./bond";
import type { SupabaseClient } from "@supabase/supabase-js";
import { shapeRule, tidyReply } from "./bubbles";
import { askedNameBefore, feelingCue, noNameAgainCue } from "./first";
import { BOND_RULE, chatPoints, machineGate, toVerdict } from "./bondJudge";
import { INVITE_TURN, grantInviteReward } from "./invite";
import { UNLIMITED_DAILY_CAP, unlimitedActive, unlimitedJustLapsed } from "./unlimited";
import { readUnlimitedUntil, syncUnlimited } from "./polar";
import { enLanguageBlock, enName, enStageVoice } from "./enVoice";
import type { ChatCompletionCreateParamsStreaming } from "openai/resources/chat/completions";

/**
 * 도트 채팅 한 턴.
 *
 * ## 왜 자유 문장이 아니라 모양 있는 답을 받는가
 *
 * 답과 함께 **표정 하나**를 받아야 화면의 도트가 바뀐다. 답만 받아 놓고 나중에
 * "이 말은 어떤 표정일까" 를 한 번 더 물으면 호출이 두 배가 되고, 글에서 표정을
 * 규칙으로 뽑으려 하면(느낌표 = 기쁨) 틀린다. 한 번에 같이 받는다.
 *
 * ## 왜 싼 자리인가
 *
 * `conversation` 등급이라 라우터가 DeepSeek 으로 보낸다. 이 등급을 싸게 써도
 * 되는 이유는 낙관이 아니라 구조다 — 여기서 나온 말은 **아무 데도 결과로 적히지
 * 않는다.** 답이 나쁘면 사용자가 다음 줄에서 바로 말한다.
 *
 * ## 09-10: 글자를 흘려보낸다
 *
 * 사장님: "왜 이렇게 느려?" 답 한 통이 2~4초인데 그동안 화면엔 점 세 개뿐이었다.
 * 카톡에 익은 사람에게 3초는 "고장" 이다. 그래서 **모델이 글자를 내는 대로 화면에
 * 보낸다** — 첫 글자가 0.5초쯤에 뜨면 같은 3초도 기다림이 아니다.
 *
 * 모양(JSON)은 그대로 받는다. 흐르는 JSON 에서 `reply` 값만 글자 단위로 뽑아 보내고,
 * 다 받은 뒤 전체를 파싱해 표정·기억을 꺼낸다. 흘려보내기는 DeepSeek 직결일 때만 —
 * 라우터가 다른 자리로 올린 날은 한 통으로 받는다(느리지만 틀리지 않는다).
 *
 * 준비(`prepareTurn`)와 마무리(`finishTurn`)를 갈라 둔 이유: 한 통 API 와 흘려보내는 API 가
 * **같은 규칙**(턴 세기·기억·친밀도)을 써야 한다. 둘로 복사하면 하나만 고쳐지는 날이 온다.
 */

const HISTORY_TURNS = 12;
// 지난 대화 창은 **덩어리로** 민다(79회차). 한 턴마다 앞에서 두 줄씩 밀면 프롬프트 앞부분이 매번 바뀌어 DeepSeek 캐시가 시스템 부분(640토큰)에서 끝났다(46%).
// 8줄 쌓일 때마다 한 번만 밀면 그 사이 7턴은 앞부분이 그대로라 지난 대화까지 캐시에 맞는다.
const HISTORY_BLOCK = 16;   // 8이면 4턴에 한 번 전부 놓쳤다(실측 90·0·84%) — 16이면 8턴에 한 번

/** 11-23: 정찰 자(engine/tools/dot_scout_en.mts)가 같은 모양으로 부르려고 내보낸다 — 복사본을 만들지 않는다. */
export const answer = z.object({
  /** 캐릭터가 하는 말. 1~2문장(집착 버프 전 기본). */
  reply: z.string(),
  /**
   * 그 말을 할 때의 표정. **enum 이 아니라 문자열로 받는다.** 목록 밖 낱말 하나 때문에
   * 모양이 어긋났다고 던지면 라우터가 비싼 자리로 올려 보낸다 — 답은 멀쩡한데 20배.
   * 받아서 `toEmotion` 이 여섯 중 하나로 접는다.
   */
  emotion: z.string(),
  /** 사용자가 방금 말한 것 중 **기억해 둘 사실** 한 줄. 없으면 "". 지어낸 기억은 관계를 깬다. */
  remember: z.string(),
  /** 11-30 친밀도 판별 — up / keep / down(bondJudge.ts). 같은 호출이 같이 낸다(따로 부르면 한 턴 약 1원 더). 없거나 이상하면 keep. */
  bond: z.string().optional(),
});
type Answer = z.infer<typeof answer>;

export type TurnResult =
  | { ok: true; reply: string; emotion: Emotion; sticker: Emotion | null; bond: { points: number; stage: number; gained: number; reasons: string[]; toNext: ReturnType<typeof toNextStage> }; remaining: number }
  | { ok: false; reason: "limit"; remaining: 0; resetsAt: string }
  | { ok: false; reason: "no_character" | "failed" | "gift_limit" | "no_hearts"; message: string };

type Character = { id: string; slug: string; name: string; persona: string; speech: string; sprites: Record<string, string>; formal_start?: boolean; default_emotion?: string; voice_ladder?: string | null };

/** 모델을 부르기 **전까지** 한 것. 실패하면 `giveBack` 으로 턴을 돌려준다. */
export type Prepared = {
  character: Character;
  day: string;
  used: number;
  prev: BondState;
  memo: string[];
  system: string;
  input: string;
  message: string;
  t0: number;
  giveBack: () => Promise<unknown>;
  /** 개발자 링크로 온 턴인가(11-13) — 끝낼 때 잔고를 그렇게 세라는 표시다. */
  무제한: boolean;
  /** 마지막 스티커 뒤로 지난 줄 수(없으면 999). */
  sinceSticker: number;
  /** 사람이 보낸 스티커 키(없으면 null). */
  userSticker: string | null;
  /** 09-30: 선물이면 그 이름·점수·좋아하는 것인지. applyTurn 이 얹는다. */
  gift: { key: string; name: string; points: number; liked: boolean } | null;
  /** 11-29 이야기(story.ts): 이번 턴에 여는 장, 지금까지 연 장, 사람이 지어 준 이름. 이야기 없는 캐릭터는 null·0·null. */
  story: Chapter | null;
  told: number;
  givenName: string | null;
  /** 11-30 친밀도 판별의 기계 거름에 쓰는 사람의 최근 말(오래된 것부터). */
  recentUser: string[];
};

export type TurnOpts = {
  postCaption?: string | null;
  /** 사람이 보낸 스티커 키(90회차). 있으면 사람 말은 그 뜻으로 건넨다. */ userSticker?: string | null;
  /** 09-30 선물 키(bond.ts GIFTS). 스티커처럼 **말 대신 건네는 것**이라 같은 길을 탄다. */ gift?: string | null;
  /**
   * 10-28 사장님 "영어로". 이 사람이 고른 언어. 기본은 한국어.
   *
   * 기기에만 남는 값이라(lang.ts) **매 턴 같이 온다.** 계정에 묶지 않는 것은 로그인 없이
   * 쓰는 앱이기 때문이고, 그래서 서버는 이걸 기억하지 않는다.
   */
  lang?: "ko" | "en";
  /**
   * **놀이 중** (11-09). 대화용 넛지를 끈다.
   *
   * 사장님: *"왜 근데 뜬금없는 소리 잡아야 해."* 끝말잇기를 하는데 "점심은 먹었어?",
   * "이름 뭐야" 가 끼어들었다 — 둘 다 **대화를 이어 붙이려고 넣어 둔 규칙**이다(이름 묻기 ·
   * 시간 힌트). 놀이 중에는 할 말이 이미 정해져 있으니 그 둘을 뺀다.
   */
  놀이중?: boolean;
  /**
   * **개발자 링크** (11-13 사장님 "개발자 링크 따로 만들어 하트 제한 없는 거").
   *
   * 참이면 하트를 **가져가지도, 보지도** 않는다 — 선물도 마찬가지다(선물도 하트로 산다).
   * 이 값을 정하는 곳은 길 손잡이 하나뿐이다(`devFromRequest`): 화면이 보낸 몸통에서
   * 읽으면 아무나 `{무제한:true}` 를 붙여 보낼 수 있다.
   */
  무제한?: boolean;
};

export async function prepareTurn(db: SupabaseClient, userId: string, characterId: string, text: string, opts: TurnOpts = {}): Promise<Prepared | Exclude<TurnResult, { ok: true }>> {
  const message = text.trim();
  if (!message) return { ok: false, reason: "failed", message: "빈 메시지" };
  const t0 = Date.now();

  const day = todayKST();

  // 09-10 실측: 모델 부르기 전 준비가 1.6초였다 — 캐릭터, 턴 세기, 사이·지난 대화를 **차례로** 세 번
  // 왕복했기 때문(서버↔DB 가 먼 날은 한 번에 0.5초). 넷을 **나란히** 묻는다(왕복 1).
  // 턴 세기가 먼저여야 하는 것은 **모델 호출**보다 먼저라는 뜻이지, 사이를 읽는 것보다 먼저일
  // 필요는 없다 — 한도에 걸리면 읽은 것을 버리면 된다.
  /**
   * 11-30 무제한 구독: 한도를 **턴을 세기 전에** 알아야 한다(한도가 세는 함수의 인자다). 다른 읽기와 나란히 두되
   * 이 줄 안에서만 차례로(구독 읽기 → 턴 세기) — 왕복은 1 → 2 가 되지만 다른 넷과 겹친다.
   * 끝난 직후 7일 안이면 Polar 에 갱신 결제를 묻는다(드물다 — 한 달에 한 번).
   */
  let 구독 = false;
  const 한도정하기 = async (): Promise<number> => {
    let until = await readUnlimitedUntil(db, userId).catch(() => null);
    if (unlimitedJustLapsed(until)) {
      const s = await syncUnlimited(db, userId).catch(() => null);
      if (s?.ok) until = s.until;
    }
    구독 = unlimitedActive(until);
    return 구독 ? UNLIMITED_DAILY_CAP : AUTO_HEARTS_PER_DAY;
  };
  let 한도 = AUTO_HEARTS_PER_DAY;
  const [chRes, takeRes, bondRes, recentRes, countRes, usageRes] = await Promise.all([
    db.from("dot_characters").select("id, slug, name, persona, speech, sprites, formal_start, default_emotion, voice_ladder").eq("id", characterId).maybeSingle(),
    // 11-10 사장님 "선물의 단위를 하트로 바꿔" — 선물은 **아래 선물 자리에서** 하트를 값만큼 가져간다.
    // 여기서 한 개만 먼저 떼면 모자랄 때 되돌릴 것이 늘어난다. 대화만 여기서 한 개.
    /* 11-13 개발자 링크: 가져가지 않는다. `data: 1` 은 "한 턴 썼다" 는 뜻이라 아래가 그대로 흐른다. */
    opts.gift || opts.무제한 ? Promise.resolve({ data: 1, error: null })
      : 한도정하기().then((n) => { 한도 = n; return db.rpc("dot_take_turn", { p_user: userId, p_day: day, p_limit: n }); }),
    db.from("dot_bonds").select("points, stage, streak_days, last_talked_on, memo, last_gift_on").eq("user_id", userId).eq("character_id", characterId).maybeSingle(),
    db.from("dot_messages").select("role, content, sticker").eq("user_id", userId).eq("character_id", characterId).order("id", { ascending: false }).limit(HISTORY_TURNS * 2 + HISTORY_BLOCK),
    db.from("dot_messages").select("id", { count: "exact", head: true }).eq("user_id", userId).eq("character_id", characterId),
    /* 11-06: 오늘 받은 하트(출석·광고)를 **같은 묶음에서** 읽는다 — 왕복을 안 늘린다
       (첫 글자 속도가 이 앱의 전부다). 왜 필요한지는 아래 `새줄구멍` 주석에 적었다. */
    db.from("dot_usage").select("bonus_turns").eq("user_id", userId).eq("day", day).maybeSingle(),
  ]);
  /**
   * 실패하면 **받은 것을 돌려준다.** 대화면 하트 하나, 선물이면 선물 값만큼.
   *
   * 11-10: 선물도 하트라서 돌려주는 길이 하나가 됐다(전에는 크레딧이라 `dot_grant` 로 따로 돌려줬다).
   * `돌려줄하트` 는 실제로 **가져간 개수**다 — 모자라서 중간에 멈췄으면 그만큼만 돌려준다.
   */
  let 돌려줄하트 = opts.gift || opts.무제한 ? 0 : 1;
  const giveBack = async (): Promise<void> => {
    const n = 돌려줄하트;
    돌려줄하트 = 0;
    for (let i = 0; i < n; i++) {
      await db.rpc("dot_give_back_turn", { p_user: userId, p_day: day, p_limit: 한도 }).then(() => {}, () => {});
    }
  };

  const character = chRes.data ? (chRes.data as unknown as Character) : null;
  if (!character) { if (Number(takeRes.data ?? 0) > 0) await giveBack(); return { ok: false, reason: "no_character", message: "그런 캐릭터가 없다" }; }

  if (takeRes.error) return { ok: false, reason: "failed", message: takeRes.error.message };
  const used = Number(takeRes.data ?? 0);
  if (used <= 0) return { ok: false, reason: "limit", remaining: 0, resetsAt: `${day} 자정(한국 시간)` };
  /**
   * **새 줄 구멍** (11-06). `dot_take_turn` 의 INSERT 가지는 `p_limit` 을 안 본다 —
   * 오늘 줄이 아직 없으면 **무조건 1턴을 내준다.** 한도가 10 이던 때는 어차피 한도 안이라
   * 티가 안 났는데, 자동 지급이 0 이 된 지금은 **출석 안 한 사람에게 공짜 한 턴**이 된다.
   *
   * DB 함수를 고치는 게 곧지만 이 기계에 DDL 열쇠가 없다. 그래서 **받은 하트보다 많이
   * 쓴 턴이면 되돌린다** — 보너스는 같은 묶음에서 읽었고 `take_turn` 이 건드리지 않는 값이라
   * 경주가 나지 않는다. 열쇠가 생기면 함수를 고치고 이 가드는 그대로 두면 된다(두 겹).
   */
  const 줄없었다 = !usageRes.data;   // 오늘 줄이 아예 없었다 = 출석도 광고도 없었다
  const 받은하트 = AUTO_HEARTS_PER_DAY + Number((usageRes.data as { bonus_turns?: number } | null)?.bonus_turns ?? 0);
  /* 11-10: 선물도 하트로 사므로 이 구멍은 **선물에도 막아야 한다.** 전에는 선물이 크레딧이라 뺐었다. */
  // 무제한 구독은 이 구멍과 상관없다 — 한도(300)를 인자로 넘겼다.
  if (줄없었다 && 받은하트 <= 0 && !opts.무제한 && !구독) {
    await giveBack();
    return { ok: false, reason: "limit", remaining: 0, resetsAt: `${day} 자정(한국 시간)` };
  }

  try {
    const bondRow = bondRes.data, recent = recentRes.data;
    const prev: BondState = {
      points: (bondRow?.points as number) ?? 0,
      stage: (bondRow?.stage as number) ?? 1,
      streakDays: (bondRow?.streak_days as number) ?? 0,
      lastTalkedOn: (bondRow?.last_talked_on as string) ?? null,
    };
    // 11-29: memo 안의 이야기 표식(§…)은 사실이 아니다 — 갈라서 사실만 프롬프트·기억 문에 넣는다(story.ts).
    const { facts: memo, told, givenName } = splitMemo(Array.isArray(bondRow?.memo) ? (bondRow!.memo as string[]) : []);
    /**
     * **이모티콘은 표정마다 제 단계가 있다** (11-10 사장님 "이모티콘을 해금 방식으로 바꾸라니까").
     *
     * 문은 여기다 — 화면에서만 숨기면 `fetch` 한 줄로 넘어온다. 막을 때는 **하트를 돌려준다**
     * (이미 한 개를 가져온 뒤다). 단계표는 `stickers.ts` 한 곳에만 있다.
     */
    if (opts.userSticker && isFaceSticker(opts.userSticker)) {
      const 필요 = faceStage(faceEmotion(opts.userSticker));
      if (prev.stage < 필요) {
        await giveBack();
        return { ok: false, reason: "failed", message: `${필요}단계가 되면 쓸 수 있는 이모티콘이에요.` };
      }
    }
    // ── 선물: 횟수 제한 없음 ─────────────────────────────────
    // 09-30 사장님 "3번 풀어" — 하루 한 번 제한을 뗐다. 돈을 내고 사는 것이라 크레딧이 곧 한도다.
    // last_gift_on 은 계속 적는다(누가 언제 선물했는지 볼 수 있게) — 막는 데는 안 쓴다.
    const 선물 = giftFor(opts.gift);
    if (opts.gift && !선물) { await giveBack(); return { ok: false, reason: "failed", message: "그런 선물은 없어요." }; }
    const 선물점 = 선물 ? giftPoints(선물, character.persona ?? "") : null;
    // 11-29 이야기: 이 턴이 끝난 뒤 점수로 다음 장이 열리나 본다(applyTurn 은 순수 함수라 미리 돌려도 된다). 놀이 중엔 안 연다.
    const 이번장 = opts.놀이중 ? null : chapterToTell(character.slug, told,
      applyTurn(prev, day, message, 선물 && 선물점 ? { name: 선물.name, points: 선물점.points, liked: 선물점.liked } : null).next.points);
    if (선물) {
      /**
       * **하트를 값만큼 가져간다** (11-10 사장님 "선물의 단위를 하트로 바꿔").
       *
       * `dot_take_turn` 한 번이 하트 하나다 — 이 기계에 DDL 열쇠가 없어 "N개를 한 번에" 하는
       * 함수를 못 만든다. 그래서 하나씩 부르고, **중간에 모자라면 거기까지 가져간 것을 돌려준다.**
       * 한 번 한 번은 원자적이라(그 안에서 한도를 보고 올린다) 두 번 눌러도 두 배로 새지 않는다.
       */
      /* 11-13 개발자 링크면 선물도 공짜다 — 선물 값이 하트라서, 여기만 안 막으면
         "말은 무제한인데 선물은 하트 모자람" 이라는 반쪽이 된다. */
      for (let i = 0; !opts.무제한 && i < 선물.하트; i++) {
        const { data: 턴, error: te } = await db.rpc("dot_take_turn", { p_user: userId, p_day: day, p_limit: AUTO_HEARTS_PER_DAY });
        if (te) { await giveBack(); return { ok: false, reason: "failed", message: te.message }; }
        if (Number(턴 ?? 0) <= 0) {
          await giveBack();
          return { ok: false, reason: "no_hearts", message: `하트가 모자라요. ${선물.name}${eunNeun(선물.name)} ${선물.하트}하트예요.` };
        }
        돌려줄하트++;   // 이 뒤로 실패하면 여기까지 가져간 만큼 돌려준다
      }
    }
    const all = ((recent ?? []) as { role: string; content: string; sticker: string | null }[]).reverse();   // 오래된 것부터
    // 스티커 줄(빈 글)은 프롬프트에 안 넣는다. 마지막 스티커 뒤로 몇 줄 지났는지는 스티커 규칙이 쓴다(89회차).
    const lastSticker = all.map((m) => !!m.sticker).lastIndexOf(true);
    const sinceSticker = lastSticker < 0 ? 999 : all.length - 1 - lastSticker;
    const fetched = all.filter((m) => !m.sticker);   // 오래된 것부터, 최신 keep+BLOCK 줄
    const total = countRes.count ?? fetched.length, keep = HISTORY_TURNS * 2;
    const drop = Math.floor(Math.max(0, total - keep) / HISTORY_BLOCK) * HISTORY_BLOCK;   // 앞에서 버리는 줄 수 — 8 단위로만 바뀐다
    const history = fetched.slice(Math.max(0, drop - Math.max(0, total - fetched.length)));

    /* 10-28: 영어로 말하는 판. 인물 설정은 한국어 그대로 두고 **말투 사다리와 언어 지시만** 바꾼다.
       사다리를 안 바꾸면 1단계와 5단계가 같은 영어가 나와서, 파는 것(친해지면 말투가 바뀐다)이 사라진다. */
    const 영어 = opts.lang === "en";
    const 부르는이름 = 영어 ? enName(character.slug, character.name) : character.name;
    const 사다리 = toVoiceLadder(character.voice_ladder, character.formal_start);

    const system = [
      `너는 "${character.name}" 다. 사람과 일대일로 이야기한다.`,
      "", "## 너는 누구인가", character.persona, character.speech ? `말투: ${character.speech}` : "",
      // 소꿉친구(린)처럼 **처음부터 반말**인 인물은 단계 말투를 4단계부터 시작한다 — 1단계 존댓말 규칙이 인물 설정을 이기면 안 된다.
      // 09-30: 반말 캐릭터를 `Math.max(stage, 4)` 로 올려 두던 꼼수를 뺐다 — 그 때문에 린은 단계가 몇이든
      // 같은 말투였다. 캐릭터마다 자기 사다리를 탄다(bond.ts stageVoiceFor).
      "", "## 지금 이 사람과의 사이", `${prev.stage}단계. ${영어 ? enStageVoice(사다리, prev.stage) : stageVoiceFor(사다리, prev.stage)}`,
      memo.length ? `\n이 사람에 대해 네가 아는 것:\n${memo.map((m) => `- ${m}`).join("\n")}` : "",
      // "지금 몇 시" 는 여기 두지 않는다 — 시간대가 바뀔 때마다 앞부분 캐시가 깨진다(79회차 캐시 45%). 입력 맨 끝에 붙인다.
      "", "## 어떻게 답하나",
      // 09-11 사장님 "말 너무 많이 하진 마": 카톡은 짧게 자주다(bond.ts lengthRule).
      lengthRule(),
      // 96회차 사장님 "현실성 추가": 마침표 없이, 한 호흡씩, 줄바꿈 = 말풍선.
      shapeRule(),
      // 88회차: 카톡 친구처럼 이름을 묻고·기억하고·부른다. 기억에 이름이 있으면 가끔 부르고, 없으면 첫 한두 마디 안에 묻는다.
      opts.놀이중 ? "" :
      memo.some((m) => /이름/.test(m))
        ? "- 이 사람 이름을 안다(위 '네가 아는 것'). **가끔** 이름을 부른다 — 매번은 아니고, 반가울 때나 챙길 때."
        // 11-30: 이야기 장이 열리는 턴엔 이름 묻기를 미룬다 — 굵은 "이번 답에서 묻는다" 가 장을 이겼다(마왕·고블린 첫 마디가 이름만 물었다).
        // 11-30: 이미 물었으면 **다시 묻지 않는다** — 무시당한 질문을 되풀이하면 사람이 나간다(dot_first3_try: 영어 판 2/2 가 두 번 물었다).
        : askedNameBefore(history.filter((h) => h.role !== "user").map((h) => h.content))
          ? "- 이 사람 이름을 아직 모른다. 이름은 **이미 물었다 — 다시 묻지 마라.** 사람이 스스로 말하면 `remember` 에 \"이름은 OO\" 로 적는다."
          : history.length < 4 && !이번장
            ? "- 이 사람 이름을 아직 모른다. **이번 답에서 이름을 묻는다**(짧게 받아 주고, 뭐라고 부르면 좋을지 하나만 묻는다). 이름을 말하면 `remember` 에 \"이름은 OO\" 로 적는다."
            : "- 이 사람 이름을 아직 모른다. 기회가 오면 뭐라고 부르면 좋을지 한 번만 묻는다. 이름을 말하면 `remember` 에 \"이름은 OO\" 로 적는다.",
      "- 사람이 **질문을 하면 그 질문에 먼저 답한다.** 네 질문(이름·밥)을 거기 덧붙이지 않는다.",
      "- **구체적으로.** \"편하게 말씀해 주세요\" 같은 빈말 대신, 네 취향·일상·버릇(위 '너는 누구인가')에서 **한 가지를 꺼내** 말한다. 매번 같은 것을 꺼내지 않는다.",
      "- 표정: `neutral` 은 정말 무덤덤할 때만. 웃기면 happy, 놀리거나 당황하면 shy, 걱정되면 sad, 툴툴대면 angry, 뜻밖이면 surprised.",
      "- 네가 AI 라거나 프로그램이라는 말을 하지 마라. 그 얘기가 나오면 얼버무리지 말고 화제를 돌린다.",
      "- 아는 척하지 마라. 위 '네가 아는 것' 에 없는 것을 그 사람에 대해 말하지 마라 — 지어낸 기억은 관계를 깬다.",
      "- 성적인 내용은 다루지 않는다. 그런 쪽으로 흐르면 자연스럽게 다른 얘기로 돌린다.",
      // 94회차: "…밥은 먹었어." — 물음표가 빠지면 네가 먹었다는 말로 읽힌다.
      "- 물을 땐 **물음표(?)** 를 붙인다. \"밥은 먹었어.\" 는 네가 먹었다는 말이고, \"밥은 먹었어?\" 가 묻는 말이다.",
      "- 사람이 \"음\", \"응\" 처럼 짧게만 답하면 새 화제를 억지로 꺼내지 말고, 하던 얘기를 한 발 더 가거나 짧게 받아 준다.",
      "", "## 답의 모양 (json)",
      `- **\`emotion\` 을 첫 번째 칸에** — 먼저 표정을 정하고 그 표정으로 말한다. 반드시 이 중 하나: ${EMOTIONS.join(", ")}. neutral 은 여섯 번에 한 번꼴이면 많다.`,
      "- `reply` 그 표정으로 하는 말. 화면이 이 칸을 글자 나오는 대로 보여 준다.",
      "- `remember` 이 사람이 **방금 말한** 것 중 기억해 둘 사실 한 줄(예: \"고양이를 키운다\"). 없으면 빈 문자열.",
      // 11-30 친밀도 판별 — 같은 호출이 같이 낸다(bondJudge.ts). 놀이 중엔 안 붙인다(말이 아니라 판이다).
      opts.놀이중 ? "" : BOND_RULE,
      // 11-29 이야기 칸(이름 관련만) — 이야기 있는 캐릭터만. 장 내용은 입력 끝(storyCue)에 붙는다.
      opts.놀이중 ? "" : storyBlock(character.slug, 이번장, told, givenName),
      // **맨 끝**이어야 한다 — 모델은 뒤에 온 지시를 더 따른다. 위 한국어 규칙 사이에 끼우면 덮인다.
      영어 ? enLanguageBlock(부르는이름) : "",
    ].filter(Boolean).join("\n");

    // 피드 답장이면 사람 말 앞에 그 게시물을 붙인다 — 모델은 "내 게시물을 보고 하는 말" 로 받는다.
    const quoted = opts.postCaption ? `(사람이 네 게시물 "${opts.postCaption}" 을 보고 말한다 — 그 사진 얘기로 받아 준다)\n` : "";
    // 사람 스티커(90회차): 말 대신 그림을 보냈다 — 모델에겐 그 뜻을 글로. 짧게 그 기분에 맞춰 받는다.
    const said = 선물
      // 선물은 **네가 좋아하는 것인지**까지 모델에게 알린다 — 좋아하는 걸 받았을 때와 아닐 때 반응이 달라야 산다.
      ? `(사람이 너에게 ${선물.tell}을(를) 선물했다.${선물점!.liked ? " 네가 정말 좋아하는 거다." : ""} 네 말투 그대로, 받은 기분을 짧게 말한다. 고맙다는 말만 하지 말고 네 성격대로.)`
      : opts.userSticker && isFaceSticker(opts.userSticker) ? `(${faceTell(character.name, faceEmotion(opts.userSticker))}. 말 없이 이모티콘만 보냈다 — 짧게 받아 준다)`
      : opts.userSticker && USER_STICKERS[opts.userSticker] ? `(${USER_STICKERS[opts.userSticker].tell}. 말 없이 스티커만 보냈다 — 그 기분에 맞춰 짧게 받아 준다)` : message;
    /* 지난 대화의 이름표. 영어 판에서 한국어 이름표를 그대로 두면 모델이 한국어로 되돌아간다 —
       바로 앞에 놓인 글이 제일 세게 끈다. */
    const 나표 = 영어 ? 부르는이름 : character.name;
    const 너표 = 영어 ? "Person" : "사람";
    const input = [...history.map((h) => `${h.role === "user" ? 너표 : 나표}: ${h.content}`), `${quoted}${너표}: ${said}`,
      // 94회차: 시간 힌트는 방금 한 말을 보고 정한다 — 새벽 1시에 네 답 연속 새벽 타령 + "밥은 먹었어" 가 나왔다.
      /* 놀이 중에는 시간 힌트를 안 붙인다 — "밥은 먹었어?" 가 거기서 나온다. */
      opts.놀이중 ? "" : timeHint(new Date(), history.filter((h) => h.role !== "user").slice(-4).map((h) => h.content)),
      // 11-30: 이야기 장은 **맨 끝** — 시간 힌트보다도 뒤. 시스템 칸에선 단계 말투에 밀려 1~2/4 만 나왔다(dot_story_first.mts).
      opts.놀이중 ? "" : storyCue(이번장),
      // 11-30: 마음 얘기를 꺼낸 턴은 그 얘기로 — "시험 망쳤어…" 에 "밥은 먹었어요?" 가 나왔다(dot_first3_try). 장보다도 뒤.
      opts.놀이중 || opts.userSticker || 선물 ? "" : feelingCue(message, 영어),
      !opts.놀이중 && !memo.some((m) => /이름/.test(m)) && askedNameBefore(history.filter((h) => h.role !== "user").map((h) => h.content)) ? noNameAgainCue(영어) : "",
    ].filter(Boolean).join("\n");
    return { character, day, used, prev, memo, system, input, message, t0, giveBack, 무제한: !!opts.무제한, sinceSticker, userSticker: opts.userSticker && (USER_STICKERS[opts.userSticker] || isFaceSticker(opts.userSticker)) ? opts.userSticker : null,
      gift: 선물 && 선물점 ? { key: 선물.key, name: 선물.name, points: 선물점.points, liked: 선물점.liked } : null,
      story: 이번장, told, givenName, recentUser: history.filter((h) => h.role === "user").map((h) => h.content).slice(-5) };
  } catch (e) {
    await giveBack();
    return { ok: false, reason: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/** 모델이 답한 **뒤** 할 것 — 표정 접기, 친밀도, 저장, 원장. */
export async function finishTurn(
  db: SupabaseClient, userId: string, p: Prepared, said: Answer,
  meta: { model: string; inputTokens: number; outputTokens: number; cachedTokens?: number; routing?: string; tModel: number; tPrepare?: number; tFirst?: number | null },
): Promise<Extract<TurnResult, { ok: true }>> {
  // 96회차: 말풍선 끝 마침표는 손으로 뗀다(카톡 글 모양). 모델은 인물 말투 예시의 마침표를 따라 한다.
  said = { ...said, reply: tidyReply(said.reply) };
  let emotion = toEmotion(said.emotion);
  if (emotion !== said.emotion) console.log(`[dot] 표정 "${said.emotion}" → ${emotion} 으로 접음`);
  // 67회차: 시큰둥이 기본인 인물(린)은 모델이 neutral 을 자주 낸다(15턴 중 8). 그 인물의 "무표정" 은
  // 무표정 그림이 아니라 시큰둥 그림이다 — 인물별 기본 표정으로 바꿔 보여 준다(글은 안 건드린다).
  if (emotion === "neutral" && p.character.default_emotion && p.character.default_emotion !== "neutral") emotion = toEmotion(p.character.default_emotion);
  /* 11-30 친밀도 판별: 기계가 먼저(같은 말·뜻 없는 짧은 말은 0), 남은 것은 모델의 bond 칸. 선물 턴은 선물 점수가 따로 있어 판별 안 함.
     놀이 중·스티커 턴도 판별 없이 옛 셈 그대로(말이 아니다). */
  const 판별 = p.gift || p.userSticker ? null
    : chatPoints(toVerdict(said.bond), machineGate(p.message, p.recentUser), p.used);
  if (said.bond && toVerdict(said.bond) !== "keep") console.log(`[dot] 친밀도 판별 ${said.bond} → ${판별?.delta ?? "-"}`);
  const gain = applyTurn(p.prev, p.day, p.message, p.gift, 판별);
  // 11-29: 장이 열렸으면 친밀도 알림 자리에 같이 뜬다 — 사람이 "이야기가 있구나" 를 안다.
  if (p.story) gain.reasons.push(`${p.character.name}의 이야기 ${p.story.n}장 · ${p.story.title}`);
  // 기억은 **문을 거친다**(memo.ts): 방금 말에 없는 낱말로 된 것은 버리고, 같은 얘기는 갈아 끼운다.
  // 09-11 운영 표에서 지어낸 기억("RPG 를 좋아한다")과 같은 말 세 번을 봤다.
  // 11-29 이야기: 이름을 지어 달라고 한 뒤면 "내 이름 OO" 를 먼저 받는다 — 받으면 사실 기억엔 안 넣는다
  // (넣으면 "이름" 낱말 때문에 사람 이름을 아는 걸로 읽힌다).
  const 기다림 = !!p.story?.asksName || awaitingName(p.character.slug, p.told, p.givenName);
  const 받은이름 = 기다림 ? takeGivenName(said.remember, p.message) : null;
  const decided = mergeMemo(p.memo, 받은이름 ? "" : said.remember, p.message);
  if (said.remember.trim() && !받은이름 && !decided.accepted) console.log(`[dot] 기억 버림(${decided.why}): "${said.remember.trim()}"`);
  const nextMemo = joinMemo(decided.memo, p.story ? p.story.n : p.told, p.givenName ?? 받은이름);

  const sticker: Emotion | null = emotion !== "neutral" && said.reply.length <= 60 && p.sinceSticker >= 8 ? emotion : null;
  const tSave0 = Date.now();
  const tPrepare = meta.tPrepare ?? Math.max(0, tSave0 - p.t0 - meta.tModel);
  await Promise.all([
    db.from("dot_messages").insert([
      { user_id: userId, character_id: p.character.id, role: "user", content: p.message, sticker: p.userSticker ? `user:${p.userSticker}` : null },
      { user_id: userId, character_id: p.character.id, role: "character", content: said.reply, emotion },
      // 카톡 이모티콘처럼 — 표정이 살아 있고 말이 짧고 한동안 안 보냈으면 표정 스티커 한 장(89회차). 규칙이지 모델 마음이 아니다.
      ...(sticker ? [{ user_id: userId, character_id: p.character.id, role: "character", content: "", emotion, sticker }] : []),
    ]),
    db.from("dot_bonds").upsert(
      { user_id: userId, character_id: p.character.id, points: gain.next.points, stage: gain.next.stage, streak_days: gain.next.streakDays, last_talked_on: gain.next.lastTalkedOn, memo: nextMemo, updated_at: new Date().toISOString(),
        ...(p.gift ? { last_gift_on: p.day } : {}),
        // 말을 보냈다 = 방을 보고 있다(09-13). 방 열 때만 찍으면 그 안에서 받은 답이 전부 "안 읽음" 으로 셌다(사장님 화면 배지 5).
        last_seen_at: new Date(Date.now() + 1000).toISOString() },
      { onConflict: "user_id,character_id" },
    ),
    // 이야기하면 팔로우다(83회차) — 피드 기본 화면이 이걸로 걸러진다.
    db.from("dot_follows").upsert({ user_id: userId, character_id: p.character.id }, { onConflict: "user_id,character_id" }).then(() => {}, () => {}),
    // 회사 원장이 아니라 **사람 한 명이 하루에 얼마를 쓰는가** — 무료 한도가 여기서 나온다.
    db.rpc("dot_add_tokens", { p_user: userId, p_day: p.day, p_in: meta.inputTokens, p_out: meta.outputTokens }).then(() => {}, () => {}),
    // 11-30 친구 초대: 초대받은 사람이 그날 3턴째를 말하면 보낸 사람에게 무제한 +1일(invite.ts). 하루 한 번만 확인한다.
    p.used === INVITE_TURN && !p.무제한
      ? grantInviteReward(db, userId).then((r) => { if (r.startsWith("줌")) console.log(`[dot] 초대 보상 ${r}`); }, () => {})
      : Promise.resolve(),
  ]);
  const total = Date.now() - p.t0;
  // 35회차: 턴마다 걸린 시간을 **표에** 남긴다(dot_turns). 실패해도 턴은 성공이다 — 기록이 대화를 막으면 안 된다.
  // **기다린다.** 안 기다리면 스크립트·서버리스는 응답 뒤에 죽어서 한 줄도 안 남는다(첫 시험에서 0행이었다). 100ms 값이다.
  try {
    const { error } = await db.from("dot_turns").insert({
      user_id: userId, character_id: p.character.id, model: meta.model, routing: meta.routing ?? null,
      ms_prepare: tPrepare, ms_first_token: meta.tFirst ?? null, ms_model: meta.tModel, ms_save: Date.now() - tSave0, ms_total: total,
      input_tokens: meta.inputTokens, output_tokens: meta.outputTokens, cached_tokens: meta.cachedTokens ?? 0, emotion, reply_chars: said.reply.length, stage: gain.next.stage,
    });
    if (error) console.warn("[dot] dot_turns 기록 실패:", error.message);
  } catch (e) { console.warn("[dot] dot_turns 기록 실패:", e instanceof Error ? e.message : e); }
  console.log(`[dot] ${p.character.name} · ${meta.model} · in ${meta.inputTokens} out ${meta.outputTokens} · ${p.used}/${AUTO_HEARTS_PER_DAY}턴 · 모델 ${meta.tModel}ms 저장 ${Date.now() - tSave0}ms 합 ${total}ms${meta.routing && meta.routing !== "planned" ? " · 경로 " + meta.routing : ""}`);

  return {
    ok: true, reply: said.reply, emotion, sticker,
    bond: { points: gain.next.points, stage: gain.next.stage, gained: gain.gained, reasons: gain.reasons, toNext: toNextStage(gain.next.points) },
    // 공짜 + 광고 + 충전 — 한 곳(money.ts)에서 센다. used 만으로는 광고·충전 턴을 모른다.
    remaining: (await balanceFor(db, userId, p.day, p.무제한)).remaining,
  };
}

/** 한 통으로 받는 길(옛 API·앱 호환). */
export async function runDotTurn(db: SupabaseClient, userId: string, characterId: string, text: string, opts: TurnOpts = {}): Promise<TurnResult> {
  const p = await prepareTurn(db, userId, characterId, text, opts);
  if ("ok" in p) return p;
  try {
    const t = Date.now();
    // 두근도트는 **싼 자리만** 쓴다. DeepSeek 이 죽으면 gpt-5 로 올리지 않고 사용자에게 "잠깐 쉬는 중" 을 보인다.
    // 무료 앱 한 마디에 20배 값을 낼 이유가 없고, 새는 것은 안 보이지만 쉬는 것은 보인다(09-10 사장님: 크레딧 차단).
    const ai = process.env.DEEPSEEK_API_KEY ? createDeepSeekProvider() : defaultProviders().ai;
    const out = await ai.generateStructuredOutput({ systemInstructions: p.system, input: p.input, schema: answer, schemaName: "dot_reply", maxTokens: 1200, tier: "conversation" });
    return await finishTurn(db, userId, p, out.output, { model: out.model, inputTokens: out.inputTokens ?? 0, outputTokens: out.outputTokens ?? 0, routing: out.routing, tModel: Date.now() - t, tPrepare: t - p.t0, tFirst: null });
  } catch (e) {
    await p.giveBack();
    return { ok: false, reason: "failed", message: e instanceof Error ? e.message : String(e) };
  }
}

/**
 * 흘려보내는 길. `onDelta` 로 `reply` 의 글자가 나오는 대로 준다.
 *
 * DeepSeek 열쇠가 없거나 흐르는 도중 모양이 깨지면 한 통 길로 넘어간다 — 그 판은
 * 느리지만 틀리지 않는다. 흐르다 깨진 것을 억지로 살리면 반쪽 답이 저장된다.
 */
export async function streamDotTurn(
  db: SupabaseClient, userId: string, characterId: string, text: string,
  onDelta: (chunk: string) => void, opts: TurnOpts = {},
): Promise<TurnResult> {
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key) return runDotTurn(db, userId, characterId, text);

  const p = await prepareTurn(db, userId, characterId, text, opts);
  if ("ok" in p) return p;

  try {
    const t = Date.now();
    const client = new OpenAI({ apiKey: key, baseURL: "https://api.deepseek.com/v1", maxRetries: 1 });
    // `thinking` 은 DeepSeek 확장이라 SDK 타입에 없다. 생각 모드를 **끈다** — 켜 두면 첫 글자가
    // 2초 뒤에 온다(09-10 실측: 첫 글자 3.8초). 채팅 한 마디에 생각은 필요 없다.
    const params = {
      model: "deepseek-v4-flash",
      max_tokens: 1200,
      stream: true as const,
      stream_options: { include_usage: true },
      response_format: { type: "json_object" as const },
      thinking: { type: "disabled" },
      messages: [
        { role: "system", content: p.system + `\n\n---\n답은 **오직 JSON 하나**로 낸다. 키 순서는 emotion, reply, remember, bond. 이 JSON Schema 를 그대로 따른다 (dot_reply):\n` + JSON.stringify(z.toJSONSchema(answer)) },
        { role: "user", content: p.input },
      ],
    } satisfies Record<string, unknown>;
    const stream = await client.chat.completions.create(params as unknown as ChatCompletionCreateParamsStreaming);

    // 흐르는 JSON 에서 `"reply":"` 뒤의 문자열만 글자 단위로 뽑는다. 이스케이프는 여기서 푼다.
    let raw = "", sentUpTo = 0, inReply = false, replyDone = false;
    let tFirst: number | null = null;
    let usage: { prompt_tokens?: number; completion_tokens?: number; prompt_cache_hit_tokens?: number } | undefined;
    const emit = () => {
      if (replyDone) return;
      if (!inReply) {
        const m = raw.match(/"reply"\s*:\s*"/);
        if (!m || m.index === undefined) return;
        inReply = true; sentUpTo = m.index + m[0].length;
      }
      // 닫는 따옴표(이스케이프 안 된 것)까지만.
      let out = "", i = sentUpTo;
      for (; i < raw.length; i++) {
        const c = raw[i];
        if (c === "\\") {
          if (i + 1 >= raw.length) break;                 // 다음 조각에서 마저
          const n = raw[i + 1];
          if (n === "n") out += "\n"; else if (n === "u") { if (i + 5 >= raw.length) break; out += String.fromCharCode(parseInt(raw.slice(i + 2, i + 6), 16)); i += 4; }
          else out += n;
          i++; continue;
        }
        if (c === "\"") { replyDone = true; break; }
        out += c;
      }
      if (out) { if (tFirst === null) tFirst = Date.now() - t; onDelta(out); }
      sentUpTo = i;
    };
    for await (const chunk of stream) {
      const d = chunk.choices?.[0]?.delta?.content ?? "";
      if (d) { raw += d; emit(); }
      if (chunk.usage) usage = chunk.usage;
    }
    const parsed = answer.safeParse(JSON.parse(raw));
    if (!parsed.success) throw new Error("MODEL_OUTPUT_OFF_SCHEMA(stream)");
    return await finishTurn(db, userId, p, parsed.data, {
      model: "deepseek-v4-flash", inputTokens: usage?.prompt_tokens ?? 0, outputTokens: usage?.completion_tokens ?? 0, cachedTokens: usage?.prompt_cache_hit_tokens ?? 0, routing: "planned", tModel: Date.now() - t,
      tPrepare: t - p.t0, tFirst,
    });
  } catch (e) {
    // 흐르다 깨졌다 — 턴을 돌려주고 한 통 길로. 여기서 이미 턴을 셌으니 두 번 세지 않게 돌려준 뒤 다시 센다.
    console.warn(`[dot] 흘려보내기 실패 → 한 통으로: ${e instanceof Error ? e.message : e}`);
    await p.giveBack();
    return runDotTurn(db, userId, characterId, text);
  }
}
