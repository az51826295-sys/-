/**
 * 네 번째부터의 캐릭터 — **설정 한 장 → 명령 하나** (39회차, 09-11).
 *
 *   npx tsx engine/tools/dot_new_character.mts <설정.json> [--ref seoha] [--quality medium] [--public]
 *
 * 설정.json:
 *   { "slug": "doyun", "name": "도윤", "tagline": "…", "look": "<영어 겉모습>", "persona": "…", "speech": "…",
 *     "greeting": "…", "chips": ["…","…","…"], "formal_start": true, "default_emotion": "neutral",
 *     "voice_ladder": "polite" | "tsundere" | "blunt" }
 *
 * 하는 일(사람 손 0회): 시트 한 장(참조 시트로 화풍 맞춤) → 여섯 칸 자르기 → 자 7개 → 얼굴 크롭 → 저장소 →
 * dot_characters 행(기본은 is_public=false — 사장님이 보고 켠다). 자가 하나라도 떨어지면 **올리지 않는다.**
 *
 * ## `voice_ladder` 는 **없으면 멈춘다** (10-29)
 *
 * 이 도구는 그 칸을 **한 번도 쓰지 않았다.** 그래서 이 도구로 만든 나비·하루·연우는 칸이 빈 채로 올라갔고,
 * 빈 칸은 `formal_start` 만 보고 메워진다 — 반말로 시작하는 사람은 전부 `blunt`
 * ("한 문장, 15자 이하, 감정 표현은 하지 않는다") 가 된다. **발랄한 버튜버 나비와 온몸으로 반가워하는 하루가
 * 두 달 동안 그 줄로 말하고 있었다.** 09-30 에 서하의 성격이 깨진 걸 고치며 만든 칸인데, 만드는 길에 없었다.
 *
 * 비어도 돌아가는 칸은 비어 있게 된다. 그래서 **그림값을 쓰기 전에** 막는다.
 * 어느 사다리인지는 사장님 것이다([[creative-direction-is-users]]) — 내가 성격에서 짐작해 채우지 않는다.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
for (const l of readFileSync(".env.local", "utf8").split(String.fromCharCode(10))) { const i = l.indexOf("="); if (i > 0 && !l.startsWith("#")) process.env[l.slice(0,i).trim()] = l.slice(i+1).trim(); }
import sharp from "sharp";
const { createServiceClient } = await import("../../src/lib/supabase/service");
const { createImageProvider } = await import("../../src/lib/providers/images");
const { sheetPrompt, restylePrompt, cutSheet, measureCells, pixelize, dropToBaseline, SHEET_ORDER } = await import("../../src/lib/dot/sprites");
const { faceCrop } = await import("./dot_faces_lib");
const { outlineSprite, outlineShare, OUTLINE_MIN } = await import("../../src/lib/dot/outline");

/* 기준 숫자는 **한 곳**에서 온다 — 격자·본·범위 전부(`src/lib/dot/charStandard.ts`). */
const { 격자: 기준격자, 본: 기준본 } = await import("../../src/lib/dot/charStandard");

/** 도트 크기 — 뭉갠 직후라 `512 ÷ 격자` 로 정해진다. 자가 쓰는 값과 같아야 한다. */
async function texelOf(png: Buffer): Promise<number | null> {
  const m = await sharp(png).metadata();
  const W = m.width ?? 512;
  /* pixelize 가 `기준격자` 로 줄였다가 512 로 되돌린다 → 1칸 = 512/격자 화소. 그림이 다른 크기로
     오면 못 재는 것으로 두고 테두리를 건너뛴다(틀리게 칠하느니 안 칠한다).
     11-13: 여기 `2` 가 박혀 있었다 — 격자만 올리고 이 줄을 안 고치면 **테두리를 2화소로 두른다**. */
  return W === 512 ? 512 / 기준격자 : null;
}

