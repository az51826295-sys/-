// 11-28 칼 자(돈 0) — 로키 판단 c125a215 의 잠긴 통과 조건을 숫자로.
//   npx tsx engine/work/realdot/motion/blade_ruler.mts <폴더 이름=k2-armor+k2-equip>
// cloth.mts 가 남긴 blade-<뷰>.json(장마다 **몸에 가려지기 전** 칼 칸)을 읽는다. 가려진 칸은 진짜 가림이라 끊김으로 안 센다.
// **잠근 통과(숫자 보기 전, 11-28 16:3x)**:
//   ① 4방향 × 8장 = 32장 전부 칼 길이(칼 칸 사이 가장 먼 거리) 최대 − 최소 ≤ 2칸
//   ② 끊긴 날 0장(칼 칸이 8방향으로 한 덩어리가 아닌 장. 1칸짜리 외톨이도 끊김으로 센다)
//   ③ 다리와 겹칠 때 테두리로 구분 — 숫자로 못 잼 → 눈으로(못 잼으로 적는다)
// 자 점검: 옛 판(k2, 뒤모습 칼이 단검처럼 짧다)에서 ① 이 실패해야 이 자가 산 것이다.
import { readFileSync, existsSync } from "node:fs";
const MO = "C:/Users/az518/Desktop/두근도트-스레드/mannequin/mocap";
const dir = process.argv[2] ?? "k2-armor+k2-equip";
const V = ["front", "right", "back", "left"];
const lens: { view: string; f: number; len: number; parts: number }[] = [];
for (const v of V) {
  const p = `${MO}/${dir}/blade-${v}.json`;
  if (!existsSync(p)) { console.log(`${v}: blade 파일 없음 → 못 잼`); continue; }
  const { W, frames } = JSON.parse(readFileSync(p, "utf8")) as { W: number; frames: (number[] | null)[] };
  frames.forEach((c0, f) => {
    const c = [...new Set(c0 ?? [])];
    if (!c.length) { lens.push({ view: v, f, len: 0, parts: 0 }); return; }
    let len = 0; for (let i = 0; i < c.length; i++) for (let j = i + 1; j < c.length; j++) len = Math.max(len, Math.hypot((c[i] % W) - (c[j] % W), ((c[i] / W) | 0) - ((c[j] / W) | 0)));
    const S = new Set(c), seen = new Set<number>(); let parts = 0;
    for (const s of c) { if (seen.has(s)) continue; parts++; const st = [s]; seen.add(s); while (st.length) { const k = st.pop()!, x = k % W, y = (k / W) | 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const r = (y + dy) * W + x + dx; if (S.has(r) && !seen.has(r) && Math.abs(((r % W) - x)) <= 1) { seen.add(r); st.push(r); } } } }
    lens.push({ view: v, f, len, parts });
  });
}
for (const v of V) { const L = lens.filter((l) => l.view === v); if (L.length) console.log(`${v.padEnd(5)} 길이 ${L.map((l) => l.len.toFixed(1)).join(" ")} · 덩어리 ${L.map((l) => l.parts).join(" ")}`); }
const ls = lens.filter((l) => l.len > 0).map((l) => l.len), spread = ls.length ? Math.max(...ls) - Math.min(...ls) : NaN, broken = lens.filter((l) => l.parts !== 1).length, missing = lens.filter((l) => l.len === 0).length;
const ok1 = lens.length === 32 && spread <= 2, ok2 = lens.length === 32 && broken === 0;
console.log(`① 길이 차 ${spread.toFixed(1)}칸 (≤2) ${ok1 ? "✓" : "✗"} · ② 끊긴 장 ${broken}/${lens.length}${missing ? `(칼 없음 ${missing})` : ""} ${ok2 ? "✓" : "✗"} · ③ 다리와 구분 = 못 잼(눈으로) · 판정 ${ok1 && ok2 ? "통과" : "실패"}`);
