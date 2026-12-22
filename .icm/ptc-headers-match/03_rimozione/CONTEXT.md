# 03_rimozione: file_headers esce dal preambolo di ptc_run

## Obiettivo

La misura 02 (check-results ok, 1.6412 USD, 30 righe) non conferma R4: la mediana costUsd è A 0.0552 e C 0.0731. In 2 delle 3 sessioni C il modello chiama file_headers con lines 20 senza match e riceve circa 17 KB. R1, R3, R5 e R8 sono confermati. Per la regola dell'utente (PTC solo dove fa risparmiare token) file_headers non si promuove più. Questa fase toglie file_headers dal preambolo di `ptc_run` e lo conferma con una misura reale su R3, R4 e R8.

Profilo: ecc-tdd-guide (prima il test che fallisce, poi la modifica). ROUTING: implementazione. Dipende da 02_misura.

## Input

- `tools/ptc-local/ptc-mcp-server.cjs`: il preambolo della descrizione di `ptc_run` (il testo prima di `Ricette:`).
- `tools/ptc-local/recipes.cjs`: sola lettura. La ricetta `file_headers`, l'opzione `match` e la stringa `use` restano invariate.
- `tests/ptc-adoption.test.cjs`, `tests/ptc-headers-match.test.cjs`: test da rendere coerenti col nuovo preambolo.
- `tests/ptc-run-desc.test.cjs`: i limiti della descrizione, in sola lettura.
- `.icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/misura.md` e l'handoff di 02_misura: l'esito che motiva la rimozione.
- `docs/Caronte_PTC_Benchmark.md`: il documento a cui aggiungere la sottosezione.
- `tools/ptc-bench/live-v3.cjs`: il runner della misura, in sola lettura.

## Modifica del codice

1. Nel preambolo di `ptc_run` in `ptc-mcp-server.cjs` restano solo le operazioni `icm_summary`, `file_stats` e `multi_grep`. `file_headers` non compare nel testo prima di `Ricette:`.
2. La frase `Per un lookup singolo usa Read o Grep` resta. La frase `usala subito` resta assente.
3. Aggiungi `Per campi iniziali di molti file usa Grep.` solo se la descrizione resta sotto 1500 caratteri e lo schema canonico `{tools}` sotto 2200 byte. Altrimenti omettila e annotalo nell'handoff.
4. La ricetta `file_headers` resta nell'elenco generato delle ricette, invariata, con `match` e `use` identici. Cambia solo il preambolo.
5. `tests/ptc-adoption.test.cjs` e `tests/ptc-headers-match.test.cjs`: le asserzioni che pretendevano file_headers nel preambolo diventano asserzioni della sua assenza. I test sulla ricetta e su `match` restano.
6. Non toccare CLAUDE.md, `.claude/skills/ptc-locale/SKILL.md`, gli altri run, le cartelle `.state-*` né gli output delle fasi 01 e 02.

Test mirati per il worker:

```
node --test tests/ptc-headers-match.test.cjs tests/ptc-adoption.test.cjs tests/ptc-run-desc.test.cjs tests/ptc-mcp-schema.test.cjs tests/ptc-cache.test.cjs tests/ptc-recipes-text.test.cjs
```

Qualità (orchestratore, dopo la revisione del diff): crapper e mutator sul solo `tools/ptc-local/ptc-mcp-server.cjs`, con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e i test mirati sopra come test command. I mutanti sopravvissuti nel codice toccato si uccidono o si motivano nell'handoff.

## Misura (orchestratore, dopo la modifica e prima del check)

Dalla root, in primo piano:

```
PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --suite reali --profile lettura --reps 3 --cases R3,R4,R8 --budget-usd 0.85 --out .icm/ptc-headers-match/03_rimozione/output/ptc-headers-match-001/results.json
```

Qualsiasi esito numerico è accettato. Non rilanciare per ottenere un numero migliore.

## Output

In `.icm/ptc-headers-match/03_rimozione/output/ptc-headers-match-001/`:

- `results.json`, scritto dal comando sopra, non modificato a mano.
- `tabella.md`: la tabella per caso e variante (costUsd mediano, turni, chiamate ptc_run e ricette usate).
- `conferma.md`, che contiene:
  - tutte le `summaryLines` di results.json, verbatim, una per riga;
  - la riga calcolata `- R4 C con file_headers: n/tot`, dove tot è il numero di righe R4 variante C non scartate e n quelle con `ptcRun.recipes.file_headers > 0`;
  - una frase che dice se C su R4 usa ancora file_headers.
- `handoff.md`: Keep a Log di azioni e motivi, l'esito dei test mirati, crapper e mutator, e la frase sul Grep (inserita oppure omessa per i limiti).

In `docs/Caronte_PTC_Benchmark.md` aggiungi la sottosezione `#### Conferma dopo la rimozione` subito dopo `#### Correzione di R4` e prima di `## Conclusione`. Deve contenere le righe `- R4 mediana costUsd: ...`, `- decisione C (metrics-v3): ...` e `- risparmio C su ...` di summaryLines, verbatim, più la riga calcolata `- R4 C con file_headers: n/tot`.

Il manifest assegna a questa fase `ptc-mcp-server.cjs`, i due test e il documento: le fasi 01 e 02 li modificano, ma la ricevuta che ne fissa lo stato finale è di 03_rimozione. Così la modifica non invalida le ricevute precedenti.

## Verify

Lo script `v03.js` fallisce se una di queste condizioni non vale:

- il preambolo di `ptc_run` non contiene `file_headers` e contiene `icm_summary`, `file_stats`, `multi_grep` e `Per un lookup singolo usa Read o Grep`;
- la descrizione resta sotto 1500 caratteri e lo schema sotto 2200 byte;
- la ricetta file_headers esiste ancora, con `use` invariato;
- results.json, tabella.md, conferma.md e handoff.md esistono;
- `checkResults` è ok;
- la meta è quella attesa: suite reali, profile lettura, reps 3, budgetUsd 0.85, cases R3, R4, R8, live e non stub;
- tutte le summaryLines sono in conferma.md e la riga calcolata `- R4 C con file_headers` corrisponde a results.json;
- nel documento l'ordine delle sezioni è quello atteso e la sottosezione contiene le righe richieste;
- i test mirati passano (più ptc-bench-doc e ptc-v3-doc).
