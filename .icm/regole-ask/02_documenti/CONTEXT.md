# 02_documenti - CHANGELOG delle regole ask e del messaggio RTK

Run: `.icm/regole-ask/run.json`, base Git `e992ff9`. Precondizione: check di `01_codice` con
ricevuta valida. Comandi dalla root del progetto.

## Obiettivo
Documentare in `CHANGELOG.md` quanto consegnato in 01, secondo la sezione «Documenti» di
[decisione.md](../input/decisione.md), con i fatti di [fatti.md](../input/fatti.md) e
l'[handoff di 01](../01_codice/output/regole-ask-001/handoff.md).

## Scelte confermate
- Nuova prima sezione `## <titolo>` in italiano subito dopo `# Changelog`; le sezioni esistenti
  restano intatte e nell'ordine attuale.
- Contenuto: effetto misurato (con `*` interno il suffisso `:*` è letterale e la regola non chiede;
  la forma giusta è `apply*`), le 8 regole aggiornate, migrazione automatica all'installazione e
  all'aggiornamento che toglie solo le 8 vecchie e lascia le regole dell'utente, messaggio di
  `prepareRtk` che nomina i file coinvolti (`.claude/settings.json`, settings utente,
  `.claude/settings.local.json`); riconoscimento dell'hook RTK autonomo che lancia rtk tramite una
  variabile (D7), con un'unica funzione usata dall'installazione e dall'avviso d'avvio, e il limite
  accettato (una variabile che non cita rtk, come `"$RTK_BIN" hook claude`, non è riconosciuta).
- Limiti dichiarati: le regole `PowerShell` hanno la stessa forma ma non sono state provate;
  l'avviso d'avvio di `sync-dependencies` non nomina ancora il file.
- README: nessun cambio, il conto di 20 regole resta giusto.

## Chi scrive cosa
Worker implementazione-haiku: solo i file sotto. Documentazione senza logica: crapper e mutator
non si applicano (motivo: nessun file di codice tra gli output).

## File esatti
- `CHANGELOG.md`: la nuova prima sezione deve contenere `apply*`, `PowerShell`, `settings.local.json`
  e la parola `variabile`.
- `output/regole-ask-001/handoff.md`: file toccati e motivi.

## Criteri di accettazione
Il verify (in `run.json`) fallisce se la prima sezione di `CHANGELOG.md` è uguale a quella di
`e992ff9`, se la vecchia prima sezione non è più intatta, se la nuova non contiene `apply*`,
`PowerShell`, `settings.local.json` e `variabile`, se l'handoff manca o è vuoto, o se
`node --test tests/regole-sviluppo.test.cjs` fallisce.

## Casi limite
Non presentare il comportamento di PowerShell come verificato. Non citare numeri di riga del codice.

## Criterio di arresto
Fermati quando il verify della fase passa. Se l'handoff di 01 contraddice la decisione (per
esempio un messaggio diverso da D4 o un riconoscimento diverso da D7), restituisci BLOCCATO.
