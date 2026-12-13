---
name: orchestra
description: Sets up and restarts an orchestrator setup in the Claude desktop app with built-in Claude Code tools only - one orchestrator session, guard sessions ("Wächter") with one /loop each, and child sessions ("Kinder") with their own worktree, all talking through ListAgents and SendMessage. Reads the project file .claude/orchestra.md (prefix, orchestrator tick, models, guards, rules) and offers a template when it is missing. Use when the user says "/orchestra", "orchestra", "Orchestrator-Setup", "richte den Orchestrator ein", "Wächter starten", "Kinder starten", "starte Kinder für BMI-123", "Loops neu starten", "starte die Loops neu" (also after an app or Mac restart), "Orchestra-Status", "stopp die Wächter". Needs a session in the Claude desktop app (start_session); not for herdr or cmux threads, and not for one-off subagents.
---

# orchestra

One orchestrator session per repository. Guard sessions run one `/loop` each and take jobs from the orchestrator. Child sessions work in their own worktree and report back by `SendMessage`. Everything uses the desktop app's `start_session` and Claude Code's cross-session messaging. No herdr, no cmux, no external tools.

Paths below use `${CLAUDE_SKILL_DIR}`, the folder containing this file.

## Commands

| Call | Effect |
|---|---|
| `/orchestra` | Setup and restart, idempotent: rename, settings, rules, missing guards, own tick, status |
| `/orchestra kinder <Auftrag> [<Auftrag> …]` | One child session per task, each with its own worktree |
| `/orchestra status` | Table of all sessions of this setup with role and state |
| `/orchestra stopp` | End guard loops and the own tick; list branches and worktrees, delete nothing |

A task is a Jira key (`BMI-1234`) or a short text in quotes (`"Login-Fehler fixen"`). Unquoted Jira keys count one each; other unquoted words form one task together.

## Step 0: Preconditions

1. Load the tools in one call:
   `ToolSearch` with `select:ListAgents,SendMessage,CronList,CronCreate,CronDelete,mcp__ccd_session__start_session,mcp__ccd_session_mgmt__set_session_title`.
   If `mcp__ccd_session__start_session` does not load, this session does not run in the desktop app. Say so: start the session in the Claude desktop app, not in a terminal. Stop.
2. Find the repository and the helper:

   ```bash
   REPO=$(git rev-parse --show-toplevel)
   ORCH="${CLAUDE_SKILL_DIR}/scripts/cli.ts"
   ```

   Call the helper as `node "$ORCH" …`; zsh does not split a command stored in a variable. Pass `--have` always as one quoted, comma-separated value, empty if ListAgents lists nothing: `--have "a,b"` or `--have ""`. The helper needs Node 22.18 or later. If `git rev-parse --git-dir` differs from `--git-common-dir`, this session sits in a worktree. Warn: the orchestrator belongs in the main checkout, because children cut their worktrees from here.
3. Read the config: `node "$ORCH" config --repo "$REPO"`.
   - Exit 3: no `.claude/orchestra.md`. Go to "New project file".
   - Exit 1: show the listed problems and stop.
   - Exit 0: JSON with `prefix`, `orchestratorName`, `modelChildren`, `modelGuards`, `tick`, `guards[]`, `rules`, `usesCodex`.

### Who started this turn

`start_session` with `initiation: "user_asked"` starts a session without a click only when the current turn runs on the user's own words. A typed `/orchestra …` counts. A turn started by a cron tick or by another session's message does not: the app refuses `user_asked`. Then call `start_session` with `initiation: "own_initiative"` and no `cwd`. That shows a card the user has to click. Tell the user this, and advise to start children from their own turn.

## /orchestra (setup and restart)

Run all steps every time. Each step checks first and changes only what is missing.

1. **Rename.** `mcp__ccd_session_mgmt__set_session_title` with `session_id: "self"` and `title: <orchestratorName>`. ListAgents and SendMessage address this session by that title (verified 13.12.2026). Without it the children cannot find the orchestrator. If the app asks the user to approve the title, say why it matters.
2. **Settings.** `node "$ORCH" settings --repo "$REPO"`. Status `created` or `added`: report the change. `conflict`: show the message, change nothing. Exit 1 (file is not plain JSON): show the message and continue with step 3.
3. **Rules.** `node "$ORCH" rules --repo "$REPO"` writes or refreshes the block between `<!-- orchestra:begin … -->` and `<!-- orchestra:end -->` in `CLAUDE.md`. Edit the rules in `.claude/orchestra.md`, never inside the block. `possibleDuplicates` lists lines outside the block that mention SendMessage, orchestrator or guards. Read them in context. Remove a line only when it states an orchestra rule the block now covers (for example an old rule naming a former orchestrator). Leave everything else and list it in the report.
4. **Commit check.** Child worktrees only see committed files. Run `git -C "$REPO" status --porcelain -- .claude/orchestra.md .claude/settings.json CLAUDE.md`. If anything is listed, say so in the report and suggest a commit. Do not commit on your own.
5. **Guards.** Call `ListAgents` and collect the names. Then `node "$ORCH" guards --repo "$REPO" --have "<name1,name2,…>"` returns the guards that are missing. For each one, call `start_session`:

   | Field | Value |
   |---|---|
   | `initiation` | `user_asked` (see "Who started this turn") |
   | `title`, `name` | `sessionName` |
   | `context` | `fresh` |
   | `use_worktree` | `false` (guards stay in the main checkout and change no code) |
   | `model` | `model`, omit when absent |
   | `prompt` | `loopCommand` |
   | `background` | Role, orchestrator name, marker and the guard rules, see below |

   Background for a guard:
   `Du bist der Wächter <sessionName> im Repo <REPO>. Der Orchestrator heißt <orchestratorName>, du erreichst ihn per SendMessage. Dein einziger /loop trägt den Marker <marker>. Regeln: <rules.guards>`

   For each guard that is already listed, send it by `SendMessage`:
   `Loop-Check von <orchestratorName>: Prüf per CronList, ob ein Job mit <marker> läuft. Fehlt er, starte <loopCommand>. Leg keinen zweiten an. Antworte mit "loop ok" oder "loop neu".`
   This restarts loops that ended with an app restart while the session stayed open.
