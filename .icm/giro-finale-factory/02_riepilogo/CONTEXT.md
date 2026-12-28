# 02_riepilogo - riepilogo del giro completo finale

Run `.icm/giro-finale-factory/run.json` (runId `giro-finale-factory-001`). Comandi dalla root. Dipende da `01_test`.
Input: `../input/raccolta.md` (sezione riepilogo), `../input/base.txt`,
`../01_test/output/giro-finale-factory-001/handoff.md`, `../../../tests/decision-files.test.cjs` e
`../../../tools/ptc-local/decision-search.cjs` (sola lettura: controllano `docs/`).

## Scopo
Chiudere il giro completo con una sezione finale in `docs/confronto-formale.md` e una voce in `CHANGELOG.md`, partendo
dalla raccolta e dall'handoff della fase 01, senza misure nuove e senza lasciare punti aperti come «da misurare».

## Chi scrive cosa
- implementazione-sonnet:
  - `docs/confronto-formale.md`: nuova sezione `## Giro completo finale` in coda (dopo `## Scelta di riuso nella
    delega`), con tabella per file di codice (sopravvissuti, uccisi dal test X, equivalenti motivati), copie degli aiuti
    tolte e rimaste, limiti dichiarati. Le sezioni esistenti non cambiano.
  - Nella sezione compaiono tutti i 24 file di codice degli inputs di 01, ciascuno col nome completo `.cjs` (il percorso
    e ammesso): `lint-notice.cjs`, `criteria-proof.cjs`, `lint-receipt.cjs`, `quality-receipt.cjs`, `requirements.cjs`,
    `rules.cjs`, `runners.cjs`, `criteria/queries.cjs`, `java-quality/queries.cjs`, `py-quality/queries.cjs`,
    `ts-quality/queries.cjs`, `analyzers.cjs`, `eslint-rules.cjs`, `eslint-runner.cjs`, `lint-backlog.cjs`,
    `lint-compare.cjs`, `lint-tools.cjs`, `lint.cjs`, `ruff-rules.cjs`, `ruff-runner.cjs`, `spotbugs-rules.cjs`,
    `spotbugs-runner.cjs`, `bail-runner.cjs`, `ub-quality.cjs`. I quattro `queries.cjs` vanno scritti con la cartella
    della suite. Un file senza mutanti si elenca comunque con «nessun sopravvissuto».
  - Per `ub-quality.cjs` e `quality-receipt.cjs` si riportano i valori dati dall'orchestratore nel brief; se mancano,
    fermarsi e chiedere invece di scrivere «da misurare».
  - `CHANGELOG.md`: una voce che riassume i test aggiunti, le copie tolte e il default di `put`.
  - Handoff `output/giro-finale-factory-001/handoff.md` con log azioni e motivi e riga `Dryer: ...`.
- Orchestratore: revisione del diff e verify.

## Ricevuta di qualita
Assente per scelta: la fase produce solo documenti, nessun file di codice, quindi crapper e mutator non hanno codice
toccato da misurare.

## File esatti
Solo gli outputs del manifest. Se un dato dell'handoff 01 e della raccolta diverge, fermarsi e chiedere.

## Test mirati
`node --test tests/decision-files.test.cjs`

## Criteri
Sezione presente in coda, completa sui 24 file, senza «da misurare»; voce di CHANGELOG presente; sezioni esistenti
invariate. Verify (`node -e` del manifest): trova l'intestazione `Giro completo finale` (la sezione termina alla
successiva intestazione di livello uguale o superiore), fallisce se contiene «da misurare» (maiuscole indifferenti) o se
uno dei 24 nomi manca (confronto sui nomi, non sul conteggio; `eslint.cjs` non vale per `lint.cjs`), fallisce se
`CHANGELOG.md` coincide con la versione alla base, poi esegue `node --test tests/decision-files.test.cjs`.

## Arresto
Fermarsi quando il verify descritto passa; per un dato mancante o un file fuori dagli outputs fermarsi e chiedere. Non
eseguire icm.cjs check ne la suite completa.
