# 02_documenti - CHANGELOG della nota sul formato di INPUT_FILES

Run: `.icm/nota-input-files/run.json`, base Git `b08f380`. Precondizione: check di `01_codice`
con ricevuta valida. I comandi si eseguono dalla root del progetto.

## Obiettivo
Documentare in `CHANGELOG.md` quanto consegnato in 01, secondo [decisione.md](../input/decisione.md),
sui fatti di [fatti.md](../input/fatti.md) e sull'[handoff di 01](../01_codice/output/nota-input-files-001/handoff.md).

## Input
- Di lavoro: l'[handoff di 01](../01_codice/output/nota-input-files-001/handoff.md).
- Di riferimento: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md) e
  `tests/regole-sviluppo.test.cjs` (deve restare verde).

## Scelte confermate
- Nuova prima sezione `## <titolo>`, in italiano, subito dopo `# Changelog`; le sezioni esistenti
  restano intatte e nell'ordine attuale.
- Contenuto: quando un brief è negato e INPUT_FILES manca, il diniego aggiunge una nota
  informativa con il formato `INPUT_FILES: ["prova.py"]` a inizio riga; anche una riga rientrata
  non conta come metadato e fa uscire la nota. INPUT_FILES resta facoltativo, nessun controllo
  cambia e la telemetria è la stessa.
- README: nessun cambio.

## Chi scrive cosa
Worker implementazione-haiku: scrive solo i file sotto. È documentazione senza logica: crapper e
mutator non si applicano perché tra gli output non c'è codice.

## File esatti
- `CHANGELOG.md`: la nuova prima sezione contiene `INPUT_FILES` e «a inizio riga».
- `output/nota-input-files-001/handoff.md`: file toccati e motivi.

## Criteri di accettazione
Il verify (in `run.json`) fallisce se:
- la prima sezione di `CHANGELOG.md` è uguale a quella di `b08f380`;
- la vecchia prima sezione non è più intatta;
- la nuova sezione non contiene `INPUT_FILES` e «a inizio riga»;
- l'handoff manca o è vuoto;
- `node --test tests/regole-sviluppo.test.cjs` fallisce.

## Casi limite
- Non presentare INPUT_FILES come obbligatorio. Non citare numeri di riga del codice.

## Criterio di arresto
Fermati quando il verify passa. BLOCCATO se l'handoff di 01 contraddice la decisione (per
esempio `validate` modificata o nota con un testo diverso).
