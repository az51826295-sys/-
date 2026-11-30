/**
 * 두근도트 영상 배경음 — **코드로 처음부터 만든 8비트 음악**(11-30 사장님 "노래 넣어서 저작권 피해서").
 * 남의 곡·샘플·라이브러리를 쓰지 않는다: 사각파 멜로디 + 삼각파 베이스 + 잡음 하이햇을 수식으로 그려 WAV 로 쓴다.
 * 그래서 저작권은 우리 것이고, 영상마다 무늬(seed)를 바꿔 같은 곡이 되풀이되지 않게 한다.
 *
 *   npx tsx engine/tools/chiptune_bgm.mts [--sec 26] [--seed 1] [--bpm 118] [--out 경로.wav]
 */
import { writeFileSync } from "node:fs";

const arg = (k: string, d: string) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
const SEC = Number(arg("--sec", "26")), SEED = Number(arg("--seed", "1")), BPM = Number(arg("--bpm", "118"));
const OUT = arg("--out", "C:/Users/az518/Desktop/두근도트-영상/bgm.wav");
const RATE = 44100, N = Math.floor(SEC * RATE);

let s = SEED * 9301 + 49297;
const rnd = () => { s = (s * 9301 + 49297) % 233280; return s / 233280; };

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
// 밝은 장조 진행 — I–V–vi–IV 를 seed 로 돌려 쓴다(진행 자체는 저작권 대상이 아니다).
const 진행들 = [[0, 7, 9, 5], [0, 5, 7, 7], [9, 5, 0, 7], [0, 9, 5, 7]];
const 진행 = 진행들[SEED % 진행들.length];
const 으뜸 = 60 + (SEED % 3) * 2;   // C·D·E
const 장음계 = [0, 2, 4, 5, 7, 9, 11, 12, 14, 16];
const 박 = 60 / BPM, 마디 = 박 * 4, 십육분 = 박 / 4;

// 마디마다 멜로디 16칸 — 화음 구성음 위주로, 쉼표 섞어서
const 멜로디: (number | null)[][] = 진행.map((근) => Array.from({ length: 16 }, (_, k) => {
  if (rnd() < (k % 4 === 0 ? 0.1 : 0.35)) return null;
  const 화음 = [0, 4, 7].map((x) => (근 + x) % 12);
  const pick = rnd() < 0.7 ? 화음[Math.floor(rnd() * 3)] : 장음계[Math.floor(rnd() * 7)];
  return 으뜸 + 12 + pick;
}));

const sq = (t: number, f: number, duty = 0.5) => ((t * f) % 1 < duty ? 1 : -1);
const tri = (t: number, f: number) => { const x = (t * f) % 1; return 4 * Math.abs(x - 0.5) - 1; };
const buf = new Float32Array(N);
for (let i = 0; i < N; i++) {
  const t = i / RATE;
  const m = Math.floor(t / 마디) % 4, 안 = t % 마디;
  const k = Math.floor(안 / 십육분), 칸안 = 안 % 십육분;
  let v = 0;
  const note = 멜로디[m][k];
  if (note != null) { const env = Math.max(0, 1 - 칸안 / (십육분 * 0.95)); v += 0.16 * env * sq(t, hz(note), 0.25); }
  const 근음 = 으뜸 - 12 + 진행[m];
  const 베이스박 = 안 % 박;
  v += 0.22 * Math.max(0.3, 1 - 베이스박 / 박) * tri(t, hz(근음));
  // 하이햇: 8분마다 짧은 잡음, 킥: 정박에 낮은 사인
  const 팔분안 = 안 % (박 / 2);
  if (팔분안 < 0.03) v += 0.05 * (rnd() * 2 - 1) * (1 - 팔분안 / 0.03);
  if (베이스박 < 0.08) v += 0.25 * Math.sin(2 * Math.PI * (60 - 300 * 베이스박) * 베이스박) * (1 - 베이스박 / 0.08);
  // 처음 1초·끝 1.5초 페이드
  const fade = Math.min(1, t / 1, (SEC - t) / 1.5);
  buf[i] = Math.max(-1, Math.min(1, v * fade));
}
const data = Buffer.alloc(N * 2);
for (let i = 0; i < N; i++) data.writeInt16LE(Math.round(buf[i] * 32767 * 0.9), i * 2);
const h = Buffer.alloc(44);
h.write("RIFF", 0); h.writeUInt32LE(36 + data.length, 4); h.write("WAVE", 8); h.write("fmt ", 12);
h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(1, 22); h.writeUInt32LE(RATE, 24); h.writeUInt32LE(RATE * 2, 28);
h.writeUInt16LE(2, 32); h.writeUInt16LE(16, 34); h.write("data", 36); h.writeUInt32LE(data.length, 40);
writeFileSync(OUT, Buffer.concat([h, data]));
console.log(`배경음: ${OUT} · ${SEC}초 · seed ${SEED} · ${BPM}bpm · 진행 ${진행.join("-")} · 으뜸 ${으뜸}`);
