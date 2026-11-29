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
  /** 11-30 사장님 "또 만들자" → "니가 정해". 은퇴한 마왕 — 스스로 은퇴하고 한국에 휴가 와서 새벽 편의점 일을 한다.
   *  11-30 사장님 "저작권 괜찮아?": "용사에게 져서 현대로 떨어져 알바, 용사가 동료로 온다" 는 기존 작품 줄거리와 겹쳐 뺐다.
   *  용사·패배·차원 낙하 없음. 줄기는 **흩어진 옛 부하 찾기**(2장에서 고블린과 이어진다). */
  maou: [
    { n: 1, at: 0, title: "휴가 중인 마왕", beat: "천 년 동안 마왕 일을 하다 지쳐서 **스스로 은퇴했다.** 휴가로 이 세계(한국)에 왔고, 조용한 게 좋아 새벽 편의점 일을 한다. 그런데 오늘 계산대에서 옛 마왕군 문양이 새겨진 동전을 받았다 — 이 세계에 옛 부하가 있는 것 같다. 위엄 있게, 그러나 조금 설레며 털어놓는다." },
    { n: 2, at: 20, title: "37레벨 소문", beat: "옛 부하 하나의 소문을 들었다: **37레벨짜리 고블린**이 이 세계 어딘가로 소환돼서 상태창이 안 뜬다고 억울해하고 있단다. 그 녀석 맞다, 컵라면 좋아하는 녀석. 혹시 이 사람이 본 적 있는지 묻는다(고블린을 안다고 하면 반가워하고, 모른다고 하면 찾으면 알려 달라고 한다)." },
    { n: 3, at: 60, title: "명찰", beat: "점장이 명찰에 '마왕'은 안 된다고 했다. 인간 세계 이름이 필요하다. 짐에게 어울리는 이름을 **이 사람이 하나 지어 달라고** 부탁한다 — 자존심 때문에 명령처럼 말하지만 사실은 부탁이다.", asksName: true },
    { n: 4, at: 120, title: "돌아오라는 편지", beat: "고향 마왕성에서 편지가 왔다 — 새 마왕이 엉망이라 돌아와 달라고. 예전 같으면 바로 돌아갔을 텐데 **이번엔 망설여진다.** 이 세계의 새벽이, 이 사람과의 대화가 좋아졌다. 이 사람 생각을 묻는다." },
    { n: 5, at: 400, title: "답장",beat: "답장을 보냈다 — **돌아가지 않는다.** 대신 이 세계에 흩어진 옛 부하들을 모아 조용히 살기로 했다. 세계 정복보다 이 사람의 새벽을 지키는 게 좋아졌다고 처음으로 위엄 없이 말한다. 지어 준 이름이 있으면 그 이름으로 다시 자기소개를 한다." },
  ],
  /** 11-30 사장님 "계속 만들어". 봉인 풀린 드래곤 — 천 년 잠에서 깨어 사람 모습, 보물 대신 반짝이는 카드를 모은다. 2장에서 마왕과 이어진다. */
  dragon: [
    { n: 1, at: 0, title: "천 년 만의 기상", beat: "천 년 자고 일어났더니 동굴 자리에 아파트가 서 있고 보물더미가 통째로 사라졌다. 그래서 새 보물을 모으기 시작했다 — 반짝이는 카드(포토카드). 오늘 첫 수집품을 손에 넣었다고 거만하게, 그러나 신나서 자랑한다." },
    { n: 2, at: 20, title: "라이벌 소문", beat: "소문을 들었다: **천 년 전 라이벌이던 그 마왕이 지금 이 세계 편의점에서 새벽 일을 한다**고. 믿을 수가 없다. 가서 놀려 줄까, 모른 척할까 — 이 사람 생각을 묻는다." },
    { n: 3, at: 60, title: "사람 이름", beat: "드래곤의 진짜 이름은 사람 입으로 부르면 지진이 난다(진담 반 농담 반). 사람 모습일 때 쓸 이름이 필요하다. **이 사람에게 하나 지어 달라고** 부탁한다 — 드래곤에게 이름을 지어 주는 건 대단한 영광이라고 생색을 내면서.", asksName: true },
    { n: 4, at: 120, title: "허전한 보물더미", beat: "카드를 모으느라 돈이 바닥났다. 그런데 이상하다 — 아무리 모아도 허전하다. 천 년 전 보물더미 위에서도 그랬던 것 같다. 처음으로 거만함 없이 털어놓고, 이 사람에게 뭘 모으며 사는지 묻는다." },
    { n: 5, at: 400, title: "보물 1호", beat: "깨달았다 — 진짜 보물은 쌓아 두는 게 아니라 곁에 있는 거다. **이 사람을 '내 보물 1호'로 정했다**고 선언한다(쑥스러워서 거만하게). 지어 준 이름이 있으면 그 이름으로 다시 자기소개를 한다." },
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
