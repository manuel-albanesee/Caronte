# 11_k10_free: adozione spontanea a k=10

## Obiettivo

Misurare se il modello sceglie da solo `mcp__ptc__ptc_run`. La cella k10 usa la configurazione ON e il solo prompt comune, senza la frase sulla PTC (braccio `on-free`). Ottenere 1 riscaldamento e 5 ripetizioni valide.

## Fatti

- Il braccio `on-free` è sempre conforme. Ogni run registra `ptcAdopted`, cioè almeno una chiamata a `mcp__ptc__ptc_run`. Non produce delta né verdetto, solo il tasso di adozione (protocollo, sezioni 5 e 7).
- Una ripetizione è valida se la risposta è corretta e `modelEquivalent` > 0.
- Il benchmark usa le istruzioni di `CLAUDE.md` installate nel progetto temporaneo. Il tasso di adozione dice quindi se l'istruzione «PTC locale di default» basta senza la frase esplicita.
- La cella (k10, on-free) non duplica 08b (k10, on,off), perché i bracci sono diversi.
- `PTC_BENCH_CLAUDE` non deve essere impostato. Il modello è sonnet.

## Input

- `../../../tools/ptc-bench/ptc-bench.cjs`, `../input/protocollo-misura.md`, `../01_script/output/ptc-bench-002/handoff.md`
- `../../../install.cjs`, `../../../ptc-mcp.cjs`, `../../../tools/ptc-local/ptc-mcp-server.cjs`, `../../../tools/ptc-local/ptc-local.cjs`
- `../../../CLAUDE.md`, `../../../.claude/skills/ptc-locale/SKILL.md`

## Da fare

1. Eseguire il verify. Non modificare codice.
2. Con `INCOMPLETO` per deadline, rieseguire check: lo script riprende da `output/ptc-bench-002/results.json`.
3. Con tentativi esauriti, leggere `reason` e segnalare BLOCCATO. Un'adozione bassa non è un errore: è il dato da misurare.

## Output

- `output/ptc-bench-002/results.json` (contiene `summary` con il tasso di adozione)
- `output/ptc-bench-002/table.md`

## Verifica

Dalla root, comando con uscita 0 (timeout 600000 ms):

```
node tools/ptc-bench/ptc-bench.cjs --cell k10 --arms on-free --warmup 1 --reps 5 --max-attempts 8 --model sonnet --run-timeout-ms 120000 --deadline-ms 560000 --out .icm/ptc-bench-v2/11_k10_free/output/ptc-bench-002
```
