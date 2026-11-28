import type { Metadata } from "next";
import { langFromCookie } from "@/lib/dot/langServer";
import { createServiceClient } from "@/lib/supabase/service";
import { KIND_LABEL, LOOP_MIN, loopState, type LoopState } from "@/lib/loop/ledger";

/**
 * **루프** (11-29 사장님 이름 · "엔진 융합한 거 웹 형태로").
 * 만들기 · 판단 · 예측 · 배우기 넷이 도트 작업실에서 실제로 도는 숫자를 그대로 보여 준다. 숫자는 장부(`src/lib/loop/ledger.ts`)에서 바로 읽는다.
 * 만드는 방식(모델·기법)은 쓰지 않는다(홍보 규칙) — 무엇이 몇 판 돌았고 맞혔나만.
 */
export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "Loop — make · judge · predict · learn",
  description: "An engine that predicts before it makes, checks what it made, and learns from the gap.",
};

const pct = (x: number) => `${Math.round(x * 100)}%`;

export default async function LoopPage() {
  const en = (await langFromCookie()) === "en";
  const t = (ko: string, e: string) => (en ? e : ko);
  let s: LoopState | null = null;
  try { s = await loopState(createServiceClient()); } catch { s = null; }
  const pass = s ? s.kinds.reduce((a, k) => a + k.pass, 0) : 0;
  const scored = s?.kinds.filter((k) => k.brier !== null) ?? [];
  const brierAll = s && s.total ? s.kinds.reduce((a, k) => a + (k.brier ?? 0) * k.n, 0) / s.total : null;

  return (
    <div className="lp">
      {/* eslint-disable-next-line @next/next/no-css-tags */}
      <link rel="stylesheet" href="/fonts/galmuri.css" />
      <style>{CSS}</style>
      <header>
        <h1>{t("루프", "Loop")}</h1>
        <p>{t("만들기 전에 맞혀 보고, 만든 걸 스스로 재고, 빗나간 만큼 배우는 엔진.", "An engine that predicts before it makes, checks what it made, and learns from the miss.")}</p>
      </header>

      <ol className="ring">
        <li>
          <b>1 · {t("예측", "Predict")}</b>
          <span>{t("만들기 전에 통과 확률을 먼저 적는다", "Writes down the odds of passing before it starts")}</span>
          <em>{s && s.kinds[0] ? `${t("다음", "next")} ${pct(s.kinds[0].nextP)}` : t("판 없음", "no runs")}</em>
        </li>
        <li>
          <b>2 · {t("만들기", "Make")}</b>
          <span>{t("글 한 줄 → 도트 캐릭터 · 걷기 · 4방향", "One line → pixel character · walk · 4 directions")}</span>
          <em>{s ? `${s.total}${t("판", " runs")}` : "—"}</em>
        </li>
        <li>
          <b>3 · {t("판단", "Judge")}</b>
          <span>{t("사람 눈 대신 기계 자로 통과/실패", "Machine rulers decide pass or fail, not a vibe")}</span>
          <em>{s && s.total ? `${t("통과", "pass")} ${pct(pass / s.total)}` : "—"}</em>
        </li>
        <li>
          <b>4 · {t("배우기", "Learn")}</b>
          <span>{t("빗나간 만큼 다음 예측과 규칙 숫자를 고친다", "Uses the miss to fix the next prediction and one rule number")}</span>
          <em>{t(`걷기 시도 최대 ${s?.walk.max ?? 3}번`, `walk tries ≤ ${s?.walk.max ?? 3}`)}</em>
        </li>
      </ol>

      <section>
        <h2>{t("예측이 맞고 있나", "Is the prediction getting better?")}</h2>
        <p className="sub">{t("브라이어 점수 — 낮을수록 잘 맞힌 것. 아무것도 모르고 50%로만 찍으면 0.25.", "Brier score — lower is better. Guessing 50% every time scores 0.25.")}</p>
        {brierAll === null ? <p className="none">{t("아직 판이 없다 — 첫 판부터 적는다.", "No runs yet — it starts counting from the first one.")}</p> : (
          <p className="big">{brierAll.toFixed(3)} <small>{t("(모름 0.250)", "(no-knowledge 0.250)")}</small></p>
        )}
        {scored.length > 0 && (
          <table>
            <thead><tr><th>{t("일", "Job")}</th><th>{t("판", "Runs")}</th><th>{t("통과", "Pass")}</th><th>{t("다음 예측", "Next")}</th><th>{t("앞 절반 → 뒤 절반", "1st half → 2nd half")}</th></tr></thead>
            <tbody>
              {scored.map((k) => (
                <tr key={k.kind}>
                  <td>{t(KIND_LABEL[k.kind]?.ko ?? k.kind, KIND_LABEL[k.kind]?.en ?? k.kind)}</td>
                  <td>{k.n}</td><td>{pct(k.pass / k.n)}</td><td>{pct(k.nextP)}</td>
                  <td>{k.brierFirst !== null && k.brierLast !== null ? `${k.brierFirst.toFixed(3)} → ${k.brierLast.toFixed(3)}` : t("판이 적어 아직", "too few runs")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section>
        <h2>{t("배우기가 바꾼 것", "What learning changed")}</h2>
        <p>{t("걷기는 한 판에 최대 3번 다시 그린다. 늦은 시도가 ", "Walk redraws up to 3 times. If a late try never rescues a pass in ")}{LOOP_MIN}{t("판 넘게 한 번도 통과를 살리지 못하면 그 시도를 뺀다 — 같은 결과에 돈만 나가니까.", "+ runs, that try is dropped — it only costs money.")}</p>
        <p className="why">{s ? s.walk.why : "—"}</p>
        {s && s.walk.n > 0 && <p className="sub">{t(`통과한 시도: 1번째 ${s.walk.byTry[0]} · 2번째 ${s.walk.byTry[1]} · 3번째 ${s.walk.byTry[2]}`, `Passed on try: 1st ${s.walk.byTry[0]} · 2nd ${s.walk.byTry[1]} · 3rd ${s.walk.byTry[2]}`)}</p>}
        <p className="sub">{t("코드는 스스로 못 바꾼다. 숫자 하나만, 근거가 쌓였을 때만.", "It can't rewrite its own code — only one number, and only with enough evidence.")}</p>
      </section>

      {s && s.recent.length > 0 && (
        <section>
          <h2>{t("최근 판", "Recent runs")}</h2>
          <ul className="recent">
            {s.recent.map((r, i) => (
              <li key={i} className={r.ok ? "ok" : "no"}>
                <span>{t(KIND_LABEL[r.kind]?.ko ?? r.kind, KIND_LABEL[r.kind]?.en ?? r.kind)}</span>
                <span>{t("예측", "pred")} {pct(r.p)}</span>
                <b>{r.ok ? t("통과", "pass") : t("실패", "miss")}</b>
              </li>
            ))}
          </ul>
        </section>
      )}

      <a className="go" href="/pixel?from=loop">{t("도트 작업실에서 루프 돌려 보기 →", "Run the loop in Pixel Studio →")}</a>
      <footer>{s?.since ? t(`첫 판 ${s.since.slice(0, 10)} · 숫자는 장부에서 바로 읽는다`, `first run ${s.since.slice(0, 10)} · numbers read live from the ledger`) : t("숫자는 장부에서 바로 읽는다", "Numbers are read live from the ledger")}</footer>
    </div>
  );
}

const CSS = `
:root{--bg:#14121a;--card:#1f1c28;--ink:#ece8f4;--dim:#9a93ab;--acc:#ffb84d;--ok:#6fd38a;--no:#ef7a7a;--line:#2e2a3a}
body{background:var(--bg)}
.lp{max-width:760px;margin:0 auto;padding:28px 16px 48px;color:var(--ink);font-family:"Galmuri11",system-ui,sans-serif;line-height:1.55}
.lp header h1{font-size:40px;margin:0;color:var(--acc);letter-spacing:2px}
.lp header p{margin:6px 0 22px;color:var(--dim)}
.ring{list-style:none;padding:0;margin:0 0 28px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}
.ring li{background:var(--card);border:2px solid var(--line);padding:12px;display:flex;flex-direction:column;gap:4px}
.ring b{color:var(--acc)} .ring span{font-size:13px;color:var(--dim)} .ring em{font-style:normal;font-size:20px}
.lp section{background:var(--card);border:2px solid var(--line);padding:14px;margin-bottom:14px}
.lp h2{font-size:17px;margin:0 0 6px}
.sub{font-size:12px;color:var(--dim);margin:4px 0}
.none{color:var(--dim)}
.big{font-size:30px;margin:6px 0} .big small{font-size:13px;color:var(--dim)}
.why{color:var(--acc)}
table{width:100%;border-collapse:collapse;font-size:13px;margin-top:8px}
th,td{text-align:left;padding:5px 4px;border-bottom:1px solid var(--line)} th{color:var(--dim);font-weight:normal}
.recent{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:4px;font-size:13px}
.recent li{display:grid;grid-template-columns:1fr auto auto;gap:10px}
.recent li.ok b{color:var(--ok)} .recent li.no b{color:var(--no)}
.go{display:block;text-align:center;background:var(--acc);color:#1b1408;padding:12px;font-weight:bold;text-decoration:none;margin:20px 0 10px}
.lp footer{font-size:11px;color:var(--dim);text-align:center}
@media (max-width:520px){.ring{grid-template-columns:1fr}.lp header h1{font-size:32px}}
`;
