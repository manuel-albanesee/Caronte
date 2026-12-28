# Fatti: RTK non è più un componente di Caronte

Base Git a7444ee3 (origin/main). Origine: richiesta di manuel del 28/12/2026.

## Richiesta (parole di manuel)
"se esiste già Headroom installato e RTK no: utilizzo solo Headroom; se esiste RTK installato e Headroom no: installo Headroom ma disattivo RTK. RTK non deve essere più un servizio esterno di Caronte, dato che è già incluso in Headroom."
Prova reale di manuel (Windows, Headroom 0.28.0 installato con pip utente, RTK 1.4.0 da WinGet, PR 68 installata): `caronte update` riesce, `caronte install-project --verify` si ferma con "Sequenza GateGuard → RTK impossibile: hook RTK autonomi in C:\Users\Manuel\.claude\settings.json". Ha dovuto togliere l'hook a mano.

## Headroom (sorgenti dei pacchetti PyPI 0.28.0 e 0.44.0, CHANGELOG ufficiale)
- Fino alla 0.32 `headroom wrap claude` scarica RTK in ~/.headroom/bin (o riusa quello nel PATH) ed esegue `rtk init --global --auto-patch`, che scrive l'hook `rtk hook claude` nei settings utente. 0.33.0: facoltativo e spento. 0.34.0 (5/8/2026, issue 2677): RTK rimosso.
- Dalla 0.34.0 `wrap` termina con errore con --context-tool, --no-context-tool o HEADROOM_CONTEXT_TOOL impostata (anche a `rtk`). Toglie solo gli hook RTK che puntano a ~/.headroom/bin, non quelli dell'utente.
- La compressione degli output degli strumenti la fa il proxy di Headroom, in ogni versione, senza RTK.
- Il kit installa la 0.44.0 fissata (`headroom-setup.cjs`) e riusa un Headroom esterno di qualsiasi versione.

