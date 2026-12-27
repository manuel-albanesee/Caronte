# 01_ammissione - delega e debito nella stessa transazione (PR 13; P06b; T25, T32)

Run `.icm/formale-ammissione/run.json` (runId `formale-ammissione-001`). Comandi dalla root.
Fonte unica: `../input/decisione.md` (evaluate, checkRouting, authorize sotto lock, admission.json, recupero, sospensione, RIMEDIO).

## Scopo
`light-path.evaluate` valuta senza scrivere e ritorna effetti `ref` e `file`; `delivery.authorize` ripete la valutazione di
`policy.checkRouting` sotto il lock della delega e passa gli effetti a `state.authorize`; un diniego non scrive nulla.
Intenzione `admission.json` prima degli effetti, recupero dopo arresto senza aprire deleghe, stato sospeso con
`resume --confirm`, debito trasferito non riassegnabile, richiesta ripetuta idempotente. Messaggi di diniego invariati.

## Chi scrive cosa
- implementazione-sonnet: `tests/light-admission.test.cjs`, `tests/light-path.test.cjs`, `tests/grant-state.test.cjs`
  (lock di state.cjs), `formal/properties.json`
  (F02, F08, F11; T25, T32), `previous-files.json` (hash precedenti dei file .claude modificati), handoff
  `output/formale-ammissione-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).
- Orchestratore (riservato .claude/**): `.claude/routing/state.cjs`, `.claude/routing/light-path.cjs`,
  `.claude/routing/delivery.cjs`, `.claude/routing/policy.cjs`, `.claude/hooks/validate-agent-brief.cjs`; poi `output/review.json`
  (`node .claude/routing/quality-receipt.cjs review .icm/formale-ammissione/01_ammissione --base <commit di base>`) e
  `output/quality.json`: `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/light-admission.test.cjs tests/attempts-hook.test.cjs tests/grant-state.test.cjs tests/delivery-guards.test.cjs" --receipt .icm/formale-ammissione/01_ammissione .claude/routing/state.cjs .claude/routing/light-path.cjs .claude/routing/delivery.cjs .claude/routing/policy.cjs .claude/hooks/validate-agent-brief.cjs`.

## File esatti
Solo gli outputs del manifest, compreso `../../../tests/grant-state.test.cjs` (test del lock di state.cjs).
Input: `../input/decisione.md` e `../../../tests/light-path-settle.test.cjs` (da non modificare).
`tests/delivery-guards.test.cjs` (dalla PR 7, `.icm/formale-stato/02_delivery`) copre i rifiuti di authorize, discard, review isolata ed enforceWorker isolato di delivery.cjs: si esegue soltanto, non si modifica e non è fra gli outputs.

## Test mirati
`node --test tests/light-admission.test.cjs tests/attempts-hook.test.cjs tests/grant-state.test.cjs tests/delivery-guards.test.cjs`
`tests/attempts-hook.test.cjs` sostituisce `tests/light-path-settle.test.cjs`: esegue nel processo l'hook
`validate-agent-brief.cjs` toccato dalla fase, mentre light-path-settle non copre le funzioni toccate, dura oltre un minuto
e resta nella suite completa in CI.

## Criteri
Quelli di decisione.md, punti 1-7: diniego senza scritture; recupero che completa o annulla gli effetti (ref cancellato
solo se prima assente); intenzione illeggibile messa da parte come `.scartato`; secondo RIMEDIO negato con il messaggio
del trasferimento; CRAP < 10, mutanti e coppie dryer motivati.
Lock di state.cjs (test in `tests/grant-state.test.cjs`): il temporaneo del lock occupato non lascia il lock preso;
la rimozione del temporaneo e di `.break` riprova sugli errori passeggeri di Windows.
Verify: `node .claude/routing/quality-receipt.cjs check .icm/formale-ammissione/01_ammissione --tests tests/light-admission.test.cjs tests/attempts-hook.test.cjs tests/grant-state.test.cjs tests/delivery-guards.test.cjs`.

## Arresto
Fermarsi quando i test mirati passano; per modificare un input o un file fuori dagli outputs, fermarsi e chiedere.
Non eseguire icm.cjs check ne la suite completa.
