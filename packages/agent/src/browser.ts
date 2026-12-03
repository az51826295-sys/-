/**
 * **화면으로 확인하기** (12-02 — 웹·게임 만드는 사람에게 제일 중요한 확인).
 *
 * 손님 컴퓨터의 Edge/Chrome 을 보이지 않게(headless) 띄워 작업 폴더의 HTML 을 연다. 그리고:
 *   · 페이지가 스스로 낸 오류(uncaught error·console.error)를 센다 — 기계 확인
 *   · 약속에 적힌 **시험 스크립트**(페이지 안에서 도는 async 함수 몸통, true 면 통과)를 돌린다 — 기계 확인
 *   · `afterReload` 가 있으면 새로고침 뒤 한 번 더 — "새로고침해도 남는다" 를 기계로 본다
 *   · 화면을 찍어 남긴다 — 읽어서 보는 기준(AI 판정)에 그림으로 붙는다
 * 브라우저를 새로 받지 않는다(손님 것을 쓴다). 못 찾으면 "못 잼" 으로 적는다 — 통과로도 실패로도 안 센다.
 */
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
/** 12-03 **브라우저를 닫은 뒤 남은 뒷정리 오류가 앱을 죽였다** — 윈도에서 Chrome 이 아직 잡고 있는 임시 프로필(puppeteer_dev_chrome_profile-무엇 안의 lockfile)을
    puppeteer 가 지우다 EBUSY 를 내고, 그 약속은 누구도 받지 않는다(close() 는 이미 catch 했다). 노드 기본값은 그런 거절에 프로세스를 끈다 →
    일하던 앱이 통째로 꺼지고 목록엔 "멈춤" 이 남는다(검사 도구 agent_teeth_check 가 두 번 이렇게 튕겼다). 그 한 가지만 삼키고 나머지는 원래대로 던진다. */
process.on("unhandledRejection", (e) => {
  const m = `${(e as { code?: string })?.code ?? ""} ${(e as Error)?.message ?? e}`;
  if (/E(BUSY|PERM)/.test(m) && /puppeteer_dev_(chrome_)?profile/.test(m)) return;
  throw e;
});
import { platform } from "node:os";
import { pathToFileURL } from "node:url";

export function 브라우저경로(): string | null { return 브라우저후보()[0] ?? null; }
/** 있는 것 전부(앞이 먼저). 12-03: 이 PC 의 Edge 가 업데이트 중간이라 msedge.exe 만 있고 본체 폴더가 없어 **안 켜졌다** —
    그 하나에 걸어 두면 일 전체가 "Failed to launch" 로 죽는다. 켜질 때까지 다음 것을 시도하고, 다 안 되면 못 잼. */
export function 브라우저후보(): string[] {
  const 후보 = platform() === "win32"
    ? [`${process.env["ProgramFiles(x86)"]}\\Microsoft\\Edge\\Application\\msedge.exe`, `${process.env.ProgramFiles}\\Microsoft\\Edge\\Application\\msedge.exe`,
       `${process.env.ProgramFiles}\\Google\\Chrome\\Application\\chrome.exe`, `${process.env["ProgramFiles(x86)"]}\\Google\\Chrome\\Application\\chrome.exe`,
       `${process.env.LOCALAPPDATA}\\Google\\Chrome\\Application\\chrome.exe`]
    : platform() === "darwin" ? ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"]
    : ["/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/microsoft-edge"];
  return 후보.filter((p) => p && existsSync(p));
}
let 켜진경로: string | null = null;   // 한 번 켜진 것은 다음에도 그것부터
async function 켜기(): Promise<any | null> {
  const { default: puppeteer } = await import("puppeteer-core");
  const 차례 = 켜진경로 ? [켜진경로, ...브라우저후보().filter((p) => p !== 켜진경로)] : 브라우저후보();
  for (const exe of 차례) {
    try { const b = await puppeteer.launch({ executablePath: exe, headless: true, args: ["--allow-file-access-from-files", "--no-first-run"], defaultViewport: { width: 1100, height: 760 } }); 켜진경로 = exe; return b; }
    catch { /* 다음 것 */ }
  }
  return null;
}

export type PageCheck = { path: string; script?: string; afterReload?: string };
export type PageResult = { path: string; loaded: boolean; errors: string[]; script?: { pass: boolean; why: string }; reload?: { pass: boolean; why: string };
  shot?: string; shotFile?: string; text: string; unmeasured?: string; audit?: Audit };

