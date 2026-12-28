# 02_aggiornamento - caronte update aggiorna Headroom esterno e non RTK

Run: `.icm/solo-headroom/run.json`, base Git `a7444ee3`.
Precondizione: `01_rtk-fuori` con ricevuta pass attuale. I comandi si eseguono dalla root.

## Obiettivo
Implementare la sezione «Fase 02: aggiornamento» di [decisione.md](../input/decisione.md)
(E4-E8) sui fatti di [fatti.md](../input/fatti.md). Il testo vincolante è decisione.md.

## Input
- Di lavoro: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md),
  [handoff della fase 01](../01_rtk-fuori/output/solo-headroom-001/handoff.md).
- Di riferimento, da non modificare: `headroom-setup.cjs` (`selectHeadroom`, già esportata
  dalla fase 01) e `rtk-setup.cjs` (`retireUserRtkHooks`). Se servono cambi lì, BLOCCATO.

## Scelte (riferimenti, non riassunti)
- dependencies.cjs: via `repositories.rtk`, `rtkVersion`, `updateRtk`, voce `rtk` di `sync`;
  `sessionApply = ['ecc']`.
- E4 `updateExternalHeadroom`, E5 `updatePipHeadroom` (interprete dal launcher, stato via
  importlib.metadata, gestori diversi da pip non toccati, mai cambio di major, Windows con
  processi in uso).
- E6 update-cli.cjs: `locateHeadroom` con lo stesso ordine di `caronte start`, etichetta
  `headroomCli`, `describe` con `hint`.
- E7 `retireUserRtkHooks` dopo gli aggiornamenti; E8 messaggio con Headroom assente.

## File condivisi (non output di questa fase)
`caronte.cjs` (testo), `previous-files.json` e `tests/install-cli.test.cjs` sono output della
sola fase 03; `tests/install-cli.test.cjs` resta comunque tra i test mirati.

## Chi scrive cosa
- Worker: implementazione-sonnet (o ecc-tdd-guide), in TDD. Prima
  `tests/headroom-pip.test.cjs` (nuovo, c7: pip normale e `--user`, gestore diverso, editable,
  major diverso, installazione fallita con comando, Windows in uso), poi il codice.
- Orchestratore: piano, revisione del diff, crapper e mutator light su
  `.claude/routing/dependencies.cjs` e `update-cli.cjs` con
  `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e
  `--test-command "node --test tests/headroom-pip.test.cjs"`; poi il check.
- Test mirati:
  `node --test tests/headroom-pip.test.cjs tests/dependencies.test.cjs tests/install-cli.test.cjs`.

## Output
- I file elencati in `run.json` per questa fase.
- `output/quality.json`, `output/review.json`.
- `output/solo-headroom-001/handoff.md`: log di azioni e motivi e la riga
  `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Check
Il verify in `run.json` fallisce se:
- `.claude/routing/dependencies.cjs` contiene `rtk-ai`;
- l'handoff manca o non ha la riga `Dryer:` nel formato richiesto;
- i test mirati falliscono;
- `node .claude/routing/quality-receipt.cjs check .icm/solo-headroom/02_aggiornamento --tests tests/headroom-pip.test.cjs`
  non è valido.
