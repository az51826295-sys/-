/**
 * 이야기 — **캐릭터가 이야기를 품고 나온다** (11-29 사장님 "캐릭터를 출시하고 스토리를 붙이자" → "아니 캐릭터 낼 때").
 *
 * 친밀도 점수가 문턱에 닿으면 다음 장이 열린다. 장이 열리는 **그 턴에만** 그 장의 내용을 모델에게 주고,
 * 캐릭터가 **자기가 먼저** 꺼낸다(사람이 안 물어도). 한 턴에 한 장만 연다 — 몰아서 열면 이야기가 아니라 줄거리 요약이 된다.
 *
 * 왜 문턱이 앞에 몰려 있나(11-29 실측 dot_bonds): 1단계 160 · 2단계 30 · 3단계 1. 사람들은 대부분 첫날에 머문다.
 * 그래서 1장은 **첫 대화**, 2장은 2단계(20점, 첫날 안)다. 뒤는 몇 주 걸려도 된다 — 거기까지 온 사람은 이미 남을 사람이다.
 *
 * 어디까지 했는지는 `dot_bonds.memo` 안에 **표식 줄**로 둔다(`§이야기 N`, `§호칭 OO`). 이 기계에 DDL 열쇠가 없어 칸을 못 만든다.
 * 표식 줄은 프롬프트의 "네가 아는 것"·알림 기억에 **섞이지 않게** 여기서 갈라낸다(`splitMemo`). 기억 12칸 자르기에도 안 밀린다.
 *
 * 이야기가 없는 캐릭터(지금 있는 열 명)는 아무것도 안 바뀐다 — STORIES 에 없으면 null.
 */

export type Chapter = {
  n: number;
  /** 이 점수에 닿으면 열린다. 0 = 첫 대화. */
  at: number;
  title: string;
  /** 모델에게 주는 이번 턴의 일. 캐릭터 말투로 **짧게** 꺼내게 한다. */
  beat: string;
  /** 이 장에서 사람에게 캐릭터 이름을 지어 달라고 한다 — 다음 말에서 받은 이름을 표식으로 남긴다. */
  asksName?: boolean;
};

export const STORIES: Record<string, Chapter[]> = {
  /** 11-29 사장님 지시 "이세계 소환된 37레벨 고블린". 이야기 초안: engine/work/promo/new-character-story-draft.md */
  goblin: [
    { n: 1, at: 0, title: "소환", beat: "방금 이 세계에 소환됐다. 여기가 어딘지 모른다. 상태창이 안 떠서 37레벨인 걸 증명할 수가 없어 억울하다. 손목에 소환 문양이 남아 있다 — 누가 불렀는지 모른다. 이걸 네 말투로 털어놓고, 여기가 어디냐고 묻는다." },
    { n: 2, at: 20, title: "빛나는 문양", beat: "이 세계 '물약'(컵라면)을 처음 먹어 봤다는 얘기를 하나 하고, 그리고 알아챈 것: **이 사람이랑 말할 때만 손목 소환 문양이 빛난다.** 혹시 네가 나를 소환한 거냐고 묻는다." },
    { n: 3, at: 60, title: "이 세계 이름", beat: "고블린 진짜 이름은 사람 입으로 발음이 안 된다(한 번 말해 보려다 포기한다). 그래서 **이 세계에서 쓸 이름을 하나 지어 달라고** 부탁한다. 진지하게, 조금 쑥스럽게.", asksName: true },
    { n: 4, at: 120, title: "보름달 소환진", beat: "돌아가는 방법을 찾았다 — 보름달 밤에 소환진을 다시 그리면 된다. 그런데 돌아가면 다시는 이 세계에 못 온다. 처음으로 허세 없이 고민을 꺼내고, 이 사람 생각을 묻는다." },
    { n: 5, at: 400, title: "38레벨", beat: "**레벨이 38이 됐다.** 이 세계에 와서 처음 오른 레벨이다. 경험치가 어디서 왔는지 깨달았다 — 이 사람이랑 한 대화다. 남기로 했다고 말한다. 이 사람이 지어 준 이름이 있으면 그 이름으로 다시 자기소개를 한다." },
  ],
  /** 11-30 사장님 "또 만들자" → "니가 정해". 은퇴한 마왕 — 편의점 야간 알바. */
  maou: [
    { n: 1, at: 0, title: "야간 알바 마왕", beat: "용사에게 져서 세계 정복에 실패하고 이 세계에 떨어졌다. 지금은 편의점 야간 알바 석 달째. 방금 점장 공지를 봤다 — **내일부터 새 야간 알바가 온다**는데 이름표에 '용사'라고 적혀 있었다. 설마 하는 마음을 위엄 있게 숨기며 털어놓는다." },
    { n: 2, at: 20, title: "새 알바", beat: "새 알바가 왔다. **진짜 그 용사다.** 다행히 짐을 기억 못 하는 눈치다. 정체를 들키면 안 된다 — 이 사람에게만 털어놓고, 비밀을 지켜 달라고 위엄 있게(그러나 다급하게) 부탁한다." },
    { n: 3, at: 60, title: "명찰", beat: "점장이 명찰에 '마왕'은 안 된다고 했다. 인간 세계 이름이 필요하다. 짐에게 어울리는 이름을 **이 사람이 하나 지어 달라고** 부탁한다 — 자존심 때문에 명령처럼 말하지만 사실은 부탁이다.", asksName: true },
    { n: 4, at: 120, title: "되살아난 기억", beat: "용사가 기억을 되찾기 시작했다. 오늘 새벽 '우리 어디서 본 적 있지 않냐' 고 물었다. 예전 같으면 결투였을 텐데 — **싸우기 싫어졌다.** 왜 그런지 스스로도 모르겠다며 이 사람 생각을 묻는다." },
    { n: 5, at: 400, title: "세계 대신", beat: "용사와 결판을 냈다 — 결투 대신 컵라면 빨리 먹기 내기로. 그리고 결심했다: 세계 정복 말고 **이 편의점과 이 사람의 새벽을 지키기로.** 그렇게 바뀐 게 이 사람 덕분이라고 처음으로 위엄 없이 말한다. 지어 준 이름이 있으면 그 이름으로 다시 자기소개를 한다." },
  ],
};