/** 12-03 **화면 점검 자**(ui_audit 에서 가져옴) — 페이지가 처음 열린 상태에서 기계로 센다:
 *   · 휴대폰 폭(390px)에서 가로로 넘치나 · 깨진 그림 수 · 글자 대비가 WCAG AA(보통 글 4.5, 큰 글 3) 아래인 글 조각 수.
 * 문턱은 바깥 기준(WCAG)에서 가져왔다. **아직 통과/실패엔 안 센다(참고)** — 실제 페이지들에서 멀쩡한 쪽이 0 으로 나오는 걸 본 뒤에 세는 쪽으로 올린다. */
export type Audit = { overflowPx: number; brokenImages: number; lowContrast: number; samples: string[] };
const 점검식 = `(() => {
  const rgb = (s) => { const m = s.match(/rgba?\\(([^)]+)\\)/); if (!m) return null; const p = m[1].split(/[ ,\\/]+/).filter(Boolean).map(Number); return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 }; };
  const lum = (c) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b); };
  const bgOf = (el) => { for (let e = el; e; e = e.parentElement) { const s = getComputedStyle(e); if (s.backgroundImage && s.backgroundImage !== "none") return null; const c = rgb(s.backgroundColor); if (c && c.a > 0.9) return c; } return { r: 255, g: 255, b: 255, a: 1 }; };
  let low = 0; const samples = [];
  const walker = document.createTreeWalker(document.body || document.documentElement, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    const t = n.textContent.trim(); const el = n.parentElement; if (!t || !el || seen.has(el)) continue; seen.add(el);
    const s = getComputedStyle(el); if (s.visibility === "hidden" || s.display === "none" || +s.opacity === 0) continue;
    const r = el.getBoundingClientRect(); if (!r.width || !r.height) continue;
    const fg = rgb(s.color), bg = bgOf(el); if (!fg || !bg) continue;
    const L1 = lum(fg), L2 = lum(bg), ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05);
    const size = parseFloat(s.fontSize), bold = +s.fontWeight >= 700, big = size >= 24 || (bold && size >= 18.66);
    if (ratio < (big ? 3 : 4.5)) { low++; if (samples.length < 3) samples.push(t.slice(0, 30) + " (" + ratio.toFixed(1) + ":1)"); }
  }
  const broken = [...document.images].filter((i) => i.complete && i.naturalWidth === 0 && i.getAttribute("src")).length;
  return { brokenImages: broken, lowContrast: low, samples };
})()`;

/** 페이지가 스스로 다시 불러오면(폼 submit 등) 그게 끝날 때까지 기다린다.
    12-02 첫 실측: 이걸 안 해서 **내 자가** "Execution context was destroyed" 를 실패로 셌다 — 일한 AI 탓이 아니었다. */
async function 가라앉히기(page: any) {
  for (let i = 0; i < 3; i++) { try { await page.waitForNavigation({ timeout: 700, waitUntil: "load" }); } catch { break; } }
  await new Promise((r) => setTimeout(r, 250));
}
const 맥락깨짐 = (e: unknown) => /Execution context was destroyed|Cannot find context|detached/i.test(String((e as Error)?.message ?? e));
async function 돌리기(page: any, body: string): Promise<{ pass: boolean; why: string }> {
  try {
    const v = await Promise.race([
      page.evaluate(`(async () => { ${body} \n})()`),
      new Promise((_, rej) => setTimeout(() => rej(new Error("script took over 15s")), 15_000)),
    ]);
    return { pass: v === true, why: v === true ? "returned true" : `returned ${JSON.stringify(v)?.slice(0, 120)}` };
  } catch (e) {
    if (맥락깨짐(e)) { await 가라앉히기(page); return { pass: false, why: "the page reloaded itself while the script ran (e.g. a form submit without preventDefault) — the result was lost" }; }
    return { pass: false, why: `threw: ${String((e as Error).message ?? e).split("\n")[0].slice(0, 200)}` };
  }
}

