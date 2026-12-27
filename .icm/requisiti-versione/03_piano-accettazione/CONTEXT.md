# 03_piano-accettazione: aggancio al piano, accept e RIUSO

Fase della catena `requisiti-versione-001`. Dipende da 02_formato. Fonte: `input/decisione.md`, punti 2, 3, 5, 6 e 9.

## Obiettivo

Un piano può citare un requisito; Caronte salva i digest dei criteri citati e `accept` stampa le righe da incollare solo per una review provata con digest invariati. Inoltre il brief dell'autopilota cita RIUSO per le deleghe di scrittura.

## Input

- `input/base.txt`, `input/decisione.md`, l'handoff di 02_formato, `.claude/routing/requirements.cjs`, `tests/requirements.test.cjs`.
- `.claude/routing/delivery.cjs`: esistono già la review `proven-pending-coordinator-review`, `spec.criteria` `[{id, description, tests, expect}]` e la cartella di stato con `plan.json` per REVIEW_ID.
- `.claude/routing/autopilot.cjs`, riga 319: `2. Prepara il brief con le sei sezioni OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA, con ROUTING, ICM_RUN e ICM_STAGE.` e il suo test `tests/autopilot.test.cjs`.
- `formal/requirements/properties.json`, `tests/formal-requirements.test.cjs`, `formal/gate.cjs`.

## Chi scrive cosa

- Il worker lavora in TDD (ub-mode). Scrive i file di questa fase e l'handoff `03_piano-accettazione/output/requisiti-versione-001/handoff.md`, con la riga Dryer e il log di azioni e motivi.
- L'orchestratore scrive quality.json, review.json e la ricevuta; esegue crapper e mutator su `requirements.cjs`, `delivery.cjs` e `autopilot.cjs` con i test mirati (RT) e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## File esatti

- Da modificare: `.claude/routing/requirements.cjs`, `.claude/routing/delivery.cjs` (aggancio in `plan` e stato della review), `.claude/routing/autopilot.cjs` (solo la riga 319), `tests/autopilot.test.cjs`, `formal/requirements/properties.json` (casi legati a `tests/requirements*.test.cjs`).
- Nuovo: `tests/requirements-plan.test.cjs`.
- Test mirati (RT): `tests/requirements-plan.test.cjs`, `tests/requirements.test.cjs`, `tests/autopilot.test.cjs`, `tests/criteria-proof.test.cjs` (input, non output: uccide i 3 mutanti di `plan` in `delivery.cjs` su comando da lanciare e file riservati che gli altri RT lasciano vivi; veloce, già in main); anche `tests/formal-requirements.test.cjs` si esegue nel verify.
- FLOOR (input, mai output; si eseguono, e test( e righe con assert. non scendono rispetto alla base): `tests/routing.test.cjs`, `tests/delivery-check.test.cjs`, `tests/delivery-guards.test.cjs`, `tests/delivery-equivalence.test.cjs`, `tests/grant-state.test.cjs`, `tests/apply-binding.test.cjs`, `tests/isolated-delivery.test.cjs`, `tests/light-path.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/telemetry.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/icm.cjs`, `.claude/routing/quality-receipt.cjs`, `.claude/routing/light-path.cjs`, `.claude/routing/state.cjs`, `.claude/routing/criteria-proof.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`.
- Righe skip, todo o only nuove rispetto alla base vietate (skip ammesso solo con motivo win32 o junction nella stessa riga).

## Firme e messaggi controllati dal verify

- Campo facoltativo del piano `requirement: "docs/requisiti/x.md"`. Senza, `planRequirement(root, spec)` dà `undefined` e il piano resta come oggi.
- Con `requirement`: gli ID di `spec.criteria` devono essere criteri attivi del file; `planRequirement` dà `{file, id, revision, digests}` con `digests = {<id citato>: digest}` e `delivery.cjs` lo salva come `requirementRef` nello stato del piano (chi delega non lo scrive). Messaggi esatti:
  - `requirement deve essere un file .md di docs/requisiti.`
  - `Requisito non trovato: <file>.`
  - `Criterio <id> assente o ritirato nel requisito <file>.`
  - testo cambiato senza aumentare revision: `plan` rifiuta con lo stesso messaggio di status (`AC-01 cambiato senza aumentare revision (accettato a r1, file a r1).`).
- `acceptanceLines(root, reviewId, today)` e `node .claude/routing/requirements.cjs accept <REVIEW_ID>`, in sola lettura: stampano le righe `- <id> r<revision> <digest> <today> review=<8 hex>` da incollare in `## Accettazioni`. Rifiuti: REVIEW_ID sconosciuta (eccezione); review non `proven-pending-coordinator-review`: `La review non è provata: nessuna accettazione.`; digest del piano diversi dal file corrente: `Requisito cambiato dopo il piano: <id>; prepara un nuovo piano.` Un criterio `untestable` non riceve accettazione. `accept` senza REVIEW_ID esce con 2.
- `autopilot.cjs`: la riga diventa `... con ROUTING, ICM_RUN e ICM_STAGE e, per una delega di scrittura, RIUSO.`; `tests/autopilot.test.cjs` si aggiorna senza perdere test o assert.
- `tests/requirements-plan.test.cjs` prova in un repository temporaneo: r1 con AC-01, piano che lo cita, review provata, accept, righe incollate, status 0; testo cambiato con revision 2: da rivalutare, exit 1; testo cambiato senza revision: errore e piano rifiutato; stesso digest con `\r\n` e `\n`; criterio `untestable` senza accettazione. Il verify cerca in quel file `proven-pending-coordinator-review`, `acceptanceLines`, `\r\n` e `untestable`.
- `node formal/gate.cjs --suite formal/suites/requirements.json` esce con 0; i casi citano solo file di test esistenti.

## Limiti e criteri di accettazione

- Niente scrittura diretta nel file di requisito, firme, database, citazione obbligatoria, scadenza al cambio del test o interruttori (punto 10). Niente `tests/fixtures`.
- Handoff con riga Dryer, ricevuta di qualità valida, gate formale verde.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
