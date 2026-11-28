/** 루프 장부 자가시험(11-29, 돈 0): 순수 함수 둘에 심은 판을 넣어 잠근 규칙대로 움직이나 본다 + 실제 장부를 읽어 본다. */
import { predictFrom, walkTriesFrom, LOOP_MIN, type LoopRun } from "../../src/lib/loop/ledger";
const run = (ok: boolean, t: number, m = "hybrid"): LoopRun => ({ at: "", kind: "walk", m, p: 0.5, n: 0, ok, t, usd: 0.01 });
let bad = 0; const eq = (name: string, got: unknown, want: unknown) => { const ok = JSON.stringify(got) === JSON.stringify(want); if (!ok) bad++; console.log(`${ok ? "통과" : "실패"} ${name}: ${JSON.stringify(got)}${ok ? "" : " ≠ " + JSON.stringify(want)}`); };
eq("빈 장부 예측 = 0.5", predictFrom([]).p, 0.5);
eq("3판 중 2 통과 → 3/5", predictFrom([run(true, 1), run(true, 1), run(false, 3)]).p, 0.6);
eq("근거 부족이면 3 그대로", walkTriesFrom(Array.from({ length: LOOP_MIN - 1 }, () => run(true, 1))).max, 3);
// 3번째까지 간 판이 20 이상인데 3번째에서 살린 게 0 → 2
eq("3번째가 0 이면 2 (2번째는 살렸다)", walkTriesFrom([...Array.from({ length: 20 }, () => run(false, 3)), ...Array.from({ length: 5 }, () => run(true, 2))]).max, 2);
// 3번째에서 한 번이라도 살렸으면 3
eq("3번째가 한 번 살렸으면 3", walkTriesFrom([...Array.from({ length: 20 }, () => run(false, 3)), run(true, 3)]).max, 3);
// 2번째·3번째 둘 다 0, 둘 다 20판 이상 → 1
eq("2·3번째 둘 다 0 이면 1", walkTriesFrom(Array.from({ length: 25 }, () => run(false, 3))).max, 1);
eq("코드 걷기 판은 안 센다", walkTriesFrom(Array.from({ length: 30 }, () => run(false, 3, "code"))).n, 0);
if (process.argv.includes("--db")) {
  const { createServiceClient } = await import("../../src/lib/supabase/service");
  const { loopState } = await import("../../src/lib/loop/ledger");
  const s = await loopState(createServiceClient());
  console.log(`실제 장부: ${s.total}판 · 걷기 ${s.walk.why}`);
}
process.exitCode = bad ? 1 : 0;