const args = process.argv.slice(2);
const specPath = args.find((a) => a.endsWith(".json"));
if (!specPath) { console.error("설정 JSON 파일이 필요하다"); process.exit(1); }
const refAt = args.indexOf("--ref"); const ref = refAt > 0 ? args[refAt + 1] : 기준본;   // 11-13: "seoha" 가 박혀 있었다 — 본은 기준이 정한다
const qAt = args.indexOf("--quality"); const quality = (qAt > 0 ? args[qAt + 1] : "medium") as "low" | "medium" | "high";
const makePublic = args.includes("--public");
const spec = JSON.parse(readFileSync(specPath, "utf8")) as {
  slug: string; name: string; tagline: string; look: string; persona: string; speech: string; greeting: string;
  chips?: string[]; formal_start?: boolean; default_emotion?: string; voice_ladder?: string;
};
/**
 * **보라 계열 옷·몸은 막는다** (11-30 드래곤). 시트 배경이 마젠타(#FF00FF)라 배경 지우기가 연보라 후드티를
 * 배경으로 읽고 **몸통을 통째로 지웠다.** 자 7개는 전부 통과했다(빈 칸·같은 사람·테두리 어느 것도 "몸통이 없다" 를 안 본다).
 * 머리 장식 정도의 작은 보라는 괜찮지만 넓은 면(옷·피부)은 안 된다 — 그림값을 쓰기 전에 멈춘다.
 */
if (/\b(purple|lavender|violet|magenta|lilac|mauve|plum|orchid)\b/i.test(spec.look) && !args.includes("--allow-purple")) {
  console.error(`생김새에 보라 계열이 있다: "${spec.look}"\n  배경(마젠타)과 같이 지워진다(11-30 드래곤 몸통). 다른 색으로 바꾸거나, 아주 작은 장식이면 --allow-purple`);
  process.exit(1);
}
/** **그림값을 쓰기 전에** 칸을 본다 — 윗주석의 까닭. 짐작해 메우지 않고 멈춘다. */
{
  const { VOICE_LADDERS } = await import("../../src/lib/dot/bond");
  if (!spec.voice_ladder || !(VOICE_LADDERS as readonly string[]).includes(spec.voice_ladder)) {
    console.error(`설정에 "voice_ladder" 가 없거나 모르는 값이다: ${JSON.stringify(spec.voice_ladder)}`);
    console.error(`  쓸 수 있는 것: ${VOICE_LADDERS.join(" · ")}`);
    console.error(`  이 칸이 비면 ${spec.formal_start === false ? "blunt(한 문장·15자 이하·감정 표현 없음)" : "polite(전부 존댓말로 시작)"} 로 말하게 된다 — 성격이 깨진다.`);
    process.exit(1);
  }
}
/**
 * **시트가 사는 곳** (228회차 10-03 고침).
 *
 * 전에는 **옛 세션의 임시 폴더**가 박혀 있었다. 그 세션이 끝나면서 폴더가 사라져,
 * 이 도구는 그림을 만들기도 전에 ENOENT 로 죽었다 — 그러고도 **그 아래 catch 가 안 돌았다**
 * (참조 파일 읽기가 `.catch()` **밖**이라, 던지는 순간 대비책까지 같이 죽는다).
 * 임시 폴더에 둔 것이 잘못이었다: 쓰고 버리는 자리에 **다음에도 쓸 것**을 두면 안 된다.
 */
const SHEET = "C:/Users/az518/Desktop/두근도트-시트";
mkdirSync(`${SHEET}/faces`, { recursive: true });

/**
 * **이미 만든 시트를 다시 쓴다** (`--use-sheet`). 자를 고치고 다시 재 보는 데 그림값을 또 낼 까닭이 없다 —
 * 10-03 에 뭉개기를 길에 넣고 확인할 때, 이미 있던 시트로 공짜로 확인했다.
 */
const 시트다시 = args.includes("--use-sheet");
console.log(`1) 시트 — 본: ${ref} · 품질 ${quality}${시트다시 ? " · **이미 있는 시트를 쓴다(그림값 0)**" : ""}`);
/**
 * **그림 열쇠가 살아 있나부터 본다** (10-29).
 *
 * 열쇠가 죽어 있으면 지금까지 모델 호출 자리에서 날 raw 스택이 떴다 — 401 인지 잔액인지
 * 읽기 전에는 알 수 없고, "캐릭터를 못 만들었다" 와 "열쇠가 죽었다" 가 같은 화면으로 보인다.
 * 10-29 에 OpenAI 는 401(키가 틀림), fal 은 403(잔액 소진)이었다. 둘 다 사장님 손이 필요한 일이라
 * **먼저, 한 줄로** 말해야 한다. 작은 모델 목록 호출은 값이 0 이다.
 */
