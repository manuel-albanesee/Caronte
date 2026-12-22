# Fase 04_misura: risultato sui casi reali

Run: `.icm/ptc-real-cases/run.json` (runId `ptc-real-cases-001`). Profilo implementazione-sonnet, classe `sviluppo`. Solo documentazione, senza logica: crapper e mutator esenti per questo motivo.

## Obiettivo

Riportare il risparmio reale (o il costo) della variante C rispetto ad A sui casi R1-R5, distinguendo i casi in cui la PTC conviene dal controllo R5.

## Uscite (solo queste)

1. `output/ptc-real-cases-001/misura.md` con:
   - tutte le righe di `summaryLines(results)` copiate identiche (l'orchestratore le fornisce nel brief, generate con `node -e` da `tools/ptc-bench/live-v3.cjs`);
   - sezioni `## Sintesi`, `## Casi` (R1-R5: compito, esattezza A/C, costo, ricette o piani usati), `## Tabella`, `## Verdetto`, `## Limiti`;
   - confronto qualitativo con la rimisura sintetica `.icm/ptc-recipes-desc/03_misura/output/ptc-recipes-desc-001/misura.md` senza sommare numeri di suite diverse.
2. `docs/Caronte_PTC_Benchmark.md`: nuova sottosezione `### Casi reali` dentro `## Limiti`, dopo `### Rimisura con le ricette descritte` e prima di `## Conclusione`. Contiene le righe `- risparmio ...` e `- decisione ...` di `summaryLines` identiche, cita il commit fisso `504c0903` e le esclusioni della copia. La struttura resta valida per `tests/ptc-bench-doc.test.cjs`.
3. `output/ptc-real-cases-001/handoff.md` con log Keep a Log.

## Regole

- Numeri solo da `results.json` e dal brief; nessuna stima. I token si citano solo se misurati, con perimetro.
- Il worker non esegue comandi; verify e check li esegue l'orchestratore.

## Criterio di arresto

Verify con exit 0 (righe di `summaryLines` in `misura.md`, sezioni e R1-R5, posizione e contenuto di `### Casi reali`, `node --test tests/ptc-bench-doc.test.cjs`) e ricevuta check valida.
