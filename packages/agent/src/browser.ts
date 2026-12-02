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
  shot?: string; shotFile?: string; text: string; unmeasured?: string };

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
export async function 화면보기(root: string, c: PageCheck, shotDir?: string, tag = "page"): Promise<PageResult> {
  const exe = 브라우저경로();
  const out: PageResult = { path: c.path, loaded: false, errors: [], text: "" };
  if (!exe) { out.unmeasured = "no Edge/Chrome found"; return out; }
  const f = join(root, c.path);
  if (!existsSync(f)) { out.errors.push(`file not found: ${c.path}`); return out; }
  const b = await 켜기();
  if (!b) { out.unmeasured = "Edge/Chrome would not start"; return out; }
  try {
    const page = await b.newPage();
    page.on("pageerror", (e: unknown) => out.errors.push(`uncaught: ${String((e as Error)?.message ?? e).split("\n")[0].slice(0, 200)}`));
    page.on("console", (m: { type(): string; text(): string }) => { if (m.type() === "error") out.errors.push(`console.error: ${m.text().slice(0, 200)}`); });
    await page.goto(pathToFileURL(f).href, { waitUntil: "load", timeout: 20_000 });
    out.loaded = true;
    await new Promise((r) => setTimeout(r, 400));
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
    out.errors.push(`could not open: ${String((e as Error).message ?? e).split("\n")[0].slice(0, 200)}`);
  } finally { await b.close(); }
  return out;
}
