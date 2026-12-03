#!/usr/bin/env node
/**
 * rookery-director — 손님 컴퓨터에서 도는 판단 엔진 MCP 서버(설치용 입구, 11-21).
 * 본체는 저장소의 `src/lib/director/server.ts` 를 그대로 묶는다(두 벌로 베끼지 않는다).
 *
 *   npx rookery-director        → MCP 서버(클로드 코드·커서에 꽂는 판단 엔진)
 *   npx rookery-director app    → 로키 에이전트 PC 앱(12-02). npm 의 'rookery-agent' 이름은 남의 것이라 여기 함께 싣는다(사장님 결정).
 *
 * 판단자는 손님의 OpenAI 열쇠로 부른다 — 우리 서버를 거치지 않는다(BYOK).
 */
import { homedir } from "node:os";
import { join } from "node:path";
import { startDirectorServer } from "../../../src/lib/director/server";
import { makeOpenAIBrain } from "../../../src/lib/director/openaiBrain";
import { costOf } from "../../../src/lib/costs/pricing";

const VERSION = "0.5.5";
if (process.argv[2] === "app") {
  await import("../../agent/src/main");
} else {
  if (process.argv.includes("--version")) { console.error(`rookery-director ${VERSION}`); process.exit(0); }
  startDirectorServer({
    home: process.env.DIRECTOR_HOME || join(homedir(), ".rookery", "director"),
    brainModel: process.env.DIRECTOR_BRAIN || "gpt-5.6-luna",
    preset: process.env.DIRECTOR_PRESET,
    makeBrain: async (model) => makeOpenAIBrain(model),
    meter: (u) => costOf({ backend: u.model, inputTokens: u.inputTokens, outputTokens: u.outputTokens }),
    // 판매 주소는 license.ts 의 SALE 한 곳. 환경변수는 시험용 덮어쓰기.
    license: { validateUrl: process.env.DIRECTOR_LICENSE_VALIDATE_URL, buyUrl: process.env.DIRECTOR_BUY_URL },
    licenseKey: process.env.ROOKERY_LICENSE,
    version: VERSION,
  });
}