/** 페이지 하나를 열어 확인한다. shotDir 이 있으면 화면을 png 로 남긴다. */
/** 12-03 **겉 한도** — 안에서 무엇이 멈추든(브라우저 켜기·대화창·닫기) 120초면 "못 잼" 으로 돌아오고 그 브라우저를 죽인다. 실측: 앱 안에서 7분+ 멈춤. */
export async function 화면보기(root: string, c: PageCheck, shotDir?: string, tag = "page"): Promise<PageResult> {
  const 잡이: { b?: any } = {};
  let 시계: ReturnType<typeof setTimeout> | undefined;
  const 넘침 = new Promise<PageResult>((res) => { 시계 = setTimeout(() => { try { 잡이.b?.process?.()?.kill("SIGKILL"); } catch { /* 이미 죽음 */ } res({ path: c.path, loaded: false, errors: [], text: "", unmeasured: "page check took over 120s" }); }, 120_000); });
  try { return await Promise.race([화면보기속(root, c, shotDir, tag, 잡이), 넘침]); } finally { clearTimeout(시계); }
}
async function 화면보기속(root: string, c: PageCheck, shotDir: string | undefined, tag: string, 잡이: { b?: any }): Promise<PageResult> {
  const exe = 브라우저경로();
  const out: PageResult = { path: c.path, loaded: false, errors: [], text: "" };
  if (!exe) { out.unmeasured = "no Edge/Chrome found"; return out; }
  const f = join(root, c.path);
  if (!existsSync(f)) { out.errors.push(`file not found: ${c.path}`); return out; }
  const b = await 켜기(); 잡이.b = b;
  if (!b) { out.unmeasured = "Edge/Chrome would not start"; return out; }
  // 12-03 전체 한도 — 어느 단계가 멈춰도(대화창·무한 루프) 90초면 브라우저를 닫고 "못 잼" 으로 돌아온다
  let 넘김 = false; const 시계 = setTimeout(() => { 넘김 = true; b.close().catch(() => {}); }, 90_000);
  try {
    const page = await b.newPage();
    page.on("pageerror", (e: unknown) => out.errors.push(`uncaught: ${String((e as Error)?.message ?? e).split("\n")[0].slice(0, 200)}`));
    page.on("console", (m: { type(): string; text(): string }) => { if (m.type() === "error") out.errors.push(`console.error: ${m.text().slice(0, 200)}`); });
    // 12-03 alert/confirm/prompt 가 뜨면 page.evaluate 가 **끝없이** 멈춘다(실측: 확인 단계 5분+). 사람이 "확인" 누른 것처럼 넘긴다.
    page.on("dialog", (d: { accept(): Promise<void> }) => { d.accept().catch(() => {}); });
    await page.goto(pathToFileURL(f).href, { waitUntil: "load", timeout: 20_000 });
    out.loaded = true;
    await new Promise((r) => setTimeout(r, 400));
    // 화면 점검(참고) — 시험 스크립트가 화면을 바꾸기 전, 처음 열린 그대로
    try {
      const a = await page.evaluate(점검식) as Omit<Audit, "overflowPx">;
      await page.setViewport({ width: 390, height: 800 }); await new Promise((r) => setTimeout(r, 200));
      const 넘침 = Number(await page.evaluate("Math.max(0, document.documentElement.scrollWidth - document.documentElement.clientWidth)")) || 0;
      await page.setViewport({ width: 1100, height: 760 }); await new Promise((r) => setTimeout(r, 150));
      out.audit = { ...a, overflowPx: 넘침 };
    } catch { /* 점검 실패는 못 잼 — 판정엔 안 섞는다 */ }
    if (c.script?.trim()) { out.script = await 돌리기(page, c.script); await 가라앉히기(page); }
    if (c.afterReload?.trim()) {
      await page.reload({ waitUntil: "load" });
      await 가라앉히기(page);
      out.reload = await 돌리기(page, c.afterReload);
      await 가라앉히기(page);
    }
    const 글 = async () => String(await page.evaluate("document.body ? document.body.innerText.slice(0, 3000) : ''"));
    try { out.text = await 글(); } catch (e) { if (!맥락깨짐(e)) throw e; await 가라앉히기(page); out.text = await 글(); }
    const png = await page.screenshot({ type: "png" }) as Uint8Array;
    out.shot = Buffer.from(png).toString("base64");
    if (shotDir) { mkdirSync(shotDir, { recursive: true }); const n = `${tag}.png`; writeFileSync(join(shotDir, n), png); out.shotFile = n; }
  } catch (e) {
    if (넘김) { out.unmeasured = "page check took over 90s"; return out; }
    out.errors.push(`could not open: ${String((e as Error).message ?? e).split("\n")[0].slice(0, 200)}`);
  } finally { clearTimeout(시계); await b.close().catch(() => {}); }
  return out;
}
