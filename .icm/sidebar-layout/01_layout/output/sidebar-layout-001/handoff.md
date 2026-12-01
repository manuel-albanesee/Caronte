# Handoff 01_layout

File modificati dal worker: `.claude/skills/caronte-panel/hooks/view.js`, `tests/panel.test.cjs`.

Il worker non ha potuto eseguire il test mirato: `delivery.cjs check` rispondeva "Nessun test mirato autorizzato" perche' nel progetto manca `.claude/settings.json`, quindi gli hook del kit non aprono il grant (`active.json` assente). I test li ha eseguiti l'orchestratore: `node --test tests/panel.test.cjs`, 8/8 pass, dopo aver letto il diff completo.

| Criterio | Esito | Prova | Vincolo aperto |
| --- | --- | --- | --- |
| c1 | soddisfatto | logo 2 righe (1 sotto 12) con attive, 20% senza; asserzione in 'compact layout' | nessuno |
| c2 | soddisfatto | scheda attiva di 5 righe; riga test solo con fail/stale | nessuno |
| c3 | soddisfatto | scheda conclusa di 2 righe con "3 operazioni", nessuna riga "› a" | nessuno |
| c4 | soddisfatto | 10 concluse a 60x40, schede intere, "pag n/m", tutte viste | attive oltre lo spazio disponibile troncate, non paginate |
| c5 | soddisfatto | 22 colonne senza modello/Cache; 10 righe solo intestazione e attive | nessuno |
| c6 | soddisfatto | chiavi `page`, `pageCount`, `tree` su 3 dimensioni x 0/2/10 schede | nessuno |

Note di design: la scheda conclusa e' su due righe, `stato · data · N operazioni` e `In x Out y · profilo · task`. Aggiornate le asserzioni vecchie sul logo al 20% con attive, sulla paginazione a 40x16 (ora con piu' concluse) e sulle operazioni elencate nello storico.

Fuori perimetro: GUIDA.md (sezione sidebar, righe 210-222) descrive ancora il layout 20/60/20 con logo grande e va aggiornata.
