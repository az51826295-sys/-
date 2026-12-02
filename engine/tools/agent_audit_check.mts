/**
 * **화면 점검 자의 자** (12-03). 멀쩡한 페이지는 0·0·0, 고장 심은 페이지는 셋 다 잡히는지. AI 안 부름, 값 0.
 *   npx tsx engine/tools/agent_audit_check.mts
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { 화면보기 } from "../../packages/agent/src/browser";

let 실패 = 0;
const 봄 = (이름: string, 참: boolean, 덧 = "") => { console.log(참 ? "통과" : "실패", 이름, 덧); if (!참) 실패++; };
const 폴더 = mkdtempSync(join(tmpdir(), "rk-audit-"));
writeFileSync(join(폴더, "good.html"), `<!doctype html><meta name=viewport content="width=device-width"><body style="font:16px sans-serif;color:#111;background:#fff;margin:16px">
<h1>할 일</h1><p>대비가 충분한 글</p><button style="background:#1d1d1f;color:#fff;border:0;padding:6px">추가</button></body>`);
writeFileSync(join(폴더, "bad.html"), `<!doctype html><meta name=viewport content="width=device-width"><body style="font:14px sans-serif;background:#fff">
<p style="color:#bbb">흐린 글</p><div style="width:900px;height:20px;background:#eee"></div><img src="nope.png" alt="x"></body>`);
const g = await 화면보기(폴더, { path: "good.html" });
봄("멀쩡한 페이지: 넘침 0 · 깨진 그림 0 · 대비 부족 0", !!g.audit && g.audit.overflowPx === 0 && g.audit.brokenImages === 0 && g.audit.lowContrast === 0, JSON.stringify(g.audit));
const b = await 화면보기(폴더, { path: "bad.html" });
봄("심은 고장: 가로 넘침을 잡는다", !!b.audit && b.audit.overflowPx > 0, JSON.stringify(b.audit));
봄("심은 고장: 깨진 그림을 잡는다", !!b.audit && b.audit.brokenImages === 1);
봄("심은 고장: 흐린 글을 잡는다", !!b.audit && b.audit.lowContrast >= 1);
console.log(실패 ? `실패 ${실패}` : "전부 통과");
process.exit(실패 ? 1 : 0);
