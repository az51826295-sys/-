// 11-28 사장님 "로키도 배워야지" — 4방향 방식 고르기를 로키(판단 엔진)에게 맡기고, 잰 결과를 로키 장부에 적는다.
//   npx tsx engine/tools/rookery_env.mts engine/work/realdot/motion/turn_tone_rookery.mts
// 장부는 따로: DIRECTOR_HOME=~/.rookery/director-pixel (자리 = 방식 now · tone · tone-smart). 코딩 장부와 안 섞인다.
// 캐릭터마다 차례로: 로키가 방식을 고르고 통과 확률을 잠근다 → turn_tone-result.json(이미 잰 값)에서 그 방식의 실제 통과를 적는다.
// 차례로 하니 뒤 캐릭터는 앞 캐릭터 기록을 보고 고른다(로키가 배우는 길). 판단 한 번 ≈ $0.0007.
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { homedir } from "node:os";
import { join } from "node:path";
const R = JSON.parse(readFileSync("engine/work/realdot/motion/turn_tone-result.json", "utf8")) as { TONE_OK: number; rows: { n: string; m: string; tone: number; dbl: number; base: number; pass: boolean }[] };
const env = { ...process.env, DIRECTOR_HOME: join(homedir(), ".rookery", "director-pixel") };
const cli = (...a: string[]) => execFileSync(process.execPath, ["--import", "tsx", "engine/tools/director_cli.mts", ...a], { env, encoding: "utf8" });
const FEAT: Record<string, string> = {
  archer: "후드·망토 궁수, 활", bat: "날개 달린 박쥐(다리 없음)", goblin: "녹색 피부 고블린, 몽둥이", knight: "철 갑옷 기사, 검·방패(사선 그림)",
  mage: "로브·뾰족 모자 마법사, 지팡이", merchant: "큰 배낭 상인", priest: "흰 로브 성직자, 지팡이", rogue: "검은 두건 도적, 단검",
  skeleton: "해골 병사, 녹슨 칼", slime: "슬라임(단순한 덩어리)",
};
const names = [...new Set(R.rows.map((r) => r.n))];
let hit = 0, best = 0;
for (const n of names) {
  const out = cli("decide", `도트 캐릭터 4방향(앞·옆·뒤·옆) 만들기: ${n} — ${FEAT[n] ?? ""}. 통과 = 옆·뒤 톤 거리 ≤ ${R.TONE_OK.toFixed(1)} 그리고 무늬 두 줄(정수배 아닌 확대 흔적) ≤ 기본 그림 + 2%p.`, "도트4방향");
  const id = out.match(/^id (\S+)/m)?.[1], seat = out.match(/Assign to: (\S+)/)?.[1], pred = out.match(/predicted pass (\d+)%/)?.[1];
  const row = R.rows.find((r) => r.n === n && r.m.replace("+", "-") === seat); // 11-28: 자리 이름은 tone-smart, 잰 값은 tone+smart — 첫 판 10개가 이걸로 안 적혔다
  if (!id || !row) { console.log(n, "고르기 실패", out.slice(0, 200)); continue; }
  const anyPass = R.rows.some((r) => r.n === n && r.pass);
  cli("record", id, row.pass ? "pass" : "fail", "usd=0");
  if (row.pass) hit++; if (row.pass || !anyPass) best++;
  console.log(`${n.padEnd(9)} 로키 → ${seat!.padEnd(10)} 예측 ${pred}% · 실제 ${row.pass ? "통과" : "실패"} (톤 ${row.tone.toFixed(1)} · 두 줄 ${(row.dbl * 100).toFixed(0)}%)${anyPass && !row.pass ? " · 통과하는 방식이 있었는데 놓침" : ""}`);
}
console.log(`\n로키 고른 방식 통과 ${hit}/${names.length} · 고를 수 있던 최선과 같음 ${best}/${names.length}`);
console.log(cli("scorecard"));
