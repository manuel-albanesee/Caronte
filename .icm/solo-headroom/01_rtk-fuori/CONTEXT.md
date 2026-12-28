# 01_rtk-fuori - RTK fuori dal kit, GateGuard da solo su Bash

Run: `.icm/solo-headroom/run.json`, base Git `a7444ee3`. Precondizione: nessuna (prima fase).
I comandi si eseguono dalla root del progetto.

## Obiettivo
Implementare la sezione «Fase 01: RTK fuori dal kit» di [decisione.md](../input/decisione.md)
(D1-D10, E1-E3) sui fatti di [fatti.md](../input/fatti.md). Il testo vincolante è decisione.md:
questo contratto la cita e non la riscrive.

## Input
- Di lavoro: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md).

## Scelte (riferimenti, non riassunti)
- D8: `.claude/hooks/gateguard-rtk.cjs` tiene nome e posizione, non lancia più processi.
- D4, D5, E1, E2, D3, D1/D2: `isPureRtkHook`, `retireRtkHooks`, `migrateGateHook`, `retireRtk`,
  `retireUserRtkHooks` in `rtk-setup.cjs`; la SessionStart non tocca mai i settings utente.
- D6, D9: `prepareGateGuard` sostituisce `prepareRtk`; via installatore, WinGet/brew/cargo e il
  messaggio «Sequenza GateGuard → RTK impossibile».
- Righe install.cjs (summary, `rtkHooksClear`, `isComplete`, `--rtk-path` rifiutata): `install`
  è debito noto, si cambiano solo righe e la logica va in funzioni piccole.
- D10: `rtk-permissions.cjs`.
- headroom-setup.cjs: E3 (0.46.0, revisione af9f752c…), `HEADROOM_CONTEXT_TOOL=rtk` tolta,
  `--no-rtk` resta; in più l'export `selectHeadroom(root)` di E6, perché il file è di questa fase.
- caronte-home.cjs e sync-dependencies.cjs: come in decisione.md.

## File condivisi (non output di questa fase)
`caronte.cjs` (testo d'uso), `previous-files.json` (`sidebarHashes`) e
`tests/install-cli.test.cjs` servono anche alle fasi 02 e 03: per non far decadere le ricevute
sono dichiarati solo tra gli output di 03_documenti. Il loro stato finale lo chiude la fase 03.

## Chi scrive cosa
- Worker: implementazione-sonnet (o ecc-tdd-guide), in TDD. `tests/rtk-autonomo.test.cjs` si
  riscrive senza chiamare `install` e copre c1-c5 a livello di funzione.
- Orchestratore: baseline e piano, revisione del diff, crapper e mutator light su
  `rtk-setup.cjs`, `rtk-permissions.cjs`, `.claude/hooks/gateguard-rtk.cjs` con
  `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"` e
  `--test-command "node --test tests/rtk-autonomo.test.cjs"`; poi il check.
- Test mirati:
  `node --test tests/rtk-autonomo.test.cjs tests/rtk-allow.test.cjs tests/install-cli.test.cjs tests/headroom-start.test.cjs tests/caronte-home.test.cjs tests/routing.test.cjs`.

## Output
- I file elencati in `run.json` per questa fase.
- `output/quality.json`, `output/review.json`.
- `output/solo-headroom-001/handoff.md`: log di azioni e motivi e la riga
  `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <12 hex>`.

## Check
Il verify in `run.json` fallisce se:
- `rtk-setup.cjs` o `install.cjs` contengono `winget` (maiuscole ignorate) o `Sequenza GateGuard`;
- `.claude/hooks/gateguard-rtk.cjs` contiene `spawnSync`;
- l'handoff manca o non ha la riga `Dryer:` nel formato richiesto;
- i test mirati falliscono;
- `node .claude/routing/quality-receipt.cjs check .icm/solo-headroom/01_rtk-fuori --tests tests/rtk-autonomo.test.cjs`
  esce con codice diverso da 0 e, nel suo stdout e stderr, manca ogni riga `RIFIUTO: ` oppure
  almeno una riga `RIFIUTO: ` non corrisponde per intero a una delle tre forme del debito noto
  di `install` (c8 di decisione.md):
  - `RIFIUTO: install.cjs: install ha CRAP <n> (limite 10)`;
  - `RIFIUTO: sopravvissuto <12 hex> (defn/install) in install.cjs senza motivazione`;
  - `RIFIUTO: sito non coperto <12 hex> (defn/install) in install.cjs senza motivazione`.

  Se tutte le righe `RIFIUTO: ` sono debito di `install`, il verify stampa quante ne ha accettate.
  Ogni altro rifiuto (altre funzioni, altri file, review, test) fa fallire la fase.
