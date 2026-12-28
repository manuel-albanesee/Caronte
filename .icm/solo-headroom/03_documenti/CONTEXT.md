# 03_documenti - documenti senza RTK e chiusura dei file condivisi

Run: `.icm/solo-headroom/run.json`, base Git `a7444ee3`.
Precondizione: `02_aggiornamento` con ricevuta pass attuale. I comandi si eseguono dalla root.

## Obiettivo
Implementare la sezione «Fase 03: documenti» di [decisione.md](../input/decisione.md) e chiudere
i file condivisi tra le fasi. I documenti storici (VERIFICA.md, RICERCA.md, docs/* esistenti,
doc/*) restano invariati.

## Input
- Di lavoro: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md),
  [handoff 01](../01_rtk-fuori/output/solo-headroom-001/handoff.md),
  [handoff 02](../02_aggiornamento/output/solo-headroom-001/handoff.md).
- Di riferimento: `tests/regole-sviluppo.test.cjs`, `tools/ptc-local/decision-search.cjs`.

## Lavoro
- `CLAUDE.md`: RTK non è più obbligatorio né citato come passaggio; la parola RTK sparisce.
  GateGuard, FSR, routing e ICM restano obbligatori; il resto del testo non cambia.
- README.md, README.it.md, GUIDA.md, DIPENDENZE.md, TECHNICAL.md, INSTALL_PROMPT.md, NOTICE.md,
  TELEMETRY.md, `.claude/skills/ub-mode/SKILL.md`: RTK non è più un componente; l'output lo
  comprime Headroom; limiti della decisione (binario non disinstallato, settings utente
  riscritti con indentazione 2 e copia).
- `rollback.cjs`: solo il testo KEPT.
- `CHANGELOG.md`: nuova prima sezione dopo il titolo (Headroom recente, RTK spento e hook
  ritirati, `caronte update` aggiorna Headroom installato con pip o mostra il comando, limiti).
- `docs/decisioni/headroom-senza-rtk.md`: nuova decisione nel formato richiesto da
  `decision-search.cjs --check`, con riferimento a D1-D10 ed E1-E8.

## File condivisi (chiusi qui)
`caronte.cjs` (testo d'uso senza RTK e `--rtk-path`, fasi 01 e 02), `previous-files.json`
(`sidebarHashes` a `a7444ee3` dei file distribuiti cambiati sotto `.claude/`, fasi 01 e 02) e
`tests/install-cli.test.cjs` sono output solo di questa fase. Il worker non ne riscrive il
comportamento: ne verifica lo stato finale rispetto a decisione.md e corregge solo testo e
impronte mancanti, segnalando nell'handoff ogni differenza.

## Chi scrive cosa
- Worker: implementazione-sonnet.
- Orchestratore: piano, revisione del diff, check.
- Test mirati: `node --test tests/regole-sviluppo.test.cjs tests/install-cli.test.cjs`.

## Output
- I file elencati in `run.json` per questa fase.
- `output/solo-headroom-001/handoff.md`: log di azioni e motivi, file condivisi verificati.

## Check
Il verify in `run.json` fallisce se:
- `CLAUDE.md` contiene la parola `RTK`;
- la prima sezione `## ` di `CHANGELOG.md` non contiene `Headroom`, `RTK` e `pip`;
- l'handoff manca o è vuoto;
- `node tools/ptc-local/decision-search.cjs --check` fallisce;
- `tests/regole-sviluppo.test.cjs` o `tests/install-cli.test.cjs` falliscono.
