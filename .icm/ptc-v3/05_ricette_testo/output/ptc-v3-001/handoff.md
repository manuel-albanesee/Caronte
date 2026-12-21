# Handoff fase 05_ricette_testo

## Azioni e motivi
- coverage.cjs: nuove cause `work_cap` e `section_cap` per esiti non esatti.
- recipes.cjs / compile-recipe.cjs: registro e validazione di file_stats, grep_count, multi_grep, file_headers, file_sections, log_summary (validazione prima di ogni I/O).
- grep-reduce.cjs: helper condivisi (readChecked, forEachFile, withCoverage) per evitare duplicazione (dryer).
- text-recipes.cjs (nuovo): implementazione delle sei ricette; ptc-local.cjs: tabella `recipeImpl`.
- Contratto 13.2 scritto.
- Regola file_sections: sezione chiusa da nuovo start, PRIMO end (riga end esclusa) o EOF.

## Mapping test -> ricetta (tests/ptc-recipes-text.test.cjs)
- registro; file_stats (2 test); grep_count (3); multi_grep (2); file_headers (2); file_sections (2); log_summary (2).

## Esito del check
Check verde (ok:true, 3 file di test exit 0). Ricevuta `.git/claude-routing-work/0fe6a9d4-fb37-4405-b67b-5813ad38c40e/test.json`. Correzioni: test work_cap (carico su 4 file), atteso errato su riga vuota in file_sections, e file_headers ora nota `list_cap` oltre 1000 righe (matchFiles non lo faceva).

## Refactor per crapper (CC <= 9)

`extractSections` (CC 13) e `summarizeLog` (CC 11) in `tools/ptc-local/text-recipes.cjs` sono stati spezzati in helper piccoli: `closeSection`, `sectionStep` (apertura/chiusura/corpo sezione), `countLevel`, `trackRange`, `logEntry`. Anche `isoMillis` (CC 11) e' stata spezzata in `validFields`, `validDay`, `zoneOffsetMs`, stesso comportamento. Comportamento invariato (ordine dei controlli e `section_cap` una sola volta), nessun test modificato. Check rilanciato: verde, ricevuta `.git/claude-routing-work/0fe6a9d4-fb37-4405-b67b-5813ad38c40e/test.json`.

## Mutation testing
Test aggiunti in `tests/ptc-recipes-text.test.cjs`: zone orarie in ms esatti (Z, +hh:mm, +hhmm, -hh:mm, senza zona, +14:00), istanti uguali/decrescenti/frazioni/confini di mese-anno-ora-minuto, primo valido dopo non valido, validita di mese/giorno/ora/minuti/secondi (bisestile), primo file solo (log_summary e file_sections), confini (grep_count limit, multi_grep MAX_WORK esatto e work_cap=1, file_headers 1000/1001 con list_cap=1, sezioni 50/51/60 con section_cap=1), conteggio esattamente 1 in multi_grep (riga 71), meta esatto di ogni ricetta (baseMeta).

Mutanti equivalenti (motivo):
- riga 96 `return true`->`false` e riga 102 (modo first): dopo la prima sezione chiusa `cur` e' null, proseguire la scansione non produce altro output (solo uscita anticipata).
- validDay `&&`->`||` (riga 143): una data inesistente cambia sia giorno sia mese di Date.UTC; se il giorno coincide il mese coincide: nessuna data distingue le condizioni.
- validFields `mo >= 1` (riga 137): il mese 0 e' scartato comunque da validDay (Date.UTC trasla il mese).
- riga 81 `>`->`>=` (list_cap): con esattamente 1000 righe `rows.length - MAX_LIST` vale 0 e `cov.add` con n<=0 e' un no-op (coverage.cjs L10): nessuna differenza osservabile. Il test dei 1000/1001 file copre comunque il confine.
- righe 112/115 `slice(0, ..)` `0`->`1`: quando si supera il tetto `onCap` segnala E_INCOMPLETE e il risultato troncato viene scartato: non osservabile.
- riga 112 `>`->`>=`: ucciso dal test `file_sections: 50 sezioni chiuse da end con righe finali restano complete`.
- zoneOffsetMs, ramo 'Z': offset 0 anche con `Number('')`; le varianti `!z` sono osservabili solo con z undefined, coperto dal test senza zona.

## Vincoli aperti
- crapper, mutator e suite completa spettano all'orchestratore.

## File di controllo
nessuno
