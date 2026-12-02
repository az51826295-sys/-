# Rookery Agent

**AI makes. Machines check. Rookery decides.** A desktop AI agent that works inside one folder on your computer.

```
npx rookery-agent
```

It opens an app window on your computer (nothing is hosted — the window talks to `127.0.0.1`).

## What happens when you give it a task

1. **Plan — checks are locked first.** Before any work, Rookery writes the brief and fixes how the result will be checked: commands that must exit 0, files that must exist, and a few criteria a reviewer decides by reading the result. Checks chosen after the work tend to pass whatever was made.
2. **Decide.** The Rookery judgment engine picks which AI does it and how many attempts it gets, and locks a predicted pass rate — so every decision can be scored later.
3. **Work.** The chosen AI reads and writes **only inside the folder you picked**. Every shell command waits for your **Allow** (or "allow all for this task").
4. **Check.** Machine checks first (they cost nothing and can't be talked into passing), then a reviewer reads the files against the locked criteria.
5. **Learn.** On a failure Rookery reads why it failed and chooses: try a different AI, keep the AI and change one thing, or stop. The lesson goes into your ledger and is read the next time a task of the same kind comes in.

## Your key, your ledger

- Uses **your OpenAI key**. It is stored only in `~/.rookery/agent/config.json` and sent only to OpenAI. Commands the agent runs do not get the key.
- The ledger (`~/.rookery/agent/ledger.json`) and the list of AIs (`seats.json`) are plain files on your computer — edit `seats.json` to change which models Rookery may pick.
- A typical small task costs a fraction of a cent to a few cents of your OpenAI credit.

Requires Node 20+ and Edge or Chrome (for the app window; otherwise it opens in your browser).
