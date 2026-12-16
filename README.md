<div align="center">

# Caronte

**Orchestrate Claude Code subagents and verify their changes against Git and test results.**

[Quick start](#quick-start) · [Example](#example) · [Documentation](#documentation) · [Italiano](README.it.md)

</div>

A subagent fixes a parser, runs the test, then edits the parser again. Does the passing test still count?

Caronte records which files the test covered and fingerprints their contents. If a tracked input changes, the coordinator needs a fresh result before it can accept the work. You can review the patch separately from edits you had already made.

## Quick start

You need Git, Node.js 22+ with npm, Claude Code 2.1.327+ and Python 3.13. On Windows, the installer uses WinGet if RTK is missing.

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

Look for `"verified": true` in the JSON output. If it says `false`, check `changed` and the Headroom, FSR and RTK entries in the report. Resolve any errors, then repeat installation and verification.

**3. Start Claude Code from the same project.**

```sh
caronte start
```

The first session builds the local search index in the background. This can take a few minutes.

## Example

In a TypeScript project using Vitest, try a request like this one.

> Update `src/parser.ts` to accept a trailing newline. Add a regression test in `tests/parser.test.ts`. Keep the public API unchanged and show me the diff and the test result.

| Step | What happens |
| --- | --- |
| Plan | The coordinator records the current contents of both files, including uncommitted edits. Your Git staging area stays intact. |
| Delegate | A hook checks the brief, specialist and model. Only one worker at a time gets a write assignment in this worktree. |
| Test | The worker runs the targeted Vitest test. The receipt includes fingerprints for the declared files and any extra inputs, such as `vitest.config.ts`. |
| Review | The coordinator inspects the diff, including the test itself, and checks the receipt against the current files before running the full suite. |

**Review still matters.** A current receipt tells you which inputs were tested. Read the assertion to see whether it actually checks the parsed value or merely checks that the parser did not throw.

## Inside a session

- **Routing.** [FastSkillRetrieval](https://github.com/manuel-albanesee/FastSkillRetrieval) searches a local index of skills, agents and commands. The coordinator picks a specialist from the results. Project policy limits the model for each task class and requires a reason for escalation.
- **Context.** Headroom wraps Claude Code. RTK filters shell output before it reaches the conversation. ECC supplies specialist profiles and GateGuard checks sensitive actions.
- **Recovery.** Caronte divides work into [ICM stages](.claude/routing/ICM.md). After an interruption, a new session can use the saved checks to identify where to resume.

<details>
<summary>View the subagent panel with activity, token usage and estimated costs</summary>

![Subagent activity and project totals](docs/images/caronte-subagent-panel.png)

</details>

## Project settings

**Local telemetry is on by default.** Run `/caronte-telemetry-off` in Claude Code to disable it for this worktree or `/caronte-telemetry-on` to restore it. To inspect usage, run `node .claude/routing/telemetry.cjs dashboard` from the project root.

**Worker isolation is off by default.** Check `caronte isolate status` before relying on confinement. Support for Sandlock on Linux and MXC on Windows depends on the host. Read the [tested configurations and limitations](docs/Caronte_Dossier_Accettazione_Isolamento.md) before enabling either backend.

**Project files.** Installation configures Claude Code in `.claude/` and registers the `fsr` MCP server in `.mcp.json`. FSR read tools run without a prompt. Operator tools require confirmation. Local dependency data lives in the Git-ignored `.caronte/` directory.

## Updates

Run `git pull --ff-only` in the **Caronte clone**. The next `caronte start` in an installed project picks up the new revision. To apply it immediately and update managed dependencies, close active sessions and run `caronte update` in the **target project**.

## Documentation

- [Italian user guide](GUIDA.md) · [Technical overview](TECHNICAL.md) · [Dependencies](DIPENDENZE.md)
- [Delivery and review](.claude/routing/CONSEGNA.md) · [Telemetry](TELEMETRY.md) · [Verification record](VERIFICA.md)

## License

The [Caronte Source-Available License v2.0](LICENSE) allows development, testing, builds and CI/CD for private and commercial projects with attribution. Running Caronte as part of a paid product or service requires a separate written commercial license from [Manuel Albanese](https://github.com/manuel-albanesee). See [third-party notices](NOTICE.md).

> Developed with [Caronte](https://github.com/manuel-albanesee/Caronte) by Manuel Albanese (@manuel-albanesee).
