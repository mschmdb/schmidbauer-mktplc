# orchestra

A Claude Code skill that runs an orchestrator setup in the Claude desktop app, with built-in tools only:

- one **orchestrator** session per repository, with its own tick (`/loop`),
- **guard** sessions ("Wächter"), each with exactly one `/loop`, that take jobs from the orchestrator,
- **child** sessions ("Kinder"), each in its own git worktree, that report back by `SendMessage`.

The setup lives in `.claude/orchestra.md` in your repository. The skill offers a commented template when the file is missing.

## Requirements

- Claude Code 2.1.346 or later, in a session of the **Claude desktop app**. A terminal session lacks `start_session`.
- Node 22.18 or later for the helper script.
- Optional: the [codex-review](../codex-review) plugin and the Codex CLI, if a guard runs Codex reviews.

## Install

```
/plugin marketplace add mschmdb/schmidbauer-mktplc
/plugin install orchestra@schmidbauer-mktplc
```

## Use

| Call | Effect |
|---|---|
| `/orchestra` | Setup and restart: names the session, sets `crossSessionInbound: accept`, writes the rules into `CLAUDE.md`, starts missing guards, starts the own tick, shows a status table. Safe to repeat, also after an app or Mac restart. |
| `/orchestra kinder BMI-12 "Login fixen"` | One child session per task, each with its own worktree. |
| `/orchestra status` | Sessions of this setup with role and state. |
| `/orchestra stopp` | Ends guard loops and the own tick. Lists branches and worktrees, deletes nothing. |

Sessions are named `<prefix>-orchestrator`, `<prefix>-w-<guard>` and `<prefix>-kind-<task>`. `ListAgents` shows every session on the Mac, so the prefix keeps projects apart.

## Limits

- The app starts a session without a click only when the turn runs on your own words. A tick or a child's message gets a card you have to click. Start children yourself with `/orchestra kinder`.
- `start_session` does not go above the orchestrator's model.
- A `/loop` runs only while its session is open. After a restart, run `/orchestra` again.

## Development

```
cd skills/orchestra/scripts
pnpm install
pnpm test
pnpm typecheck
```
