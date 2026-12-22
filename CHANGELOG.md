# Changelog

## PTC v3

- Ricette del runner (vedi `docs/Caronte_PTC_Ricette.md`), router, handle di sessione, cache, apprendimento controllato, benchmark offline.
- Installer: i file generati di `tools/ptc-local` (fixture, report, log, jsonl) non vengono copiati; `previous-files.json` ha il gruppo `ptcV3Hashes` (origine c6d3983) per aggiornare senza conflitti.
- Compatibilita: i piani v1 restano invariati; nuovo codice di uscita `E_INCOMPLETE` (7). Opt-out: `CARONTE_PTC_MCP=off`.
