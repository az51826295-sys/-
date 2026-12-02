# rookery-director

**AI makes. Machines check. Director decides.**

**Spend less on your agents.** In our test (10 small web-game and tool tasks, one run), letting Director pick the AI for each task cost **11.8x less** than sending every task to one expensive AI — and passed **10/10** hidden tests vs **9/10**. The judge's own cost is included.

Agents will do the work. Someone has to judge the agents.

- **Agents are becoming the default.** Each one picks an AI, hands off work, and takes back a result — and nobody checks whether that result is right. Director is that check.
- **Algorithms and AI complete each other.** A machine check (tests, a linter, an image gate) goes first, costs $0, and wins when it speaks. AI judgment is used only where no machine can measure.
- **Your ledger compounds.** Once a kind of task is proven, the ledger answers for $0.

A judgment engine for AI agents and the people who run several AIs. For each task it decides **which AI** and **how much effort**,
**locks a pass prediction before the work runs**, then scores itself when you report the result.
If the work fails, it escalates one step up; once a kind of task is proven, it answers from your ledger for $0
and occasionally tries a cheaper AI.

Runs locally as an MCP server. Your API key, your ledger file (`~/.rookery/director`). We run no server: the only calls out are the judge (your key) and, past the free tier, one license check a day with Polar.

Site: https://az51826295-sys.github.io/rookery-director/

```
claude mcp add rookery-director -- npx rookery-director
```

Tools: `director_decide` · `director_record` · `director_check` · `director_outcome` · `director_scorecard`.

**Desktop agent app (0.5.0): `npx rookery-director app`.** Opens an app window on your computer. Give it a folder and a task: Rookery first shows **how the result will be checked** (commands that must exit 0, files that must exist, pages opened in a real browser with clicks and a reload, criteria a reviewer reads) — you can edit them, then they are locked. The chosen AI works only inside that folder, risky commands wait for your OK, and you get a **receipt**: checks passed, Rookery's prediction vs. the result, cost, time, screenshots. Uses your OpenAI key, stored only on your computer.

**Windows, no Node needed:** [download Rookery-windows.zip](https://github.com/az51826295-sys/rookery-director/raw/main/download/Rookery-windows.zip) (34 MB) → unzip → double-click `Rookery.cmd`. It bundles the official signed Node.js runtime. The app tells you when a new version is out; unzip the new one over the old folder (your ledger and settings live in `~/.rookery` and stay).

**Learning loop (0.4.0): a failure becomes a lesson.** When `director_record` gets a fail, the director reads the whole chain of attempts on that task and picks one of three moves: change the **seat** (escalate to a stronger AI), change the **design** (same AI, change one thing in the brief — returned as a new decision to run), or **stop** (the approach itself is wrong; don't spend more). Each move comes with a one-line lesson, saved in your ledger and shown to later `director_decide` calls of the same kind — so the next brief starts from what failed last time.

**`director_outcome` (0.4.0): did it do its job?** pass/fail only says the output passed its checks. Attach the real-world number afterwards (visitors, sign-ups, sales, replies) and later decisions of the same kind see it.

**`director_check` (0.3.0): accept a result, or escalate?** Pass the decision id, the working AI's own confidence, and — if you ran one — a machine check (tests, a linter, an image-similarity gate). A machine verdict wins and costs $0. Otherwise the confidence is compared to a threshold calibrated on *your* ledger, because AIs report confidence higher than they hit. In our test ("same painter?" on 45 held-out public painting pairs, one run): machine gate first + calibrated confidence + escalation scored 93.3% vs. 91.1% for the expensive AI alone, at 31% of its cost.
Env: `OPENAI_API_KEY` (the judge), `DIRECTOR_BRAIN` (default `gpt-5.6-luna`), `DIRECTOR_HOME`, `DIRECTOR_PRESET` (`claude-code` | `openai`).

## Pricing

Free: 10 decisions per month (recording results, checks and the scorecard are always free).
Pro: $9/month, unlimited — put the license key you receive in `ROOKERY_LICENSE`.
Buy Pro: https://buy.polar.sh/polar_cl_cuSeGkTUEXDjdTS7a6wtjl6vndt1wWB0spc771qTnXV
