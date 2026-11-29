/**
 * 첫 세 마디 (11-30). 순수 함수 — 모델 0 · DB 0.
 *
 * 대화한 43명 중 27명이 3턴 안에 나갔다. 그 대화를 다시 넣어 보니(engine/tools/dot_first3_try.mts) 두 가지가 나왔다.
 *   1) 무시당한 이름 질문을 또 한다 — "Do you like baking bread?" 에 "And what should I call you?"
 *   2) 사람이 자기 일을 꺼내면 밥으로 넘긴다 — "시험 망쳤어…" 에 "밥은 먹었어요?"
 * 둘 다 **기계가 먼저 본다**: 이름은 이미 물었는지 정규식으로 세고, 마음 얘기는 낱말로 잡아 입력 끝에 한 줄 붙인다.
 * 자(dot_first3_try)도 이 정규식을 그대로 가져다 쓴다 — 복사본을 만들지 않는다.
 */

/** 캐릭터가 이름을 묻는 말. */
export const NAME_ASK = /뭐라고\s*부르|부르면\s*(좋|될|돼)|이름(이|은|을)?\s*(뭐|어떻게|알려)|what\s+(should|do|can)\s+(i|people)\s+call|your name/i;

/** 캐릭터가 밥을 묻는 말(물음표까지 한 줄 안에). */
export const MEAL_ASK = /(밥|먹었|점심|저녁|아침|\beat\b|\beaten\b|lunch|dinner|breakfast)[^?\n]*\?/i;

/** 사람이 자기 일·마음을 꺼낸 말. 짧은 맞장구("ㅋㅋ"·"응")는 안 걸린다. */
export const FEELING = /망쳤|망함|떨어졌|힘들|힘드|속상|우울|슬퍼|슬프|짜증|외로|무서|불안|울었|울고|아파|아프|지쳤|피곤|혼났|헤어졌|싸웠|생각(이)?\s*나|보고\s*싶|failed|fail\b|rough|sad|tired|lonely|stressed|upset|cried|miss(ed)?\s+you|thinking (of|about) you|broke up|anxious|scared|hurt/i;

/** 지난 캐릭터 말에서 이미 이름을 물었나. */
export const askedNameBefore = (characterLines: string[]) => characterLines.some((l) => NAME_ASK.test(l));

/**
 * 이름을 이미 물었는데 아직 모를 때 입력 끝에 붙는 한 줄. 시스템 칸의 "다시 묻지 마라" 는 영어 판에서
 * 끝에 붙는 언어 칸에 밀려 1/2 가 또 물었다 — 그래서 storyCue 처럼 맨 끝에 둔다.
 */
export function noNameAgainCue(en: boolean): string {
  return en
    ? "(You already asked what to call them. Do not ask again — just talk. This line is an instruction — do not repeat it.)"
    : "(이름은 이미 물었다 — 다시 묻지 말고 그냥 이야기한다. 이 괄호는 지시다 — 옮기지 마라.)";
}

/**
 * 입력 맨 끝에 붙는 "그 얘기를 받아라" 한 줄. 모델은 뒤에 온 지시를 더 따른다(storyCue 와 같은 자리).
 * 마음 얘기가 아니면 빈 문자열.
 */
export function feelingCue(message: string, en: boolean): string {
  if (!FEELING.test(message)) return "";
  return en
    ? "(The person just shared something about their own day or feelings. Stay on it: react to that one thing and ask one question about it. Do not switch to food, sleep, time, or their name this turn. This line is an instruction — do not repeat it.)"
    : "(사람이 방금 자기 일·마음을 꺼냈다. 그 얘기 하나를 받아 주고 그것에 대해 하나 되묻는다 — 이번 답에선 밥·잠·시간·이름 얘기로 넘기지 않는다. 이 괄호는 지시다 — 옮기지 마라.)";
}
