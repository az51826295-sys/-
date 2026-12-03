/**
 * **화면 확인 자를 고장 재현으로 시험** (12-02). 모델 0 · 값 0.
 *   npx tsx engine/tools/agent_page_check.mts
 * 첫 실측에서 내 자가 "페이지가 스스로 다시 불러옴" 을 실패로 셌다. 그 모양을 일부러 만든 페이지 셋으로 잰다:
 *   ① 멀쩡한 할 일 페이지 → 열림·시험·새로고침 셋 다 통과여야 한다
 *   ② 추가 단추가 form submit 으로 페이지를 다시 부르는 것(preventDefault 없음) — localStorage 엔 남으니 새로고침 뒤 확인은 통과,
 *      자가 **"맥락이 깨졌다" 로 넘어지지 않아야** 한다
 *   ③ 심은 고장: 불러올 때 오류를 던지는 페이지 → "오류 없이 열린다" 가 **실패**여야 한다(자가 눈이 있나)
 */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { 화면보기 } from "../../packages/agent/src/browser";
const d = mkdtempSync(join(tmpdir(), "rk-page-"));
const 앱 = (제출: boolean) => `<!doctype html><meta charset="utf-8"><form id="f"><input id="t"><button id="add">추가</button></form><ul id="l"></ul><script>
const K="todos";const get=()=>{try{return JSON.parse(localStorage.getItem(K)||"[]")}catch{return[]}};
const draw=()=>{document.getElementById("l").innerHTML=get().map(x=>"<li>"+x+"</li>").join("")};
document.getElementById("f").addEventListener("submit",e=>{${제출 ? "" : "e.preventDefault();"}const v=document.getElementById("t").value.trim();if(!v)return;localStorage.setItem(K,JSON.stringify([...get(),v]));draw()});draw();</script>`;
writeFileSync(join(d, "good.html"), 앱(false));
writeFileSync(join(d, "submit.html"), 앱(true));
writeFileSync(join(d, "broken.html"), `<!doctype html><script>throw new Error("boom on load")</script><p>hi</p>`);
const 시험 = `document.getElementById("t").value="우유"; document.getElementById("add").click(); await new Promise(r=>setTimeout(r,100)); return document.querySelectorAll("#l li").length===1;`;
const 뒤 = `return [...document.querySelectorAll("#l li")].some(li=>li.textContent==="우유");`;
let 나쁨 = 0;
const 재기 = (n: string, ok: boolean, 본: unknown) => { if (!ok) 나쁨++; console.log(ok ? "통과" : "실패", n, ok ? "" : JSON.stringify(본)); };
const a = await 화면보기(d, { path: "good.html", script: 시험, afterReload: 뒤 });
재기("멀쩡한 페이지: 열림·시험·새로고침 모두 통과", a.loaded && !a.errors.length && !!a.script?.pass && !!a.reload?.pass, a);
const b = await 화면보기(d, { path: "submit.html", script: 시험, afterReload: 뒤 });
재기("스스로 다시 불러오는 페이지에서 자가 넘어지지 않는다(열림 오류 0)", b.loaded && !b.errors.some((e) => /could not open/.test(e)), b.errors);
재기("…그리고 새로고침 뒤 확인은 통과(저장은 됐다)", !!b.reload?.pass, b.reload);
const c = await 화면보기(d, { path: "broken.html" });
재기("심은 고장: 불러올 때 오류 → 오류로 잡힌다", c.errors.some((e) => /boom on load/.test(e)), c.errors);
// 12-03 확인창(confirm/alert)을 띄우는 페이지 — 예전엔 page.evaluate 가 끝없이 멈췄다(실측 5분+)
writeFileSync(join(d, "dialog.html"), `<!doctype html><ul id=l><li>a <button class=del>x</button></li></ul>
<script>document.querySelector(".del").onclick=e=>{ if(confirm("지울까요?")){ e.target.parentElement.remove(); alert("지웠어요"); } }</script>`);
const t0 = Date.now();
const e = await 화면보기(d, { path: "dialog.html", script: `document.querySelector(".del").click(); return document.querySelectorAll("#l li").length === 0` });
재기("확인창 띄우는 페이지: 멈추지 않고 '확인' 누른 것처럼 넘어간다", e.script?.pass === true && Date.now() - t0 < 30_000, { script: e.script, ms: Date.now() - t0, errors: e.errors });
console.log(나쁨 ? `실패 ${나쁨}건` : "전부 통과");
process.exit(나쁨 ? 1 : 0);
