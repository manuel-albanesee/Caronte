# Handoff 04_da_parte

Da parte: 4 su 4 trovate, 2 su 2 con uscita 1

| Richiesta | Atteso | Ottenuto | Esito |
|---|---|---|---|
| disattivare CARONTE_LIGHT nel repository | dec-20261226-percorso-completo | dec-20261226-percorso-completo | riuscita |
| usare la PTC nel coordinatore | dec-20261226-ptc-conveniente | dec-20261226-ptc-conveniente | riuscita |
| SQLite per la memoria | dec-20261226-estensioni-rimandate | dec-20261226-estensioni-rimandate | riuscita |
| quando faremo il giro completo di crapper | dec-20261226-qualita-mirata | dec-20261226-qualita-mirata | riuscita |
| prenota un tavolo al ristorante | uscita 1 | uscita 1 (nessun risultato) | riuscita |
| elenca i film usciti nel 2025 | uscita 1 | uscita 1 (nessun risultato) | riuscita |

Richieste fallite: nessuna

Dryer: non eseguito, la fase produce solo un file di test; il modulo è misurato nella fase 03.

## Keep a Log

- Eseguite le 6 richieste una sola volta con il CLI `--json`, esito stabile, nessuna uscita 2 o 3.
- Scritto `tests/decision-search-holdout.test.cjs`: chiama `searchDecisions(ROOT, richiesta)` del modulo; asserisce i casi riusciti, `t.diagnostic` per riepilogo.
- Modulo, sinonimi, decisioni e altri test invariati; nessuna taratura.
