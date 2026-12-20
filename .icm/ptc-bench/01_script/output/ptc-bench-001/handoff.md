# Handoff 01_script ptc-bench-001

## Consegna
- `tools/ptc-bench/ptc-bench.cjs`: benchmark A/B PTC (`claude -p`, stream-json). Celle `overhead|overhead-delega|k1|k3|k5|k10|k20`.
- `tests/ptc-bench.test.cjs`: test con finto `claude` Node in tmp (via `PTC_BENCH_CLAUDE`), mai il vero claude.

## Flag e formato
- Bench: `--cell`, `--reps`, `--out` obbligatori; `--model`, `--run-timeout-ms` (90000), `--deadline-ms` (540000), `--max-attempts` (reps+3).
- Report: `report --in <results.json> [--in ...] --out <file.md>`, blocco tra `<!-- ptc-bench:start -->` e `<!-- ptc-bench:end -->`.
- Output: `results.json` (chiavi ordinate, schema 1) e `table.md` in `--out`.
- Exit: 0 completo, 1 incompleto o guardia fallita, 2 argomenti non validi o ripresa con cella/modello diversi.
- `claude` su Windows: `PTC_BENCH_CLAUDE`, altrimenti ricerca di `claude.exe`/`claude.cmd` nel PATH. `.cmd` rifiutato se un argomento contiene `"%^&|<>` o newline: usare `claude.exe`.

## Azioni e motivi
- DI `main(argv, {env, now, log, tmpRoot})`: orologio finto per la deadline, tmpRoot dedicato per verificare l'assenza di residui, `process.env` mai toccato.
- `PTC_BENCH_FAKE_INSTALL=1`: scrive solo `.mcp.json`, per test veloci. Un test usa l'`install` reale in tmp (OFF senza `ptc`, ON con `ptc`).
- Overlap calcolato su `inputEquivalent` (input + 1.25 create + 0.1 read, pesi di token-usage.cjs).
- Report con modelUsage mediano per modello; punto di pareggio = primo k con delta < 0 e senza overlap.
- Guardia ON/OFF fail-fast (GuardError, exit 1). Ordine ABAB con primo braccio alternato; baseline ripristinata con `git checkout`/`git clean`.
- Test con sole readFileSync/writeFileSync, nessun cpSync; pulizia di tutto in `os.tmpdir()`.
- Script scritto prima del test (deviazione dal test-first): i test coprono comunque i casi del contratto.
- Mutator non eseguito qui: spetta all'orchestratore.
