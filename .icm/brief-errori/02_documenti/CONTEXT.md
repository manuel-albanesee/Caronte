# 02_documenti - CHANGELOG del diniego con tutti i requisiti mancanti

Run: `.icm/brief-errori/run.json`, base Git `3de0d77`. Precondizione: check di `01_codice` con
ricevuta valida. I comandi si eseguono dalla root del progetto.

## Obiettivo
Documentare in `CHANGELOG.md` quanto è stato consegnato nella fase 01, secondo la sezione
«Documenti» di [decisione.md](../input/decisione.md). Le fonti sono i fatti di
[fatti.md](../input/fatti.md) e l'[handoff di 01](../01_codice/output/brief-errori-001/handoff.md).

## Input
- Di lavoro: l'[handoff di 01](../01_codice/output/brief-errori-001/handoff.md).
- Di riferimento: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md) e
  `tests/regole-sviluppo.test.cjs` (deve restare verde).

## Scelte confermate
- La nuova prima sezione `## <titolo>`, in italiano, va subito dopo `# Changelog`. Le sezioni
  esistenti restano intatte e nell'ordine attuale.
- Contenuto della sezione:
  - Un brief negato riceve un solo diniego. Il diniego si apre con il primo errore di oggi e
    aggiunge «Correggi insieme anche» con gli altri requisiti mancanti. Nel caso di manuel questi
    sono `ECC_QUERY`, `INPUT_FILES` scritto senza JSON (ora con un messaggio che lo nomina) e
    `ROUTING` mancante.
  - Quando manca la classe, una nota informativa indica le classi il cui tetto di modello è
    superato.
  - Nessun controllo si allenta. La telemetria registra ancora un solo motivo.
- Limite dichiarato: l'obbligo di una fase ICM per una scrittura e lo stop dopo due correzioni si
  segnalano ancora da soli.
- README: nessun cambio.

## Chi scrive cosa
Worker implementazione-haiku: scrive solo i file elencati sotto. È documentazione senza logica,
quindi crapper e mutator non si applicano, perché tra gli output non c'è nessun file di codice.

## File esatti
- `CHANGELOG.md`: la nuova prima sezione deve contenere `ECC_QUERY`, `INPUT_FILES`, `ROUTING` e la
  parola `Limite`.
- `output/brief-errori-001/handoff.md`: file toccati e motivi.

## Criteri di accettazione
Il verify (in `run.json`) fallisce se:
- la prima sezione di `CHANGELOG.md` è uguale a quella di `3de0d77`;
- la vecchia prima sezione («Regole di conferma e hook RTK autonomi») non è più intatta;
- la nuova sezione non contiene `ECC_QUERY`, `INPUT_FILES`, `ROUTING` e `Limite`;
- l'handoff manca o è vuoto;
- `node --test tests/regole-sviluppo.test.cjs` fallisce.

## Casi limite
- Non presentare come risolti l'obbligo della fase ICM né lo stop dopo due correzioni.
- Non citare numeri di riga del codice.

## Criterio di arresto
Fermati quando il verify della fase passa. Restituisci BLOCCATO se l'handoff di 01 contraddice la
decisione, per esempio con un formato del diniego diverso o con `validate` modificata.
