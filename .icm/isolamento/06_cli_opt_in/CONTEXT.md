# 06_cli_opt_in — P4: scelta esplicita dell'isolamento (mai di default)

Decisione dell'utente: la modalità isolata NON è attiva di default; la sceglie l'utente. L'utente non è raggiungibile durante il lavoro: decidi tu la soluzione migliore e annota ogni scelta bloccante nell'handoff (sezione "Scelte").

## Stato
`isolation.cjs` (nucleo, backend sandlock/mxc/simulato) e `isolated-delivery.cjs` (candidato, patch, ricevute, review, apply, `confinedSpawnSync`) esistono. `delivery.cjs` e `icm.cjs` usano il runner confinato solo con `CARONTE_ISOLATION=1` e `CARONTE_ISOLATION_MODULE` (percorso assoluto), `CARONTE_ISOLATION_BACKEND`. Nessun comando CLI guida l'utente. `install.cjs` non deve MAI impostare queste variabili.

## Da fare
1. `isolate-cli.cjs` (root, kebab-case) con sottocomandi richiamati da `caronte.cjs` (`caronte isolate <sub>`), tutti con codici di uscita stabili e messaggi leggibili:
   - `status`: mostra se l'isolamento è attivo nel progetto (legge `.claude/settings.local.json` env), backend scelto, esito del probe, modulo.
   - `probe [--backend sandlock|mxc]`: esegue il probe del backend e stampa capability/tier; backend assente = BLOCCATO (exit 78), mai un fallback non confinato.
   - `enable --backend <sandlock|mxc>`: richiede il probe riuscito, poi scrive in `settings.local.json` env `CARONTE_ISOLATION=1`, `CARONTE_ISOLATION_MODULE=<percorso assoluto di isolated-delivery.cjs del checkout>`, `CARONTE_ISOLATION_BACKEND`. Merge idempotente, preserva il resto, backup come fa install.cjs. Senza `--backend` o con backend non supportato: errore, nessuna scrittura. Il backend simulato è ammesso solo con `--allow-simulated` ed è marcato "non attestato" nello status.
   - `disable`: rimuove solo queste tre chiavi (rollback), idempotente.
   - `run <spec.json>`: esegue il comando della spec nel runner confinato con elenco esplicito di tool consentiti nella spec; il worker NON può fornire override di policy, backend, env o percorsi fuori dalla spec validata (rifiuta chiavi sconosciute); tool inatteso = stop con BLOCCATO.
2. `caronte.cjs`: aggiungi `isolate` al dispatcher e all'usage, senza cambiare gli altri comandi.
3. Il default resta disattivato: test che dimostrano che `install-project` e `update` non scrivono le variabili e che senza `enable` `delivery.cjs`/`icm.cjs` usano `spawnSync`.
4. Test `tests/isolate-cli.test.cjs`: status senza opt-in; enable con backend assente = BLOCCATO e nessuna scrittura; enable con probe iniettato valido scrive le tre chiavi; idempotenza; disable rimuove solo quelle e preserva altre chiavi; run rifiuta chiavi di override sconosciute e tool non elencati; il simulato richiede `--allow-simulated`. Nessun test deve toccare il settings reale dell'utente: usa cartelle temporanee e rimuovile.
5. Lancia i test mirati (isolate-cli, isolation, isolation-wiring, isolated-delivery).

## Esito
Handoff con file toccati, test, sezione "Scelte" (decisioni prese al posto dell'utente) e cosa NON è attestato (canale Claude reale, backend reali assenti su questo host).
