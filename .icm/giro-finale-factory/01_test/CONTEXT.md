# 01_test - test per i sopravvissuti del giro completo e rimozione delle copie degli aiuti

Run `.icm/giro-finale-factory/run.json` (runId `giro-finale-factory-001`). Comandi dalla root. Nessuna dipendenza.
Input: `../input/raccolta.md` (sopravvissuti, equivalenti, copie degli aiuti), `../input/base.txt` (prima riga: commit
base del confronto) e, in sola lettura, i 24 file di codice elencati negli inputs del manifest (riferimento dei mutanti).

## Scopo
Uccidere con soli test i mutanti sopravvissuti veri elencati in `../input/raccolta.md` e togliere dai sei file di test
indicati le copie locali degli aiuti, sostituite da `put` e `tmpDir` di `tests/helpers/lint-fixture.cjs`. Nessun file di
codice cambia: un sopravvissuto che richiederebbe di modificare il codice si motiva nell'handoff (equivalente o fuori
portata). Gli equivalenti gia motivati in raccolta (lint-backlog:72, lint-tools:311, requirements:42) si riportano nella
tabella con il loro motivo, senza test.

## Chi scrive cosa
- implementazione-sonnet, solo negli outputs del manifest:
  - Sopravvissuti (dettaglio in raccolta): `.claude/routing/rules.cjs:9` nei controlli di freeze di
    `tests/ub-runners.test.cjs`; `tools/static-analysis/eslint-runner.cjs:62` in `tests/eslint-runner.test.cjs` con un
    caso su `node_modules/x.js` che usa lo stesso `skip` condizionale gia presente (`skip: !lintOk && ...`);
    `tools/static-analysis/lint-backlog.cjs:44` e `:120` in `tests/lint-backlog.test.cjs`;
    `tools/static-analysis/lint.cjs:104` (errore fatale con riga 1 e colonna 1) in `tests/lint.test.cjs`.
  - I mutanti di `tools/ub-quality/ub-quality.cjs` e `.claude/routing/quality-receipt.cjs` che l'orchestratore indica nel
    brief si uccidono in `tests/ub-quality.test.cjs`, `tests/quality-receipt-runners.test.cjs` e
    `tests/ub-quality-select-ts-mutate.test.cjs`; se il brief non ne indica, quei file cambiano solo per le copie.
  - `tests/helpers/lint-fixture.cjs`: `put(root, rel, text = '')` (senza testo scrive un file vuoto, oggi
    `fs.writeFileSync` con `undefined` lancia); nessun'altra funzione esportata cambia firma.
  - Copie da togliere e aiuti da importare per destrutturazione da `require('./helpers/lint-fixture.cjs')`:

    | File di test | Copie locali da togliere | Importa |
    |---|---|---|
    | `tests/ub-quality-select-ts.test.cjs` | `mkdir`, `put` | `put`, `tmpDir` |
    | `tests/ub-quality-select-ts-mutate.test.cjs` | `mkdir`, `put` | `put`, `tmpDir` |
    | `tests/lint-compare.test.cjs` | `tmp`, `write` | `put`, `tmpDir` |
    | `tests/ub-quality-metrics.test.cjs` | `tmp`, `put` | `put`, `tmpDir` |
    | `tests/ub-quality.test.cjs` | `putFile` | `put` |
    | `tests/quality-receipt-runners.test.cjs` | `put` | `put` |

    Le altre copie (per esempio `tmp` in `tests/ub-quality.test.cjs`) restano e si elencano nell'handoff per il
    riepilogo. Se una copia ha comportamento diverso dall'aiuto (pulizia, realpath, prefisso), adattare le chiamate, non
    l'aiuto, salvo il default di `text`.
  - Handoff `output/giro-finale-factory-001/handoff.md`: tabella mutante, file:riga, esito (ucciso dal test X oppure
    motivo); equivalenti con motivo; copie tolte e copie rimaste; riga
    `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`; log azioni e motivi.
- Orchestratore: revisione del diff, verify, rilancio di mutator sui file di codice colpiti con i test della fase.

## Ricevuta di qualita
Assente per scelta: la fase produce solo test e un aiuto di test, nessun file di codice di produzione, quindi crapper e
mutator non hanno codice toccato da misurare. L'efficacia si controlla rilanciando mutator sul codice esistente.

## File esatti
Solo gli outputs del manifest. Ogni file degli outputs deve risultare cambiato rispetto alla base. Codice di produzione,
input e file fuori dagli outputs non si toccano: se servono, fermarsi e chiedere.

## Test mirati
`node --test tests/ub-runners.test.cjs tests/eslint-runner.test.cjs tests/lint-backlog.test.cjs tests/lint.test.cjs tests/ub-quality-select-ts.test.cjs tests/ub-quality-select-ts-mutate.test.cjs tests/lint-compare.test.cjs tests/ub-quality-metrics.test.cjs tests/ub-quality.test.cjs tests/quality-receipt-runners.test.cjs`

## Criteri
Ogni sopravvissuto di raccolta ucciso da un test oppure motivato nell'handoff; copie della tabella tolte e aiuti importati;
`put` senza testo scrive un file vuoto; test esistenti invariati e verdi; nessun test in piu saltato, todo o only.
Verify (`node -e` del manifest, deterministico, senza rete):
1. la prima riga di `../input/base.txt` e uno sha di 40 hex antenato di HEAD (`git merge-base --is-ancestor`);
2. nessun file cambiato rispetto alla base (diff piu file non tracciati non ignorati) fuori da `tests/`, `docs/`,
   `CHANGELOG.md`, `.icm/`;
3. ogni output del manifest risulta cambiato;
4. in ogni test degli outputs le righe con `assert.` e con `test(` non calano rispetto a `git show <base>:<file>` e i
   `skip`/`todo`/`only` non aumentano; in `tests/eslint-runner.test.cjs` lo `skip: !lintOk &&` condizionale non conta;
5. nei sei file della tabella nessuna definizione locale (`function NOME(` o `const|let|var NOME =`) delle copie e
   destrutturazione degli aiuti indicati da `require('./helpers/lint-fixture.cjs')`;
6. `put(tmpDir(...), 'a/b.txt')` senza testo crea un file vuoto;
7. `node --test` sui dieci file di test (l'aiuto no) passa.

## Arresto
Fermarsi quando i test mirati passano e la tabella copre tutti i sopravvissuti; per modificare codice, un input o un file
fuori dagli outputs, fermarsi e chiedere. Non eseguire icm.cjs check ne la suite completa.
