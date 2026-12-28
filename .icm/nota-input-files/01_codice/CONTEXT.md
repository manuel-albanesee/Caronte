# 01_codice - nota sul formato di INPUT_FILES nel diniego

Run: `.icm/nota-input-files/run.json`, base Git `b08f380`. Precondizione: nessuna (prima fase).
I comandi si eseguono dalla root del progetto.

## Obiettivo
Implementare [decisione.md](../input/decisione.md) sui fatti di [fatti.md](../input/fatti.md).
Quando un brief viene negato e INPUT_FILES manca, il testo aggiunge la nota informativa
«Se indichi i file, usa INPUT_FILES: ["prova.py"] a inizio riga». Solo testo: `validate`,
`checkInputFiles`, ammissioni, dinieghi, primo messaggio, `error.reason` e telemetria invariati.
INPUT_FILES resta facoltativo.

## Input
- Di lavoro: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md).
- Di riferimento: `.claude/routing/policy.cjs` e i sette test esistenti (devono restare identici).

## Scelte confermate (il testo vincolante è decisione.md)
- Il riconoscimento di una riga di metadato usa `/^[A-Z][A-Z_]+:/`, senza spazi iniziali, come
  `inputMetadata`. Una riga rientrata (`  INPUT_FILES: prova.py`) non è un metadato, quindi la
  nota deve uscire: il caso sta in T14.
- `citedFile` riusa `FENCE_LINE` e `closesFence(mark, fence)` già presenti nel modulo, senza
  duplicare la regola delle recinzioni.
- Le attese esistenti di `tests/brief-errori.test.cjs` non cambiano (`notes: []` di T1 e T4-T9,
  nessun «Nota:» in T1): nel file si aggiungono solo righe. Caso reale pronto:
  `event('ecc:python-reviewer', { INPUT: 'file prova.py', VINCOLI: 'sola lettura' })`.
- Il run storico `.icm/brief-errori` (verify compreso) non si tocca.

## Chi scrive cosa
- Worker implementazione-sonnet, in TDD: prima i test nuovi, poi il codice.
- Orchestratore: piano e baseline, revisione del diff, crapper e mutator light sul solo
  `.claude/hooks/validate-agent-brief.cjs` con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`
  e `--test-command "node --test tests/brief-errori.test.cjs"`, ricevuta di qualità, check.
- Test mirati: `node --test tests/brief-errori.test.cjs tests/brief-reuse.test.cjs tests/attempts-hook.test.cjs tests/architect-profile.test.cjs tests/routing.test.cjs tests/isolation-notice.test.cjs tests/chain-profile.test.cjs tests/install-distribution.test.cjs`.
  Niente suite completa in locale.

## File esatti
- `.claude/hooks/validate-agent-brief.cjs`: solo le funzioni indicate da decisione.md.
- `previous-files.json`: in coda a `sidebarHashes[".claude/hooks/validate-agent-brief.cjs"]`
  l'impronta a `b08f380` (`cafb5205881780344c30601595ca844d521fb114da074155f8b570585b2f080b`).
- `tests/brief-errori.test.cjs`: solo test aggiunti (T14 compreso).
- `output/quality.json`, `output/review.json`, `output/nota-input-files-001/handoff.md` con log di
  azioni e motivi e la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Criteri di accettazione
Il verify (in `run.json`) fallisce se:
- i sette test, `.claude/routing/policy.cjs` o `.icm/brief-errori` differiscono da `b08f380`;
- `validate` o `checkInputFiles` (da `function <nome>(` alla prima riga `}`) differiscono da `b08f380`;
- `git diff --numstat b08f380 -- tests/brief-errori.test.cjs` mostra righe tolte o nessuna aggiunta;
- `sidebarHashes` non termina con l'impronta indicata o `previous-files.json` cambia altrove;
- l'handoff manca della riga `Dryer:`; i test mirati falliscono;
- `node .claude/routing/quality-receipt.cjs check .icm/nota-input-files/01_codice --tests tests/brief-errori.test.cjs` fallisce.

## Criterio di arresto
Fermati quando test mirati verdi, CRAP sotto 10, mutanti uccisi o motivati e handoff scritto.
BLOCCATO se servirebbe cambiare `validate`, `checkInputFiles`, `policy.cjs`, un test esistente o
un'attesa già scritta, oppure allentare un controllo.
