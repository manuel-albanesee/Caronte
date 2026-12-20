# 02_accettazione: prova reale su k5

## Obiettivo

Prima di spendere sulle misure, verificare con il claude reale e con `--acceptance` che la cella k5 sia misurabile:
- OFF produce almeno un run con risposta corretta e 0 tool_use `mcp__ptc__*`;
- ON produce almeno un run con `ptcCalls >= 1`, cioè la PTC viene davvero chiamata in una sessione vera. La risposta ON può essere sbagliata; strumenti base, `ToolSearch` ed errori PTC sono ammessi.

La correttezza della risposta ON non è un criterio di accettazione: è un risultato (accuratezza) che le misure e il report riportano.

## Fatti

- È la prova a basso costo: `--acceptance`, `--warmup 0`, `--reps 1`, `--max-attempts 2`, modello sonnet. `--max-attempts` ritenta solo dopo un fallimento di esecuzione.
- Nella vecchia catena (`.icm/ptc-bench`) il braccio ON non aveva mai usato la PTC. Questa fase intercetta lo stesso difetto prima delle misure.
- Evidenza del primo tentativo con la regola precedente: OFF valido (Bash 2, Grep 2, 5 turni, `modelEquivalent` ≈ 40485); ON con ToolSearch, `ptc_run` con errori `E_TOOL`/`E_REF`, poi strumenti base e risposta sbagliata in entrambi i run. Con la regola nuova (`../input/protocollo-misura.md` §5) quel caso supera l'accettazione, perché ON ha chiamato `ptc_run`.
- `PTC_BENCH_CLAUDE` non deve essere impostato: si usa il `claude` di PATH, quindi `claudeSource` vale `"path"`.

## Input

- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Eseguire il verify (lo esegue `icm.cjs check`). Non modificare codice in questa fase.
2. Se l'uscita è 1, leggere `acceptance.reasons` e, per ogni run, `ptcCalls`, `toolSearch`, `ptcErrors`, `conforme`, `reason` in `output/ptc-bench-002/results.json`.
   - `on-senza-ptc` in tutti i tentativi: il problema è nel prompt o nella configurazione MCP, non nel caso. Tornare a 01 con una nuova decisione e nuove evidenze, senza rilanciare a vuoto.
   - `off-non-valido`: leggere la risposta e i tool OFF; se OFF ha usato `mcp__ptc__*`, la frase di braccio o la configurazione OFF è errata: tornare a 01.
   - Guardia init o `INCOMPLETO`: la configurazione MCP del progetto temporaneo o i tempi sono errati: tornare a 01.

## Output

- `output/ptc-bench-002/results.json` (con `acceptance: {ok, reasons}`)
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando senza `PTC_BENCH_CLAUDE`, con uscita 0 (timeout 300000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell k5 --acceptance --warmup 0 --reps 1 --max-attempts 2 --model sonnet --run-timeout-ms 120000 --deadline-ms 280000 --out .icm/ptc-bench-v2/02_accettazione/output/ptc-bench-002
```

Il comando fallisce (uscita 1) se ON non chiama mai `ptc_run`, se OFF non produce un run corretto senza `mcp__ptc__*`, o per deadline o guardia; uscita 2 se il flag `--acceptance` non esiste ancora nello script.
