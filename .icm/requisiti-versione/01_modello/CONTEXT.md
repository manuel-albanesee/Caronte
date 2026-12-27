# 01_modello: modello TLA+ RequirementAcceptance

Fase della catena `requisiti-versione-001`, la prima: nessuna dipendenza. Fonte: `input/decisione.md`, punti 3, 4, 5 e 7. Il modello viene prima del codice, come nelle altre catene.

## Obiettivo

Un modello TLA+ dell'accettazione dei criteri prova che un criterio risulta accettato solo se il digest dell'accettazione è uguale a quello del testo corrente e il testo accettato è quello del piano provato.

## Input

- `input/base.txt` (commit base) e `input/decisione.md`.
- Esempio da seguire: `formal/suites/criteria.json`, `formal/criteria/properties.json`, `formal/criteria/cases.json`, `formal/criteria/tla/CriteriaRed.tla`, `tests/formal-criteria.test.cjs`; il runner è `formal/gate.cjs`.

## Chi scrive cosa

- Il worker scrive i file di questa fase e l'handoff `01_modello/output/requisiti-versione-001/handoff.md` con il log di azioni e motivi; la riga Dryer è facoltativa.
- Esenzione dal controllo di qualità, motivo: «configurazione e modelli senza logica». La fase produce modelli TLA+, file cfg, JSON, un `queries.cjs` che restituisce una lista vuota e un test: crapper e mutator non hanno logica da provare. Niente `quality.json`, `review.json` né controllo della ricevuta; restano il gate formale, i test e l'handoff.

## File esatti

- Nuovi: `formal/requirements/properties.json`, `formal/requirements/findings.json`, `formal/requirements/cases.json`, `formal/requirements/expected.json`, `formal/requirements/queries.cjs`, `formal/requirements/tla/RequirementAcceptance.tla`, `formal/requirements/tla/RQ_SAFE.cfg`, `formal/requirements/tla/RQ_M1.cfg`, `formal/requirements/tla/RQ_M2.cfg`, `formal/requirements/tla/RQ_PROBE_NeverAccepted.cfg`, `formal/suites/requirements.json`, `tests/formal-requirements.test.cjs`.
- Test mirati (RT): `tests/formal-requirements.test.cjs`.
- FLOOR (input, mai output; si eseguono, e test( e righe con assert. non scendono rispetto alla base): `tests/routing.test.cjs`, `tests/delivery-check.test.cjs`, `tests/delivery-guards.test.cjs`, `tests/delivery-equivalence.test.cjs`, `tests/grant-state.test.cjs`, `tests/apply-binding.test.cjs`, `tests/isolated-delivery.test.cjs`, `tests/light-path.test.cjs`.
- Da non toccare (KEEP): `.claude/routing/telemetry.cjs`, `.claude/routing/policy.cjs`, `.claude/routing/icm.cjs`, `.claude/routing/quality-receipt.cjs`, `.claude/routing/light-path.cjs`, `.claude/routing/state.cjs`, `.claude/routing/criteria-proof.cjs`, `CLAUDE.md`, `package.json`, `.caronte/lint/eslint-baseline.json`, `.claude/routing/delivery.cjs`, `.claude/routing/autopilot.cjs` (li modifica la fase 03).
- Righe skip, todo o only nuove rispetto alla base vietate (skip ammesso solo con motivo win32, tool, formal, tlc o z3 nella stessa riga: strumento formale assente).

## Formati controllati dal verify

- `formal/suites/requirements.json`: `version` più le sei chiavi `properties`, `findings`, `cases`, `queries`, `expected`, `tlaDir`, che puntano ai file di `formal/requirements/` e a `formal/requirements/tla`.
- Niente Z3: `findings.json` è `{"version":1,"findings":[]}`, `expected.json` è `[]`, `queries.cjs` esporta `queries()` che restituisce `[]`; ogni proprietà ha `z3: false`. La tabella di `statusOf` la copre un test esaustivo (fase 02).
- `properties.json` (forma di `formal/criteria/properties.json`) cita in `tlc` `RQ_SAFE` (regge), `RQ_M1` e `RQ_M2` (mutanti), `RQ_PROBE_NeverAccepted` (raggiungibilita); i `casi` citano solo file di test esistenti (in questa fase `tests/formal-requirements.test.cjs`; 03 aggiunge gli altri).
- `cases.json`: modulo `RequirementAcceptance.tla`; `RQ_SAFE` exit 0 con marker `No error has been found`; `RQ_M1` e `RQ_M2` exit 12 con `Invariant Safe is violated`; `RQ_PROBE_NeverAccepted` exit 12 con `Invariant NeverAccepted is violated`. Un file `.cfg` per caso in `tla/`.
- Semantica: RQ_SAFE = accettato implica digest dell'accettazione uguale al digest del testo corrente e testo accettato uguale a quello del piano provato. RQ_M1: `status` confronta la revision invece del digest. RQ_M2: `accept` usa il digest del file corrente invece di quello del piano.
- Il verify esegue `node formal/gate.cjs --suite formal/suites/requirements.json`, che deve uscire con 0.

## Limiti e criteri di accettazione

- Nessun codice in `.claude/routing`. Niente `tests/fixtures`.
- Gate formale verde, test verdi (`tests/formal-requirements.test.cjs` e FLOOR), handoff scritto. Se `queries.cjs` acquista logica, l'esenzione cade: la fase va riprogettata con ricevuta di qualità.

## Criterio di arresto

Fermati quando il verify passerebbe e l'handoff è scritto. Non eseguire la suite completa né i check: li esegue l'orchestratore.
