# 02_documenti - CHANGELOG di caronte start con --no-rtk

Run: `.icm/avvio-headroom/run.json`, base Git `21f7641`. Precondizione: check di `01_codice` con
ricevuta valida. I comandi si eseguono dalla root del progetto.

## Obiettivo
Documentare in `CHANGELOG.md` quanto consegnato nella fase 01. Fonti: [decisione.md](../input/decisione.md),
[fatti.md](../input/fatti.md) e l'[handoff di 01](../01_codice/output/avvio-headroom-001/handoff.md).

## Input
- Di lavoro: l'[handoff di 01](../01_codice/output/avvio-headroom-001/handoff.md).
- Di riferimento: [decisione.md](../input/decisione.md), [fatti.md](../input/fatti.md) e
  `tests/regole-sviluppo.test.cjs` (deve restare verde).

## Scelte confermate
- Una nuova prima sezione `## <titolo>`, in italiano, subito dopo `# Changelog`. Tutto il resto del
  file resta identico a `21f7641`, sezioni esistenti comprese e nell'ordine attuale.
- Contenuto della sezione:
  - `caronte start` aggiunge `--no-rtk` a `headroom wrap claude` quando l'aiuto di Headroom lo
    offre (versioni fino alla `0.33.0`), così Headroom non esegue `rtk init --global` e non rimette
    l'hook autonomo `rtk hook claude` nei settings utente che blocca `caronte install-project`.
  - Una scelta esplicita (`--no-context-tool`, `--no-rtk`, `--context-tool`,
    `HEADROOM_CONTEXT_TOOL` diverso da `rtk`) viene rispettata; dalla 0.34.0 non si passa nulla.
  - Una prova dell'aiuto fallita non blocca l'avvio e scrive una sola riga.
- Riga `Limite:` con i tre limiti di decisione.md: un hook già scritto non viene tolto; chi lancia
  `headroom wrap claude` senza Caronte non è protetto; un avvio di Headroom in più, circa 0,3 s.
- README: nessun cambio.

## Chi scrive cosa
Worker implementazione-haiku: scrive solo i file elencati sotto. È documentazione senza logica,
quindi crapper e mutator non si applicano: tra gli output non c'è nessun file di codice.

## File esatti
- `CHANGELOG.md`: la nuova prima sezione deve contenere `caronte start`, `--no-rtk`, `0.33.0` e la
  parola `Limite`.
- `output/avvio-headroom-001/handoff.md`: file toccati e motivi.

## Criteri di accettazione
Il verify (in `run.json`, robusto a CRLF) fallisce se:
- `CHANGELOG.md` non inizia con il titolo di `21f7641` o non termina con tutto il resto del file
  di `21f7641` a partire dalla vecchia prima sezione;
- tra i due non c'è esattamente una nuova sezione `## `;
- la nuova sezione non contiene `caronte start`, `--no-rtk`, `0.33.0` e `Limite`;
- l'handoff manca o è vuoto;
- `node --test tests/regole-sviluppo.test.cjs` fallisce.

## Casi limite
- Non dichiarare rimosso un hook RTK già presente nei settings utente.
- Non citare numeri di riga del codice.

## Criterio di arresto
Fermati quando il verify della fase passa. Restituisci BLOCCATO se l'handoff di 01 contraddice la
decisione, per esempio con `--no-rtk` passato senza prova dell'aiuto o con un avvio bloccato dalla
prova fallita.
