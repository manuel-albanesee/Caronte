# Handoff 01_correzioni

## Log (Keep a Log)
- Aggiunto `rtk-permissions.cjs` (14 allow, 6 ask, apply/remove idempotenti) e cablato in `install.cjs` (`rtkPermissionsEnabled`).
- `install.cjs`: `extraAssets` (ub-quality, Autopilota) in `kitAsset` e nel ramo non-snapshot.
- `auto-update.cjs`: `snapshotAt` include gli asset extra ed è esportata.
- `previous-files.json`: hash precedenti di CONSEGNA.md, delivery.cjs e ub-quality.cjs in `sidebarHashes`. Motivo: la suite completa ha mostrato la convenzione esistente (C1 impone gli hash a 9b69fd9 in `sidebarHashes`).
- Fixture aggiornate (`updaterFiles`, `copyKitFiles`) con `rtk-permissions.cjs`; `ptc-local-install` ammette i due asset.
- Documentazione: CHANGELOG, README.it, README.

- Refactoring senza cambi di comportamento: `isRtkHook`, `knownHashes`, `presentExtraAssets`, `syncRtkPermissions` (testate direttamente in rtk-allow.test.cjs).

## Criteri
- A1-A4: tests/delivery-node-ts.test.cjs (nodeTypeScriptFlags, valori limite 22.5/22.6/22.17/22.18).
- A5: stesso file (array argomenti completo per js/cjs/mjs/ts con e senza selector; tsx/jsx rifiutati).
- A6, A7, A8: tests/rtk-allow.test.cjs (unione idempotente, rimozione esatta, 14 regole sicure).
- A9a-d: tests/rtk-allow.test.cjs (install con RTK, aggiornamento automatico, RTK assente o in errore, updateProject reale su kit git temporaneo con commit di aggiornamento).
- A10: tests/kit-extra-assets.test.cjs. A11: stesso file (snapshotAt in repo git temporaneo). A12: stesso file (hash esatti e conflitto su byte alterato; il vecchio delivery.cjs reale non è riproducibile senza git, quindi meccanismo provato con hash sostitutivo).
- A13: tests/delivery-node-ts.test.cjs (plan, authorize, check in repo temporaneo); saltato se Node non supporta TS.

## Verifica
`node --test` sui 7 file mirati: 117 pass, 0 fail, 6 skip (preesistenti o A13 se applicabile). Suite completa, crapper e mutator non eseguiti (compito dell'orchestratore).

## Mutanti attesi
Sopravvissuti equivalenti possibili: `extraAssets` presente sia nella scansione sia nello snapshot (idempotente). Equivalenti: `list ?? ` -> `||` in `ruleList` (list è solo undefined o array, sempre truthy); `group?.hooks ?? []` -> `||` in `rtkConfigured` (hooks è elenco o assente); `previous[group]?.[rel] ?? []` -> `||` in `knownHashes` (gli hash sono stringhe non vuote o elenchi). Gli altri rami di `rtk-permissions.cjs` e `rtkPermissionsEnabled` sono coperti da asserzioni dirette.

## Qualità
- Funzioni nuove tutte sotto CRAP 10 (massimo 8,0).
- Mutator sulle righe toccate senza sopravvissuti oltre ai 3 equivalenti motivati.
- Debito preesistente NON risolto: `install()` CRAP 253 (prima 284,5 con le righe della prima stesura; complessità da 169 a 151), `testCommand()` 46 e `snapshotAt()` 19,6 con complessità invariata. Per questo la ricevuta di qualità completa (CRAP < 10 su ogni funzione toccata) non è ottenibile senza riscriverle, e non è stata emessa.
- Prova con Claude Code reale delle 20 regole e aggiornamento reale dalla versione precedente del kit, eseguiti dal coordinatore: cambiano solo CONSEGNA.md, delivery.cjs, ub-quality.cjs e Caronte_Autopilota.md.
