# Handoff 02_documenti

## File modificati
- Nuovo: docs/decisioni/riuso-scelta-scritta-nella-delega.md (id dec-20261227-riuso-scelta-scritta, attiva, supersedes dec-20261226-riuso-suggerimento).
- docs/decisioni/riuso-suggerimento-mai-vincolo.md: status superata, validTo 2026-12-27.
- .claude/routing/CONSEGNA.md: nuovo punto RIUSO in «Metadati del brief e routing».
- CLAUDE.md: RIUSO nell'elenco dei metadati.
- GUIDA.md: un paragrafo su RIUSO prima di INPUT_FILES.
- CHANGELOG.md: nuova voce in testa.
- docs/confronto-formale.md: sezione «Scelta di riuso nella delega».
- .claude/skills/procedure/references/feature.md: la ricerca reuse-search porta a RIUSO.
- previous-files.json: non toccato, lo aggiorna l'orchestratore.

## Log di azioni e motivi
- Letti contratto, decisione e README, poi grep mirati sui punti da modificare.
- Il punto RIUSO in CONSEGNA è un elemento a sé, per non allungare la riga già lunga dei metadati; riporta forma, esenti, esempio per le correzioni meccaniche e il suggerimento del diniego.
- In CLAUDE.md solo la parola RIUSO nell'elenco, per tenere breve il file letto a ogni sessione.
- Data 2026-12-27 per validFrom e validTo, come da FATTI.
- Nessun «Manuel» nella nuova decisione.

## Lavoro successivo segnalato
- .claude/skills/sviluppo-icm/SKILL.md riga 10 elenca i metadati del brief (INPUT_FILES, ICM_RUN, ICM_STAGE) e il modello di brief in GUIDA.md (blocco text vicino a ECC_QUERY) non ha la riga RIUSO: non modificati, fuori perimetro.

## Verifica
- decision-search.cjs --check: 15 file, nessun problema, uscita 0.
- node --test tests/decision-search.test.cjs: 59 pass, 0 fail.
- Non eseguiti: suite completa, quality-receipt check della 01.
