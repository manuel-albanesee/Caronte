# Handoff 05_verifica

## Azioni e motivi
- Scritto prima `tests/ptc-default-doc.test.cjs` (test-first): sezioni `##` richieste, `CARONTE_PTC_MCP=off`, matrice con coordinatore / subagent non isolati / isolamento strict, ReDoS e TOCTOU, PTC dell'API, percentuali tracciabili in `misura.md`, comandi `node --test` della sezione Evidenze verso file esistenti. Solo `readFileSync`/`existsSync`, funziona con root con symlink.
- Scritto `docs/Caronte_PTC_Default.md` in italiano con le evidenze fornite dal brief (conteggi e frazioni, nessun esito inventato). Le uniche percentuali (20%, 68,3%) compaiono verbatim in `misura.md`.

## Non eseguito
Suite completa, crapper e mutator: spettano all'orchestratore; documentazione senza logica per il dossier. Il test del dossier non è codice di prodotto.

## Verifica
Il check mirato del piano viene lanciato dopo questo handoff.
