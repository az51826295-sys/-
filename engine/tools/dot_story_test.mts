/**
 * 이야기 장치(src/lib/dot/story.ts) 시험 — 모델 0 · 값 0 · DB 0 (11-29).
 *   npx tsx engine/tools/dot_story_test.mts
 */
import { awaitingName, chapterToTell, joinMemo, splitMemo, storyBlock, storyCue, takeGivenName } from "../../src/lib/dot/story";

let ok = 0, bad = 0;
const t = (name: string, cond: boolean) => { cond ? ok++ : bad++; console.log(`${cond ? "✅" : "❌"} ${name}`); };

// 표식은 사실과 갈린다
const s = splitMemo(["이름은 멍쿠", "§이야기 2", "고양이를 키운다", "§호칭 쿠쿠"]);
t("사실 둘만 남는다", s.facts.length === 2 && !s.facts.some((f) => f.startsWith("§")));
t("연 장 2", s.told === 2);
t("지어 준 이름 쿠쿠", s.givenName === "쿠쿠");
t("다시 합치면 표식이 맨 뒤", JSON.stringify(joinMemo(s.facts, 3, "쿠쿠").slice(-2)) === JSON.stringify(["§이야기 3", "§호칭 쿠쿠"]));
t("표식 없는 사람은 그대로", JSON.stringify(joinMemo(["a"], 0, null)) === JSON.stringify(["a"]));

// 장이 열리는 때
t("첫 대화에 1장", chapterToTell("goblin", 0, 6)?.n === 1);
t("1장 뒤 19점이면 안 연다", chapterToTell("goblin", 1, 19) === null);
t("1장 뒤 20점이면 2장", chapterToTell("goblin", 1, 20)?.n === 2);
t("한 턴에 한 장만(0장인데 500점이어도 1장)", chapterToTell("goblin", 0, 500)?.n === 1);
t("끝난 이야기는 더 없다", chapterToTell("goblin", 5, 9999) === null);
t("마왕도 첫 대화에 1장", chapterToTell("maou", 0, 6)?.n === 1);
t("마왕 3장은 이름 부탁", awaitingName("maou", 3, null));
t("이야기 없는 캐릭터(유나)는 null", chapterToTell("yuna", 0, 50) === null);
t("유나는 프롬프트 칸도 비어 있다", storyBlock("yuna", null, 0, null) === "");

// 이름 받기
t("3장 뒤 이름 기다림", awaitingName("goblin", 3, null));
t("이름 받으면 안 기다림", !awaitingName("goblin", 3, "쿠쿠"));
t("2장까진 안 기다림", !awaitingName("goblin", 2, null));
t("'내 이름 쿠쿠' + 사람 말에 쿠쿠 → 받음", takeGivenName("내 이름 쿠쿠", "음 너는 이제 쿠쿠야") === "쿠쿠");
t("'내 이름은 \"고블이\"' → 받음", takeGivenName('내 이름은 "고블이"', "고블이 어때") === "고블이");
t("사람이 안 한 이름은 버린다(지어냄)", takeGivenName("내 이름 그린", "아무거나 해") === null);
t("다른 기억은 이름이 아니다", takeGivenName("고양이를 키운다", "고양이 키워") === null);

// 프롬프트 칸
const b1 = storyBlock("goblin", chapterToTell("goblin", 0, 6), 0, null);
t("1장 지시(입력 끝)에 사건", storyCue(chapterToTell("goblin", 0, 6)).includes("이야기 1장") && storyCue(chapterToTell("goblin", 0, 6)).includes("37레벨"));
const b3 = storyBlock("goblin", null, 3, null);
t("3장 뒤엔 이름 받는 법이 붙는다", b3.includes("내 이름 OO"));
t("이름 받은 뒤엔 그 이름을 쓴다", storyBlock("goblin", null, 4, "쿠쿠").includes('"쿠쿠"'));

console.log(`\n${ok}/${ok + bad} 통과`);
process.exit(bad ? 1 : 0);
