# Fatti: chi rimette l'hook RTK nei settings utente

Base Git: 21f7641 (ramo della PR 66, con main unito).

## Causa, riprodotta
- `caronte start` (funzione `start` di `caronte.cjs`) avvia `headroom [entry] wrap claude <args>`.
- Headroom 0.28.0, `cli/wrap.py`: se manca `--no-context-tool` (alias `--no-rtk`) chiama `_setup_rtk`, che esegue `rtk init --global --auto-patch`. RTK 1.4.0 scrive in `~/.claude/settings.json` un hook PreToolUse Bash `rtk hook claude`, più RTK.md e un riferimento in CLAUDE.md utente. Riprodotto su Linux con una HOME temporanea.
- Quell'hook autonomo è in conflitto con la sequenza GateGuard → RTK: `caronte install-project` si ferma (`prepareRtk`). Nella prova di manuel l'hook è tornato dopo una rimozione.
- Con `HEADROOM_CONTEXT_TOOL=lean-ctx` Headroom 0.28.0 configura lean-ctx al posto di rtk.

## Versioni di Headroom
- Controllate 0.21.8, 0.25.0, 0.28.0, 0.29.0, 0.30.0, 0.31.0, 0.32.1, 0.33.0: eseguono `rtk init --global`.
- 0.34.0, 0.36.4, 0.44.0, 0.46.0: non lo eseguono più.
- Nella 0.46.0 `--no-context-tool` è un'opzione nascosta che ferma l'avvio con un errore. Non va passata.
- L'aiuto `headroom wrap claude --help` della 0.28.0 contiene `--no-context-tool, --no-rtk  Skip CLI context-tool setup`. Nella 0.46.0 l'opzione è `hidden=True` e non compare.

## Codice di Caronte
- `caronte.cjs` `start(args)`: `wrapOptions` sono gli argomenti prima di `--`; toglie `--headroom-python`; trova `executable`; `entry = python ? pythonEntry : []`; calcola `env`; `spawn(executable, [...entry, 'wrap', 'claude', ...args])`. Le opzioni sconosciute a Headroom passano a Claude Code.
- Aggiorna le dipendenze prima dell'avvio, quindi la versione va letta dopo `startSync`.
- `headroom-setup.cjs`: `execute(root, exe, args, timeout)` (spawnSync con output catturato), `probeHeadroom` esegue già `--version` e `wrap claude --help` e controlla solo lo stato. `start` non chiama `probeHeadroom`.
- `caronte.cjs` è in cima al repo e non è distribuito nei progetti; lo stesso vale per `headroom-setup.cjs`.

## Test esistenti da non modificare
- `tests/routing.test.cjs`, «caronte start launches Headroom directly and forwards Claude options»: il finto Headroom stampa gli argomenti ed esce con 23 per ogni comando; gli argomenti attesi sono esattamente `wrap claude <opzioni>`.
- `tests/auto-update.test.cjs`, «caronte start updates the project from its checkout before opening Headroom».

## Vincoli
- `caronte.cjs` `start` ha già complessità alta: ogni funzione toccata deve restare sotto CRAP 10, senza debito. Se serve, la logica nuova va in una funzione separata esportata da un modulo che i test possono caricare.
- Test nuovi in un file dedicato, che non chiama `install`.
- Una prova dell'aiuto che fallisce non deve impedire l'avvio.

## Punto delicato sul test esistente
Il finto Headroom di «caronte start launches Headroom directly…» registra ogni chiamata in `headroom-invocations`, e il test confronta il file intero con una sola riga. Una prova `wrap claude --help` prima dell'avvio aggiunge una riga (`["wrap","claude","--help"]`, oppure con i tre argomenti di `pythonEntry` davanti). Quindi o si legge la versione senza lanciare Headroom, o il test va aggiornato in modo altrettanto esatto (due righe attese, nell'ordine). Tempo misurato dell'aiuto della 0.28.0: 0,3 s. Provato: la 0.46.0 con `--no-context-tool` si ferma con «CLI context tools … have been removed», e il suo aiuto non contiene il testo «context-tool».