6. **Codex.** Only if a guard has `usesCodex: true`: run `command -v codex`. Guards inherit the PATH of the desktop app, like this session. If the command finds nothing, report: "codex fehlt im PATH dieser Session; der Wächter <name> kann kein Codex-Review machen." Do not fix the PATH.
7. **Own tick.** `CronList`. If no job's prompt contains `tick.marker`, start the loop with the `Skill` tool: skill `loop`, args `<tick.interval> <tick.marker> <tick.prompt>`. If that skill is unavailable, use `CronCreate` with `recurring: true`, the same prompt and the interval as cron: `Nm` → `*/N * * * *`, `Nh` → `0 */N * * *`, `1d` → `0 8 * * *`. The helper only accepts intervals that cron repeats evenly.
8. **Status.** Run the status step below and end with its table plus one line per change made in steps 1 to 7.

## /orchestra kinder

1. Step 0, then setup step 1 (renaming again is harmless). Children report to `orchestratorName`.
2. If this turn was not started by the user's own words, use cards (see "Who started this turn").
3. `ListAgents`, then `node "$ORCH" children --repo "$REPO" --have "<names>" -- <task1> <task2> …`. It returns `name`, `duplicate` and, for Jira keys, `jiraKey` per task. Names are unique and at most 24 characters. `duplicate: true` means this Jira key already has a running child or appears twice in the call: skip it and report it.
4. For each child with `duplicate: false`, call `start_session`:

   | Field | Value |
   |---|---|
   | `initiation` | `user_asked` |
   | `title`, `name` | `name` |
   | `context` | `fresh` |
   | `use_worktree` | `true` |
   | `branch_name` | `name` |
   | `model` | `modelChildren`, omit when absent |
   | `prompt` | The task. With `jiraKey`: `Setz das Jira-Ticket <jiraKey> um. Lies es zuerst.` Then: `Melde dich per SendMessage bei <orchestratorName> bei einer Frage, einem Block und bei Abschluss.` |
   | `background` | `Du bist das Kind <name> im Repo <REPO>, in deinem eigenen Worktree. Der Orchestrator heißt <orchestratorName>. Regeln: <rules.children>` |

   The rules go into `background` as well as `CLAUDE.md`, because the worktree sees `CLAUDE.md` only as committed.
5. Report a short table: task, session name, model, started or card.

## /orchestra status

1. Step 0 (without renaming).
2. `ListAgents`, collect the names.
3. `claude agents --json --all | node "$ORCH" status --repo "$REPO" --have "<names>"` prints a table: session, role, kind, state, reachable by ListAgents. Configured guards that run nowhere show as `fehlt`.
4. `CronList`: add one line whether the own tick (`tick.marker`) runs.

Show the table as it is. Name sessions with state `fehlt`, and suggest `/orchestra` for them.

## /orchestra stopp

1. Step 0.
2. `CronList`, then `CronDelete` every job whose prompt contains `tick.marker`.
3. `ListAgents`. For each configured guard that is listed, `SendMessage`:
   `Stopp von <orchestratorName>: Lösch per CronDelete alle Jobs mit <marker> und leg keinen neuen an. Antworte mit "loop gestoppt".`
   The confirmations arrive later as messages.
4. List what remains, delete nothing:

   ```bash
   git -C "$REPO" worktree list | grep -- "-kind-"
   git -C "$REPO" branch --list "*<prefix>-kind-*"
   ```

5. Report: tick deleted or not found, stop sent to which guards, branch and worktree list. Sessions stay open. The user archives them in the app.

## New project file

When `.claude/orchestra.md` is missing:

1. Read `${CLAUDE_SKILL_DIR}/references/orchestra-template.md` and show its structure in a few lines.
2. Ask the user in one message for: prefix (suggest the repository folder name, at most 12 characters), tick interval and tick prompt (the template's prompt is the default), models for children and guards, and per guard name, interval and prompt. End the turn.
3. With the answers, write `.claude/orchestra.md` from the template. Keep its comments. Replace `mein-repo` everywhere with the prefix.
4. Run `node "$ORCH" config --repo "$REPO"` until it passes, then continue with `/orchestra`. The answer was the user's own turn, so `start_session` starts without a click.

## Limits

- **Autonomous starts need a click.** A tick or a child's message cannot start a session without the user. Start children from your own turn with `/orchestra kinder`.
- **Model ceiling.** `start_session` ignores a model above the orchestrator's own. Without `modell-*` the sessions run on the subagent default model (Sonnet in the test of 13.12.2026).
- **Loops live in open sessions.** A `/loop` runs only while its session is open and the app runs. After an app or Mac restart, open the orchestrator and run `/orchestra`. It starts missing guards and asks running guards to restart their loop.
- **Names are the address.** `ListAgents` lists every session on this Mac. The prefix keeps projects apart. Do not rename sessions of this setup by hand.
- **codex** may sit in a per-shell fnm path. The skill only reports a missing `codex`. It does not repair the PATH.