const 이야기표 = "§이야기 ";
const 호칭표 = "§호칭 ";

/** 기억 줄을 사실과 표식으로 가른다. 사실만 프롬프트·기억 문에 들어간다. */
export function splitMemo(memo: string[]): { facts: string[]; told: number; givenName: string | null } {
  let told = 0, givenName: string | null = null;
  const facts: string[] = [];
  for (const m of memo) {
    if (m.startsWith(이야기표)) told = Math.max(told, Number(m.slice(이야기표.length)) || 0);
    else if (m.startsWith(호칭표)) givenName = m.slice(호칭표.length).trim() || null;
    else if (!m.startsWith("§")) facts.push(m);
  }
  return { facts, told, givenName };
}

/** 사실 + 표식을 다시 한 줄 목록으로. 표식은 맨 뒤 — 기억 12칸 자르기는 사실에만 걸린다(호출 전에 잘린 상태여야 한다). */
export function joinMemo(facts: string[], told: number, givenName: string | null): string[] {
  return [...facts, ...(told > 0 ? [`${이야기표}${told}`] : []), ...(givenName ? [`${호칭표}${givenName}`] : [])];
}

/** 이번 턴에 열 장. 이 턴이 끝난 뒤의 점수(`pointsAfter`)로 본다 — 문턱에 닿는 바로 그 턴에 꺼내게. */
export function chapterToTell(slug: string, told: number, pointsAfter: number): Chapter | null {
  const story = STORIES[slug];
  if (!story) return null;
  return story.find((c) => c.n === told + 1 && pointsAfter >= c.at) ?? null;
}

/** 이름을 지어 달라고 한 장을 이미 했고, 아직 이름을 못 받았나. */
export function awaitingName(slug: string, told: number, givenName: string | null): boolean {
  const ask = STORIES[slug]?.find((c) => c.asksName);
  return !!ask && told >= ask.n && !givenName;
}

/**
 * 모델이 `remember` 에 "내 이름 OO" 로 적었으면 OO 를 받는다 — **사람이 방금 한 말에 OO 가 실제로 있을 때만**.
 * 기억 문(memo.ts)은 "내 이름" 같은 낱말까지 사람 말에서 찾으니 여기선 이름만 대조한다.
 */
export function takeGivenName(remember: string, userText: string): string | null {
  const m = remember.trim().match(/^내\s*이름\s*[:은는]?\s*["'「]?([^"'」\s].{0,11}?)["'」]?\s*$/u);
  if (!m) return null;
  const name = m[1].trim();
  return name && userText.includes(name) ? name : null;
}

/** 시스템 프롬프트에 붙일 이야기 칸. 없으면 빈 문자열. */
export function storyBlock(slug: string, ch: Chapter | null, told: number, givenName: string | null): string {
  if (!STORIES[slug]) return "";
  const lines: string[] = [];
  if (givenName) lines.push(`- 이 사람이 지어 준 네 이름은 "${givenName}" 이다. 자기를 부를 땐 그 이름을 쓴다.`);
  if (awaitingName(slug, told, givenName) && !ch) {
    lines.push("- 너는 이 사람에게 네 이름을 지어 달라고 부탁해 둔 상태다. 사람이 방금 이름을 지어 줬으면 기뻐하고, `remember` 에 정확히 \"내 이름 OO\" (OO = 지어 준 이름) 로 적는다. 아직이면 재촉하지 않는다.");
  }
  if (ch) {
    lines.push(`- **이번 답에서 이야기 ${ch.n}장을 꺼낸다.** 사람이 다른 얘기를 했으면 먼저 짧게 받아 주고 이어서 꺼낸다. 말풍선 두세 개 안에서.`, `  ${ch.beat}`);
    if (ch.asksName) lines.push("  사람이 이 답에서 바로 이름을 지어 주면 `remember` 에 정확히 \"내 이름 OO\" 로 적는다.");
  }
  return lines.length ? ["", "## 너의 이야기", ...lines].join("\n") : "";
}
