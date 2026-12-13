# schmidbauer-mktplc

Claude Code plugins by Matze Schmidbauer.

| Plugin | What it does |
|---|---|
| [codex-review](plugins/codex-review) | Code review by OpenAI Codex in two stages: one model finds issues and quotes the code, a second model checks each finding against the repository. |
| [design-audit](plugins/design-audit) | Audits a live website's design and perception with browser measurements and a simulated glance test (design-audit), and builds UI against the same rules (design-build). |
| [no-ai-slop](plugins/no-ai-slop) | Writing rules against AI-sounding prose and made-up facts, with pattern catalogues for English and German. |
| [orchestra](plugins/orchestra) | Runs an orchestrator, guard sessions with one `/loop` each, and child sessions in their own worktree in the Claude desktop app, with built-in tools only. |
| [wakemux](https://github.com/mschmdb/wakemux) | Runs side tasks as Claude Code threads in cmux worktrees that report back to the main session. |

## Install

In Claude Code:

```
/plugin marketplace add mschmdb/schmidbauer-mktplc
/plugin install codex-review@schmidbauer-mktplc
```

Single skills also work with other agents through the `skills` CLI:

```
npx skills add mschmdb/schmidbauer-mktplc --skill design-audit
```

## License

MIT, see [LICENSE](LICENSE). `no-ai-slop` includes material under Apache-2.0, see its [NOTICE](plugins/no-ai-slop/NOTICE).
