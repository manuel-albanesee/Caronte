# Handoff 01_completezza

## Azioni e motivi
- `tools/ptc-local/coverage.cjs` (nuovo): copertura `{complete, causes}` separata dai dati; cause list_cap, max_per_file, file_too_large, binary, text_truncated, max_walk.
- `tools/ptc-local/ptc-local.cjs`: i tool registrano le cause in un collettore per passo (no-op senza collettore, per i test mutants che chiamano i tool direttamente); la copertura si propaga via from/each/concat; group, sort, count, unique falliscono con E_INCOMPLETE; campo opzionale `preview` che marca l'output finale incompleto. Output dei piani completi invariato.
- `docs/Caronte_PTC_Locale_Contratto.md`: riga E_INCOMPLETE (exit 7), sezione completezza, preview, comportamento residuo.
- Test nuovi: `tests/ptc-rank.test.cjs` (classifica piccola esatta; 1001 righe in un file piu 1 in un altro = 1002 match, eccedenza 2, quindi `list_cap=2`), `tests/ptc-coverage.test.cjs` (una prova per causa tranne max_walk, T08-T11, T29, preview, unit del modulo).

## Exit code
`EXIT.E_INCOMPLETE = 7`, distinto da 0..6 e da 1. Messaggio: solo operatore, tipo e numero delle cause.

## Test esistenti aggiornati
Nessuno: `tests/ptc-local*.test.cjs` non modificati.

## Deviazione e lacuna residua
grammar:140 (concat tagliato a 1000, successo) e mutants:249 (grep con `truncated:true`, successo) sono in sola lettura e impongono il successo: quindi solo gli aggregatori danno E_INCOMPLETE. Un output finale non aggregato (tool, concat, flatten, lines, take, filter, pick) resta senza errore e, senza `preview`, non e marcato. max_walk (20000 voci) non ha prova end-to-end (costosa), solo unit sul modulo.

## Correzioni del coordinatore
1. crapper: `checkPlanShape` aveva CC 11; i controlli booleani (preview, truncate) sono in `checkBoolFlags`, messaggi invariati.
2. `toolGrep`: istruzioni separate su due righe.
3. Lacuna C5: senza `preview`, output finale incompleto produce su STDERR `AVVISO: output incompleto (causa=n,...)` (`warningOf` in `executePlan`, campo `stderr` in `runPlan`, scritto da `main`); stdout ed exit invariati. Test in `tests/ptc-coverage.test.cjs`; documentato nel contratto.

## Vincolo aperto
La marcatura dentro il JSON per il server MCP (output non aggregato incompleto) e della fase 04 (output `{data,meta}`).

## Check
`node .claude/routing/delivery.cjs check 26055596-7b9d-4949-b685-6fa3d98d6ed7`: al primo giro 4 file pass; ptc-coverage con 1 fallimento (asserzione sull'unicita dei codici EXIT, che hanno duplicati preesistenti), corretta. Ricevuta: `C:\git\Caronte\.git\claude-routing-work\26055596-7b9d-4949-b685-6fa3d98d6ed7\test.json` (esito del rilancio nel report).
