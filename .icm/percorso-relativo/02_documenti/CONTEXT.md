# 02_documenti - CHANGELOG della nota con percorso relativo

Run: `.icm/percorso-relativo/run.json`, base Git `96ae9bf`. Precondizione: check di `01_codice`
con ricevuta valida. I comandi si eseguono dalla root del progetto.

## Obiettivo
Documentare in `CHANGELOG.md` quanto consegnato in 01, secondo [decisione.md](../input/decisione.md),
sui fatti di [fatti.md](../input/fatti.md) e sull'[handoff di 01](../01_codice/output/percorso-relativo-001/handoff.md).

## Input
- Di lavoro: l'[handoff di 01](../01_codice/output/percorso-relativo-001/handoff.md).
- Di riferimento: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md) e
  `tests/regole-sviluppo.test.cjs` (deve restare verde).

## Scelte confermate
- Nuova prima sezione `## <titolo>`, in italiano, subito dopo `# Changelog`; le sezioni esistenti
  restano intatte e nell'ordine attuale.
- Contenuto (D1-D4): la nota su INPUT_FILES propone il primo file citato come percorso relativo
  alla radice, con barre `/`, solo se il controllo lo accetta; altrimenti nessuna nota. La nota sulle
  classi comincia con l'azione, è legata a ROUTING e raggruppa per modello ed effort.
  INPUT_FILES resta facoltativo, nessun controllo cambia e la telemetria è la stessa.
- README: nessun cambio.

## Chi scrive cosa
Worker implementazione-haiku: scrive solo i file sotto. È documentazione senza logica: crapper e
mutator non si applicano perché tra gli output non c'è codice.

## File esatti
- `CHANGELOG.md`: la nuova prima sezione contiene `INPUT_FILES` e la parola «relativo».
- `output/percorso-relativo-001/handoff.md`: file toccati e motivi.

## Criteri di accettazione
Il verify (in `run.json`) fallisce se:
- la prima sezione di `CHANGELOG.md` è uguale a quella di `96ae9bf`;
- la vecchia prima sezione non è più intatta;
- la nuova sezione non contiene `INPUT_FILES` e `relativo`;
- l'handoff manca o è vuoto;
- `node --test tests/regole-sviluppo.test.cjs` fallisce.

## Casi limite
- Non presentare INPUT_FILES come obbligatorio. Non citare numeri di riga del codice.

## Criterio di arresto
Fermati quando il verify passa. BLOCCATO se l'handoff di 01 contraddice la decisione (per
esempio `validate` modificata o note con un testo diverso).
