# Changelog

## Correzioni del kit

- D1: i test TypeScript del runner node di `delivery.cjs` partono senza opzioni da Node 22.18; da 22.6 a 22.17 usano `--experimental-strip-types`; nelle versioni precedenti l'errore indica il requisito.
- D2: con RTK configurato l'installatore aggiunge a `permissions.allow` e `permissions.ask` 20 regole minime (`rtk-permissions.cjs`): lettura Git e `delivery.cjs plan|review|handoff` consentiti, `apply` e i comandi Git con `--output`, che scrivono file, con richiesta. Le regole si rimuovono se RTK non è più configurato; quelle dell'utente restano.
- D3/D4: `tools/ub-quality/ub-quality.cjs` e `docs/Caronte_Autopilota.md` vengono installati e aggiornati.
- `ub-quality.cjs --run` non lascia più `.metrics/` nella root: la parcheggia in `.caronte/.metrics` (riusata dal mutator al giro successivo) oppure la elimina se `.caronte` manca; una `.metrics` dell'utente non si tocca.
- Aggiornamento: `previous-files.json` include in `sidebarHashes` gli hash precedenti dei file del kit per evitare falsi conflitti.

## PTC v3

- Ricette del runner (vedi `docs/Caronte_PTC_Ricette.md`), router, handle di sessione, cache, apprendimento controllato, benchmark offline.
- Installer: i file generati di `tools/ptc-local` (fixture, report, log, jsonl) non vengono copiati; `previous-files.json` ha il gruppo `ptcV3Hashes` (origine c6d3983) per aggiornare senza conflitti.
- Compatibilita: i piani v1 restano invariati; nuovo codice di uscita `E_INCOMPLETE` (7). Opt-out: `CARONTE_PTC_MCP=off`.