if (!시트다시) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) { console.error("OPENAI_API_KEY 가 없다 — .env.local 에 넣어야 그림이 나온다."); process.exit(1); }
  const r = await fetch("https://api.openai.com/v1/models", { headers: { authorization: `Bearer ${key}` } });
  if (!r.ok) {
    const 글 = await r.text().catch(() => "");
    console.error(`그림 열쇠가 안 받아들여진다 — HTTP ${r.status}. ${글.slice(0, 160)}`);
    console.error("  이 앞에서 멈춘다. 뒤 단계(자르기·자·올리기)는 그림이 있어야 뜻이 있다.");
    process.exit(1);
  }
}
const drawer = createImageProvider();
const look = { name: spec.name, appearance: spec.look };
const t0 = Date.now();
// 참조 시트를 **먼저 읽어 본다.** 읽기가 `.catch()` 밖에 있으면 없을 때 대비책이 안 돈다.
const 있던시트 = (() => {
  if (!시트다시) return null;
  try { return readFileSync(`${SHEET}/${spec.slug}-sheet.png`).toString("base64"); }
  catch { console.warn(`   --use-sheet 인데 ${spec.slug}-sheet.png 가 없다 → 새로 그린다.`); return null; }
})();
const 참조 = (() => {
  try { return readFileSync(`${SHEET}/${ref}-sheet.png`).toString("base64"); }
  catch { console.warn(`   참조 시트가 없다(${SHEET}/${ref}-sheet.png) → 새로 그린다. 화풍이 기존과 다를 수 있다.`); return null; }
})();
const made = 있던시트
  ? { dataUrl: "data:image/png;base64," + 있던시트, inputTokens: 0, outputTokens: 0 }
  : 참조
  ? await drawer.edit("data:image/png;base64," + 참조, restylePrompt(look), "1536x1024", quality)
      .catch(async (e) => { console.warn("   참조 그리기 실패 → 새로 그린다:", e instanceof Error ? e.message : e); return drawer.draw(sheetPrompt(look), quality, "1536x1024"); })
  : await drawer.draw(sheetPrompt(look), quality, "1536x1024");
console.log(`   ${((Date.now() - t0) / 1000).toFixed(1)}s · 토큰 in ${made.inputTokens} out ${made.outputTokens}`);
writeFileSync(`${SHEET}/${spec.slug}-sheet.png`, Buffer.from(made.dataUrl.split(",")[1], "base64"));

console.log("2) 자르기 + 뭉개기 + 자");
const 자른것 = await cutSheet(made.dataUrl);
/**
 * **뭉개는 단계가 길에 없었다** (228회차 10-03).
 *
 * `도트다` 자는 "pixelize 가 24색으로 줄인 뒤라 40색이 넘으면 뭉개기가 안 먹은 것" 이라고 적혀 있는데,
 * `pixelize` 는 **정의만 있고 아무 데서도 안 불리고 있었다.** 그래서 그림이 아무리 잘 나와도
 * 색이 500~800 으로 나와 **늘 떨어졌다**(나비 첫 판 791색, 둘째 판 525색).
 * 자가 **길에 없는 단계를 가정하고 재면**, 좋은 것이 떨어진다.
 * `pixelize` 안에 `cleanSprite`(떨어진 조각 지우기 + 알파 굳히기)가 들어 있어 그 자도 같이 잡힌다.
 */
/**
 * **흰 테두리를 여기서 두른다** (11-09 사장님: *"나중에 실수하면 안 돼"*).
 *
 * 오전에 일곱 명에게 두르고, 오후에 새로 만든 셋에는 빠뜨렸다 — 사장님이 바로 알아보셨다.
 * 사람이 기억해야 하는 일은 또 빠진다. 그래서 **만드는 길 안에** 넣는다.
 * 자리는 뭉갠 **뒤**다: 도트 칸이 정해진 다음이라야 칸 단위로 칠할 수 있다.
 */
/**
 * **격자는 기준에서 온다** (11-13). `pixelize` 의 기본값은 256(도트 2)인데, 11-09 에 기준이
 * **도트 4(격자 128)** 로 바뀌었다 — 열 명을 그 격자로 다시 뽑아 올렸다. 그런데 **만드는 이 길만
 * 옛 기본값으로 남아** 있어서, 11-13 에 나비를 다시 뽑으니 혼자 도트 2 로 나왔다. 기준 검사는
 * `--on` 때만 돌아서 **만들 때는 아무도 안 막았다.** 그래서 숫자를 여기 박아 둔다.
 */
