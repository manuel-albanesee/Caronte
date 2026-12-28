<div align="center">

# Caronte

**Multi-agent orchestration for Claude Code**

**[Visit the Caronte website](https://manuel-albanesee.github.io/Caronte/)** · [Try the interactive demo](https://manuel-albanesee.github.io/Caronte/#demo)

[Model routing](#model-routing) · [Context engineering](#context-engineering) · [Verification](#verification-and-recovery) · [Isolation](#agent-isolation) · [Observability](#observability) · [Install](#quick-start) · [Italiano](README.it.md)

</div>

Caronte gives Claude Code a project-level **agent harness**. You describe the change. A coordinator splits the work among specialists, decides which model and tools each one needs, and checks their patches against Git and test results. Hooks enforce the rules at the point where an agent starts or calls a tool.

> A CI build fails after a parser change. Should the most expensive model read the entire build log, find the failing test, write the fix and review its own patch?

## Model routing

The [routing policy](.claude/routing/policy.json) sets a **model ceiling** for each task class. Here is how the coordinator could split that build failure.

| Assignment | Specialist’s job | Model ceiling |
| --- | --- | --- |
| Research | Trace the failure to a trailing newline in the input. Read only. | Haiku |
| Implementation | Patch the parser and add a regression test. | Sonnet |
| Independent review | Check whether the patch also strips meaningful whitespace. | Sonnet |
| Design decision | Decide whether to change the input contract across all clients. | Opus |

The last step only matters if the fix changes the contract. A cheaper model can handle any step within its ceiling. Going above the ceiling requires a reason. Before delegation, a hook checks the assignment for a goal, evidence, constraints, expected output and a verification plan.

## Context engineering

**Skill retrieval & MCP.** [FastSkillRetrieval](https://github.com/manuel-albanesee/FastSkillRetrieval) indexes installed skills, agents and commands locally. A BM25 search narrows the ECC catalogue to candidates for the current task. Through the `fsr` MCP server, agents can inspect a match and load its instructions on demand. The full catalogue stays out of the prompt.

**Token budget.** Headroom manages context as a proxy for Claude Code. The Headroom proxy compresses tool output, then Caronte can further condense build and test logs. The kit also sets turn limits by role. Its research profile gets five turns, while its Sonnet implementation profile gets twelve.

**Local PTC by default.** Use native tools (Read, Grep, Glob) for single lookups; when one Read or Grep is not enough, read-only agents without Bash (ricerca-haiku, Explore, decisione-opus, ECC reviewers) can use the local `ptc` MCP server (`mcp__ptc__ptc_run`) for three recipes only: `icm_summary`, `file_stats` and `multi_grep`. Only the final result enters the context. The server rejects other recipes and free-form plans with `E_SCOPE` (they remain in the CLI, for debugging and benchmarks). The coordinator never uses `ptc_run` (denied, `ptc_scope`): it delegates the aggregation to ricerca-haiku or uses native tools. Agents with Bash and unknown agents are denied. There is no numeric threshold (the A/B benchmark showed no token saving), and `ptc_run` validates internally, so `ptc_validate` is not needed first. Install and update register it by default; set `CARONTE_PTC_MCP=off` to opt out. The Anthropic API's own programmatic tool calling stays opt-in. Recipes and switches: [docs/Caronte_PTC_Ricette.md](docs/Caronte_PTC_Ricette.md).

## Verification and recovery

**What if the agent changes the parser after the test passes?** Caronte fingerprints the declared files and test inputs. A change to any of them invalidates the receipt. The coordinator needs a fresh result for the patch under review.

1. **Before editing**, the coordinator records the current files, including uncommitted changes, without touching your Git staging area.
2. **During implementation**, one worker at a time writes in the worktree and runs the targeted tests in the plan.
3. **During review**, the coordinator reads the actual diff, including the test assertions, and checks the receipt before running the full suite.

**Long-running tasks.** [ICM](.claude/routing/ICM.md) records each stage’s inputs, outputs and checks in a manifest. After an interruption, a new session can identify which checks still hold and where to resume. Claude Code blocks completion of linked tasks until the corresponding stage has a valid receipt.

## Agent isolation

**GateGuard** checks the original Bash command before the command runs. Read-only specialists can inspect a patch without editing it. For stronger separation, optional sandboxing supports Sandlock on Linux and MXC on Windows, with network access denied by default in isolated mode.

**Permissions.** Installation adds 9 minimal rules to `.claude/settings.local.json`: `delivery.cjs plan|review|handoff` run without a prompt, while `apply` and Git commands with `--output`, which write files, ask first. Your own rules are untouched, and older kit rules are removed on update.

**Worker isolation is off by default.** Check `caronte isolate status` before relying on confinement. Read the [tested configurations and limitations](docs/Caronte_Dossier_Accettazione_Isolamento.md) before enabling either backend. With full ECC, Caronte warns you once per session when you delegate without a plan to an agent it does not ship: nothing is blocked, and the notice suggests enabling isolation. On Windows, run Caronte in WSL2 with Sandlock: the MXC backend does not yet run isolated deliveries.

## Observability

Open `/caronte-panel` in Claude Code to see active subagents, progress and estimated costs. The local dashboard lets you compare the size of build and test output before and after filtering. Use those measurements to see how much log text reached the model in your own project.

<details>
<summary>View the subagent panel with activity, token usage and estimated costs</summary>

![Subagent activity and project totals](docs/images/caronte-subagent-panel.png)

</details>

## Quick start

You need Git, Node.js 22+ with npm, Claude Code 2.1.327+ and Python 3.13. Headroom 0.46.0 is installed if missing, and an existing one (PATH, uv, pip) is reused. A standalone RTK hook in your settings is removed on install and update, leaving a `.bak` copy next to user settings.

**1. Link the CLI once.** Keep this clone on disk. The command points to it.

```sh
git clone https://github.com/manuel-albanesee/Caronte.git
cd Caronte
npm link
```

**2. Open a terminal at the root of the project you want to work on.** Preview the changes, install the kit, then check the installation.

```sh
caronte install-project --dry-run
caronte install-project
caronte install-project --verify
```

Look for `"verified": true` in the JSON output. If it says `false`, check `changed` and the Headroom, FSR, `gateGuard`, `rtkHooks`, TLA+ and Z3 (`formal`) entries in the report. Resolve any errors, then repeat installation and verification.

**3. Start Claude Code from the same project.**

```sh
caronte start
```

The first session builds the local search index in the background. This can take a few minutes.

## Project settings

**Local telemetry is on by default.** Run `/caronte-telemetry-off` in Claude Code to disable it for this worktree or `/caronte-telemetry-on` to restore it. To inspect usage, run `node .claude/routing/telemetry.cjs dashboard` from the project root.

**Project files.** Installation configures Claude Code in `.claude/` and registers the `fsr` MCP server in `.mcp.json`. FSR read tools run without a prompt. Operator tools require confirmation. Local dependency data lives in the Git-ignored `.caronte/` directory.

## Updates

Run `git pull --ff-only` in the **Caronte clone**. The next `caronte start` in an installed project picks up the new revision. To apply it immediately and update managed dependencies, close active sessions and run `caronte update` in the **target project**.

To put the project files back as they were before the last installation, run `caronte rollback` in the project; add `--dry-run` to preview it. Codes and limits are in [Formal checks (Italian)](docs/Caronte_Formale.md).

## Documentation

- [Italian user guide](GUIDA.md) · [Technical overview](TECHNICAL.md) · [Dependencies](DIPENDENZE.md)
- [Delivery and review](.claude/routing/CONSEGNA.md) · [Telemetry](TELEMETRY.md) · [Verification record](VERIFICA.md)

## License

The [Caronte Source-Available License v2.0](LICENSE) allows development, testing, builds and CI/CD for private and commercial projects with attribution. Running Caronte as part of a paid product or service requires a separate written commercial license from [Manuel Albanese](https://github.com/manuel-albanesee). See [third-party notices](NOTICE.md).

> Developed with [Caronte](https://github.com/manuel-albanesee/Caronte) by Manuel Albanese (@manuel-albanesee).
