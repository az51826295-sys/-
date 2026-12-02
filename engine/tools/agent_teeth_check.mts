/**
 * **이빨 자의 자** (12-03). 로키 에이전트의 `이빨()` 이 정말 이빨 있는 확인과 없는 확인을 가르는지 — AI 안 부름, 값 0.
 *   npx tsx engine/tools/agent_teeth_check.mts
 * ① 좋은 확인(node test.js 가 app.js 를 부른다) → app.js 를 비우면 잡힌다(1/1), 시험 파일은 안 비운다
 * ② **심은 고장: 이빨 없는 확인**(node -e "process.exit(0)") → 0/1 로 드러나야 한다
 * ③ 화면 확인: 페이지 스크립트가 app.js 의 함수를 쓴다 → 잡힌다
 * ④ 사람 폴더는 그대로(사본 지움·원본 내용 같음)
 */
import { mkdtempSync, writeFileSync, readFileSync, existsSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { 이빨 } from "../../packages/agent/src/run";

let 실패 = 0;
const 봄 = (이름: string, 참: boolean, 덧 = "") => { console.log(참 ? "통과" : "실패", 이름, 덧); if (!참) 실패++; };
const 허락 = async () => true, 안멈춤 = () => false;
const 폴더 = mkdtempSync(join(tmpdir(), "rk-teeth-"));
writeFileSync(join(폴더, "app.js"), "function add(a,b){return a+b}\nif (typeof module!=='undefined') module.exports={add};\n");
writeFileSync(join(폴더, "test.js"), "const {add}=require('./app.js');const assert=require('node:assert');assert.equal(add(2,3),5);console.log('ok')\n");
writeFileSync(join(폴더, "index.html"), "<!doctype html><html><body><p id=o></p><script src=app.js></script><script>document.getElementById('o').textContent=add(1,1)</script></body></html>");
const 앞 = readFileSync(join(폴더, "app.js"), "utf8");

const 계획 = (commands: string[], pages: { path: string; script: string; afterReload: string }[] = []) => ({ kind: "code", brief: "", commands, files: [], criteria: [], pages });

const a = await 이빨(폴더, ["app.js", "test.js"], 계획(["node test.js"]), 허락, 안멈춤);
봄("① 좋은 확인은 app.js 비운 걸 잡는다", a.planted === 1 && a.caught === 1, JSON.stringify(a.items));
봄("① 시험 파일(test.js)은 안 비운다", !a.items.some((x) => x.file === "test.js"));

const b = await 이빨(폴더, ["app.js"], 계획(['node -e "process.exit(0)"']), 허락, 안멈춤);
봄("② 심은 고장: 이빨 없는 확인은 0/1 로 드러난다", b.planted === 1 && b.caught === 0, JSON.stringify(b.items));

const c = await 이빨(폴더, ["app.js"], 계획([], [{ path: "index.html", script: "return document.getElementById('o').textContent === '2'", afterReload: "" }]), 허락, 안멈춤);
봄("③ 화면 확인도 잡는다", c.unmeasured === "no-machine-checks" ? false : c.caught === 1, JSON.stringify(c));

const d = await 이빨(폴더, ["README.md"], 계획(["node test.js"]), 허락, 안멈춤);
봄("못 잼: 코드 파일이 없으면 못 잼이라 말한다", d.unmeasured === "no-code-files");

봄("④ 원본 app.js 그대로", readFileSync(join(폴더, "app.js"), "utf8") === 앞);
const 남은 = existsSync(join(폴더, ".rookery", "teeth")) ? readdirSync(join(폴더, ".rookery", "teeth")) : [];
봄("④ 사본은 지웠다", 남은.length === 0, 남은.join(","));
console.log(실패 ? `실패 ${실패}` : "전부 통과");
process.exit(실패 ? 1 : 0);