const 뭉갠것 = await Promise.all(자른것.map(async (c) => ({ ...c, png: await pixelize(c.png, 기준격자) })));
const cells = await Promise.all(뭉갠것.map(async (c) => {
  const t = await texelOf(c.png);
  return { ...c, png: t ? (await outlineSprite(c.png, t, { 식: "한색", 색: [255, 255, 255] }, 1)).png : c.png };
}));
/* **발밑을 바닥에 붙인다** (11-13) — 길 안에서 한다. 손으로 내리면 다음 사람에서 또 빠진다. */
for (const c of cells) c.png = await dropToBaseline(c.png);
for (const c of cells) writeFileSync(`${SHEET}/${spec.slug}-${c.emotion}.png`, c.png);
const { cases } = await measureCells(cells);
let failed = 0;
for (const c of cases) { console.log(`   ${c.result === "Passed" ? "✅" : c.result === "Failed" ? "❌" : "◻︎"} ${c.name} — ${c.message}`); if (c.result === "Failed") failed++; }

/* 둘러졌는지 **자로 확인한다** — 길에 넣어도 조용히 안 될 수 있다(도트를 못 재면 건너뛴다). */
{
  let 낮은것 = 0;
  for (const c of cells) {
    const t = await texelOf(c.png);
    const r = t ? await outlineShare(c.png, t) : { 비율: 0 };
    if (r.비율 < OUTLINE_MIN) { console.log(`   ❌ 테두리 — ${c.emotion} 바깥 칸의 ${(r.비율 * 100).toFixed(0)}% 만 흰색 (≥${OUTLINE_MIN * 100}%)`); 낮은것++; }
  }
  console.log(낮은것 ? `   ❌ 테두리 ${낮은것}칸` : `   ✅ 테두리 — 여섯 칸 전부 둘러졌다`);
  if (낮은것) failed++;
}

