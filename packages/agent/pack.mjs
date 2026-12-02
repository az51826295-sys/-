/**
 * **로키 에이전트 꾸리기** (12-02).  node packages/agent/pack.mjs
 *   dist/agent.mjs          — npm 용(의존은 밖에)
 *   dist/Rookery/           — 윈도 들고 다니는 폴더: runtime\node.exe(OpenJS 서명 그대로) + app\rookery-agent.cjs(전부 묶음) + Rookery.cmd
 *   dist/Rookery-windows.zip
 *
 * .exe 한 개(Node SEA)로 묶었더니 **이 PC 의 윈도 앱 제어(스마트 앱 컨트롤)가 막았다** — 서명 없는 실행 파일은 경고가 아니라 차단된다.
 * 그 보호를 끄지 않는다. 그래서 서명된 node.exe 를 손대지 않고 쓰고, 우리 것은 스크립트로 싣는다(인터넷 표시를 붙여도 돈다 — 12-02 확인).
 * 진짜 .exe 는 코드 서명(값이 든다)을 산 뒤에.
 */
import { execFileSync } from "node:child_process";
import { cpSync, mkdirSync, rmSync, writeFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
const here = dirname(fileURLToPath(import.meta.url)), dist = join(here, "dist");
const esbuild = join(here, "..", "..", "node_modules", ".bin", process.platform === "win32" ? "esbuild.cmd" : "esbuild");
const 공통 = ["src/main.ts", "--bundle", "--platform=node", "--loader:.html=text", "--minify-whitespace", "--minify-syntax", "--legal-comments=none", "--log-level=warning"];
execFileSync(esbuild, [...공통, "--format=esm", "--packages=external", "--outfile=dist/agent.mjs"], { cwd: here, stdio: "inherit", shell: true });
execFileSync(esbuild, [...공통, "--format=cjs", "--target=node22", "--outfile=dist/sea.cjs"], { cwd: here, stdio: "inherit", shell: true });
if (process.platform === "win32") {
  const 폴더 = join(dist, "Rookery");
  for (const d of ["runtime", "app"]) mkdirSync(join(폴더, d), { recursive: true });
  cpSync(process.execPath, join(폴더, "runtime", "node.exe"));
  cpSync(join(dist, "sea.cjs"), join(폴더, "app", "rookery-agent.cjs"));
  writeFileSync(join(폴더, "Rookery.cmd"), '@echo off\r\ntitle Rookery\r\n"%~dp0runtime\\node.exe" "%~dp0app\\rookery-agent.cjs" %*\r\n');
  cpSync(join(here, "README-windows.txt"), join(폴더, "README.txt"));
  rmSync(join(dist, "Rookery-windows.zip"), { force: true });
  execFileSync("powershell.exe", ["-NoProfile", "-Command", `Compress-Archive -Path '${폴더}' -DestinationPath '${join(dist, "Rookery-windows.zip")}' -CompressionLevel Optimal`], { stdio: "inherit" });
}
console.log("꾸림:", dist);