## Dove vive RTK oggi nel kit
- `rtk-setup.cjs` (282 righe): `installRelease`, `findExecutable`, `hasBashHook`, `userSettingsFile`, `autonomousRtkHookFiles`, `readUserSettings`, `removeStandaloneRtk`, `prepareRtk` (scelta di GateGuard, installazione e verifica del binario, registrazione dell'hook), `prepareCheckedRtk`.
- Hook registrato in settings.local.json: matcher `^(Bash|PowerShell)$`, `node ${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs <gateguard-fact-force.js o vuoto> <rtk>`, timeout 20, onFailure block.
- `.claude/hooks/gateguard-rtk.cjs`: `run(input, gate, rewrite, env)`; GateGuard su Bash, poi riscrittura RTK; nega se RTK_DISABLED o binario irraggiungibile. Esporta `isAutonomousRtkHook`, `isGateGuardDisabled`, `isRtkDisabled`.
- `.claude/hooks/sync-dependencies.cjs`: `gateRtkStatus` e messaggio d'avvio `Caronte: GateGuard → RTK ...`.
- `install.cjs`: riga ~200 percorsi `CARONTE_<NOME>_PATH` per ecc, headroom, rtk; ~258-267 `configureRtk`, `CARONTE_RTK_EXECUTABLE`, `syncRtkPermissions`; `USAGE`, `parseCli` (`--rtk-path`, `--gate-rtk`), `isComplete`, `installOutcome`, `runInstall`. `install` ha complessità altissima (debito noto): cambiare solo righe, mettere la logica in funzioni piccole altrove.
- `rtk-permissions.cjs`: RTK_ALLOW 14 regole, RTK_ASK 6. Di queste SENZA rtk nel comando: allow `Bash(node .claude/routing/delivery.cjs plan|review|handoff:*)`, ask `Bash(git *--ou*)`. Oggi si applicano solo con RTK configurato.
- `.claude/routing/dependencies.cjs`: `repositories.rtk`, `sessionApply = ['ecc','rtk']`, `rtkVersion`, `updateRtk`, voce `rtk` in `sync`. `update-cli.cjs`: `labels.rtk`.
- `headroom-setup.cjs`: `addRtkToPath` in `launchEnvironment`; `headroomLaunchArgs` aggiunge `--no-rtk` se l'aiuto lo elenca (PR 68, va tenuto).
- `.claude/routing/caronte-home.cjs`: `.caronte/.rtk` e RTK_CONFIG_DIR, RTK_DB_PATH, RTK_RECALL_DB, RTK_TEE_DIR, RTK_AUDIT_DIR, scritte anche nei settings.local.json. `.claude/routing/policy.json` riga 266 `.caronte/.rtk/` tra gli exemptWritePrefixes.
- `caronte.cjs` testo d'uso.
- `CLAUDE.md` riga 11 ("Routing, ICM, RTK e FSR sono obbligatori..."), riga 38 e altri punti; documenti: README.md, README.it.md, GUIDA.md, DIPENDENZE.md, TECHNICAL.md, INSTALL_PROMPT.md, NOTICE.md, TELEMETRY.md, `.claude/skills/ub-mode/SKILL.md`, `rollback.cjs` (messaggio KEPT).
- Test: tests/rtk-autonomo.test.cjs, rtk-allow.test.cjs, routing.test.cjs (righe ~472, 542, 645-730, 846, 889, 948), dependencies.test.cjs, headroom-start.test.cjs, install-cli.test.cjs, caronte-home.test.cjs, auto-update.test.cjs (updaterFiles), formal-doctor.test.cjs (copyKit).

## Vincoli
- L'aggiornamento automatico (`install(..., configureRtk=null, { automatic: true })`) NON rifà l'hook: i progetti installati tengono la registrazione vecchia con il percorso rtk in args[2]. Il file `.claude/hooks/gateguard-rtk.cjs` deve quindi tenere nome e posizione e ignorare args[2]: così l'aggiornamento basta a spegnere RTK.
- GateGuard non si indebolisce: sempre prima dell'esecuzione su Bash, onFailure block.
- I settings utente (`<CLAUDE_CONFIG_DIR oppure ~/.claude>/settings.json`) stanno fuori dal progetto: copia accanto prima di scrivere, scrittura atomica, BOM e JSON illeggibile gestiti (illeggibile: non si tocca, si segnala). --dry-run e --verify non scrivono mai.
- Un hook che oltre a rtk fa altro (es. `log.sh && rtk hook claude`) non va cancellato: si segnala da togliere a mano.
- Il binario RTK dell'utente non si disinstalla.
- Regole ask/allow dell'utente intatte. File distribuiti cambiati: impronta sha256 della versione a base in `previous-files.json`, `sidebarHashes`.
- Se Headroom manca e la sua installazione fallisce, l'hook RTK dell'utente resta (niente compressione persa) e l'errore di Headroom dà codice 1.
- tests/auto-update.test.cjs e formal-doctor.test.cjs copiano un elenco parziale di file: un modulo nuovo richiesto da install.cjs va aggiunto lì. Meglio non creare moduli nuovi.
- tools/caronte-bench resta com'è: banco di una misura conclusa, con regole rtk proprie.

## Proposta dell'orchestratore da valutare
Fase 01 (utile con qualunque scelta): in `rtk-setup.cjs` `retireRtkHooks` toglie gli hook autonomi puri da settings utente (con copia), di progetto e locali; l'installazione non lancia più errore; --verify riporta il conflitto con verified false.
Fase 02 (solo con "Headroom senza RTK"): via installatore, riscrittura, aggiornamento, PATH, variabili, regole `rtk ...`; `prepareRtk` diventa la sola registrazione di GateGuard; le regole senza rtk si applicano sempre; `--rtk-path` rifiutato con messaggio chiaro; `HEADROOM_CONTEXT_TOOL=rtk` tolta dall'env di avvio.
Fase 03: documenti e CLAUDE.md.