console.log("3) 얼굴 크롭 + 42px 구별");
const faces: Buffer[] = [];
for (const c of cells) { const f = await faceCrop(c.png); faces.push(f); writeFileSync(`${SHEET}/faces/${spec.slug}-${c.emotion}-face.png`, f); }
{
  const raws = await Promise.all(faces.map(async (f) => { const { data, info } = await sharp(f).resize(42, 42, { kernel: "nearest" }).ensureAlpha().raw().toBuffer({ resolveWithObject: true }); return { data, ch: info.channels }; }));
  let minDiff = 1;
  for (let i = 0; i < 6; i++) for (let j = i + 1; j < 6; j++) { const A = raws[i], B = raws[j]; let d = 0, n = 0; for (let p = 0; p < A.data.length; p += A.ch) { if (A.data[p+3] < 128 && B.data[p+3] < 128) continue; n++; if (Math.abs(A.data[p]-B.data[p]) + Math.abs(A.data[p+1]-B.data[p+1]) + Math.abs(A.data[p+2]-B.data[p+2]) > 60) d++; } minDiff = Math.min(minDiff, n ? d / n : 0); }
  const ok = minDiff >= 0.06; if (!ok) failed++;
  console.log(`   ${ok ? "✅" : "❌"} 42px_구별 — 가장 닮은 두 표정 차이 ${(minDiff * 100).toFixed(1)}% (≥6%)`);
}
const strip = await sharp({ create: { width: 256 * 6, height: 256 + 96, channels: 4, background: "#b2c7d9" } })
  .composite([
    ...await Promise.all(cells.map(async (c, i) => ({ input: await sharp(c.png).resize(256, 256, { kernel: "nearest", fit: "contain", background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer(), left: i * 256, top: 0 }))),
    ...faces.map((f, i) => ({ input: f, left: i * 256 + 80, top: 256 })),
  ]).png().toBuffer();
writeFileSync(`${SHEET}/${spec.slug}-strip.png`, strip);

if (failed) { console.log(`\n❌ 자 ${failed}개 실패 — 올리지 않는다. ${SHEET}/${spec.slug}-strip.png 를 보고 설정을 고쳐 다시.`); process.exit(1); }

console.log("4) 저장소 + 표");
const db = createServiceClient();
const sprites: Record<string, string> = {}, faceUrls: Record<string, string> = {};
for (const [i, c] of cells.entries()) {
  for (const [path, body, box] of [[`${spec.slug}/${c.emotion}.png`, c.png, sprites], [`${spec.slug}/face/${c.emotion}.png`, faces[i], faceUrls]] as [string, Buffer, Record<string, string>][]) {
    /**
     * **앱이 보는 자리는 통이 아니라 웹서버다** (11-09에 이걸로 하루를 썼다).
     * `dot_characters.sprites` 의 주소는 전부 `dot-web…/dot-sprites/…` 즉 저장소의 `public/` 이다.
     * 통에만 올리면 표에는 적히는데 **앱에는 안 보인다.** 그래서 파일은 public 에 쓰고,
     * 통에는 **백업으로만** 같이 올린다(다른 도구가 아직 통을 읽는다).
     */
    mkdirSync(`public/dot-sprites/${path.split("/").slice(0, -1).join("/")}`, { recursive: true });
    writeFileSync(`public/dot-sprites/${path}`, body);
    box[c.emotion] = `https://dot-web-production-7e03.up.railway.app/dot-sprites/${path}`;
    const { error } = await db.storage.from("dot-sprites").upload(path, body, { contentType: "image/png", upsert: true });
    if (error) console.warn(`   통 백업 실패(앱에는 영향 없음) ${path}: ${error.message}`);
  }
}
const row = { slug: spec.slug, name: spec.name, tagline: spec.tagline, look: spec.look, persona: spec.persona, speech: spec.speech, greeting: spec.greeting,
  chips: spec.chips ?? [], formal_start: spec.formal_start ?? true, default_emotion: spec.default_emotion ?? "neutral", sprites, faces: faceUrls, is_public: makePublic,
  voice_ladder: spec.voice_ladder };
const { error } = await db.from("dot_characters").upsert(row, { onConflict: "slug" });
if (error) throw new Error(error.message);
console.log(`\n끝: ${spec.name} · 공개 ${makePublic ? "함" : "안 함(사장님이 보고 켠다)"} · 미리보기 ${SHEET}/${spec.slug}-strip.png`);
console.log(`   순서: ${SHEET_ORDER.join(" · ")}`);
/* 영어 칸(`en`)은 여기서 안 채운다 — 번역은 모델을 부르는 딴 길이고, 안 채우면 영어판에
   한국어가 나간다. 잊지 않도록 **다음 명령을 적어 둔다**(10-29). */
console.log(`   영어 칸: AI_PROVIDER=openai npx tsx engine/tools/dot_translate_content.mts --진짜`);

/**
 * **만든 자리에서 바로 기준을 잰다** (11-13 사장님 "그림체 일관성 제대로").
 *
 * 이 도구의 자 11개는 **그 한 사람 안에서만** 본다(여섯 칸이 같은 사람인가, 테두리가 둘러졌나…).
 * 줄 전체와 맞는지는 `dot_character_spec --check` 가 보는데, 그건 **켤 때만**(`dot_character_open --on`)
 * 돌았다. 그래서 11-13 에 나비가 혼자 도트 2 로 나오고도 끝까지 통과했다.
 * 출구에만 문이 있으면 **틀린 그림을 만들고 나서야** 안다. 여기서 한 번 더 센다.
 */
{
  const { execFileSync } = await import("node:child_process");
  try {
    execFileSync("cmd", ["/c", "npx", "tsx", "engine/tools/dot_character_spec.mts", "--check"], { encoding: "utf8" });
    console.log(`   기준 검사 — 줄 전체가 기준 안`);
  } catch (e) {
    const 글 = String((e as { stdout?: string }).stdout ?? "");
    console.error(`
기준을 벗어났다 — **켜면 안 된다**(지금 is_public=false 다):`);
    console.error(글.split(String.fromCharCode(10)).filter((l) => l.includes("벗어난") || l.includes("·")).slice(-12).join(String.fromCharCode(10)));
    console.error(`  고치는 길: npx tsx engine/tools/dot_regrid.mts ${spec.slug} --fix  (시트에서 다시 자른다 · 그림값 0)`);
    process.exit(1);
  }
}
