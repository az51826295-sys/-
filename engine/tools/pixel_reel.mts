/**
 * 도트 작업실 홍보 릴스(12-02, 로키 수익 판단 C안 1be09b1e — "10장 4,900원" 을 게임 만드는 사람에게).
 *   npx tsx engine/tools/pixel_reel.mts [--from=yt]  → Desktop/도트-의뢰-샘플/작업실-릴스-<from>.mp4 (1080×1920, 15초)
 * 돈 0 — 이미 만든 무료팩 GIF 를 띄워 찍고 8비트 음악(직접 생성)을 깐다. 만든 방식은 화면에 안 쓴다([[promo-hide-how-its-made]]).
 * 마지막 장면에 주소를 크게(사장님 "영상 마지막에 링크 보여줘야지"). 꼬리표는 화면엔 안 쓰고 설명란 링크에만 붙인다.
 */
import puppeteer from "puppeteer-core";
import { writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { execFileSync } from "node:child_process";
const ffmpeg = (await import("ffmpeg-static")).default as unknown as string;
const slash = (s: string) => s.split("\\").join("/");
const P = "C:/Users/az518/Desktop/두근도트-스레드/itch-upload-v2-1126/pixel-rpg-characters-10";
const font = slash(resolve("public/fonts/Galmuri11-ko.woff2"));
const OUT = "C:/Users/az518/Desktop/도트-의뢰-샘플/작업실-릴스.mp4";
const SEC = 16;
const g = (c: string, k: "walk" | "4dir") => `file:///${P}/${c}/${c}_${k}_preview.gif`;
const html = `<!doctype html><meta charset="utf-8"><style>
@font-face{font-family:G;src:url("file:///${font}")}
*{box-sizing:border-box}
body{margin:0;width:360px;height:640px;background:#15161c;color:#fff;font-family:G,sans-serif;overflow:hidden;position:relative}
.s{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;opacity:0;transition:opacity .4s}
.on{opacity:1}
h1{font-size:26px;margin:0;text-align:center;line-height:1.4}
.box{width:300px;background:#24252d;border:3px solid #6a5acd;border-radius:14px;padding:14px;font-size:20px;min-height:58px}
.caret{display:inline-block;width:10px;height:20px;background:#d9d0ff;vertical-align:-3px;animation:b .8s steps(1) infinite}
@keyframes b{50%{opacity:0}}
.btn{background:#6a5acd;padding:10px 22px;border-radius:999px;font-size:18px}
.big{width:300px;image-rendering:pixelated;border-radius:12px}
.row{display:flex;gap:4px;background:#1e1b33;border:3px solid #6a5acd;border-radius:16px;padding:10px}
.row img{width:76px;image-rendering:pixelated}
.price{font-size:38px;color:#ffd166}
.small{font-size:15px;color:#d9d0ff;text-align:center;line-height:1.6}
.url{font-size:22px;background:#fff;color:#15161c;padding:12px 18px;border-radius:12px}
</style>
<div class="s" id="a"><h1>캐릭터를<br>글로 적으면</h1><div class="box"><span id="t"></span><span class="caret"></span></div><div class="btn" id="go" style="opacity:.4">만들기</div></div>
<div class="s" id="b"><h1>4방향 + 걷기</h1><img class="big" src="${g("knight", "4dir")}"><img class="big" style="width:220px" src="${g("knight", "walk")}"></div>
<div class="s" id="c"><h1>뭐든 적어 보세요</h1><div class="row">${["mage", "slime", "skeleton", "archer"].map((c) => `<img src="${g(c, "walk")}">`).join("")}</div><div class="price">10장 4,900원</div><div class="small">첫 미리보기는 무료<br>PNG 시트 바로 받기</div></div>
<div class="s" id="d"><h1>도트 작업실</h1><div class="url">dugeundot.com/pixel</div><div class="small">게임 만드는 분들께</div></div>
<script>
const show=(id)=>{for(const e of document.querySelectorAll('.s'))e.classList.toggle('on',e.id===id)};
show('a');const txt='은빛 갑옷을 입은 기사';let i=0;
const ty=setInterval(()=>{document.getElementById('t').textContent=txt.slice(0,++i);if(i>=txt.length){clearInterval(ty);document.getElementById('go').style.opacity=1}},140);

</script>`;
const d = mkdtempSync(join(tmpdir(), "preel-")); const f = join(d, "r.html"); writeFileSync(f, html);
const raw = join(d, "raw.webm");
const b = await puppeteer.launch({ executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe", headless: true, args: ["--allow-file-access-from-files"], defaultViewport: { width: 360, height: 640, deviceScaleFactor: 3 } });
try {
  const p = await b.newPage();
  const rec = await p.screencast({ path: raw as `${string}.webm`, ffmpegPath: ffmpeg });
  await p.goto("file:///" + slash(f), { waitUntil: "load" });
  // 장면은 Node 가 넘긴다 — 페이지 setTimeout 은 녹화 시작과 어긋나 마지막 주소 화면이 0.2초만 나왔다(12-02).
  const 쉼 = (ms: number) => new Promise((r) => setTimeout(r, ms));
  for (const [id, ms] of [["b", 3000], ["c", 3500], ["d", 3500]] as const) { await 쉼(ms); await p.evaluate(`show("${id}")`); }
  await 쉼(4500);
  await rec.stop();
} finally { await b.close(); }
const 음악 = join(d, "bgm.wav");
execFileSync(process.execPath, ["--import", "tsx", "engine/tools/chiptune_bgm.mts", "--sec", String(SEC + 4), "--seed", "11", "--bpm", "132", "--out", 음악], { stdio: "ignore" });
execFileSync(ffmpeg, ["-y", "-i", raw, "-i", 음악, "-map", "0:v", "-map", "1:a", "-vf", "scale=1080:1920:flags=neighbor,fps=30,format=yuv420p", "-c:v", "libx264", "-crf", "20", "-c:a", "aac", "-b:a", "128k", "-shortest", "-movflags", "+faststart", OUT], { stdio: "ignore" });
const 장면 = join("C:/Users/az518/Desktop/도트-의뢰-샘플", "작업실-릴스-장면.png");
execFileSync(ffmpeg, ["-y", "-i", OUT, "-vf", "select='eq(n\\,60)+eq(n\\,180)+eq(n\\,300)+eq(n\\,420)',scale=270:480,tile=4x1", "-frames:v", "1", 장면], { stdio: "ignore" });
try { execFileSync(ffmpeg, ["-i", raw], { stdio: "pipe" }); } catch (e) { console.log("raw", String((e as { stderr?: Buffer }).stderr ?? "").match(/Duration: [0-9:.]+/)?.[0]); }
rmSync(d, { recursive: true, force: true });
console.log("만듦:", OUT, "·", 장면);
