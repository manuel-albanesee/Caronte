# Handoff fase 05 - docs-rules

## Aggiunto
- `CLAUDE.md`: percorso leggero, frase del limite, interruttore `CARONTE_LIGHT`, debito di qualità con `RIMEDIO`, ricevuta di qualità per piano, regola sull'esito del dryer.
- `.claude/routing/CONSEGNA.md`: sezione «Percorso leggero e debito di qualità» con `close`, `settle`, `check --plan` e le due forme `light:`.
- `.claude/skills/implementa/SKILL.md`: paragrafo su `LAVORO_LEGGERO` e `RIMEDIO`.
- `doc/14-Benchmark.md`: sezione sui bracci nuovi e commit per ripetere la misura vecchia.
- `previous-files.json`: 8 hash a `80d6f0e` in `sidebarHashes`; quelli già presenti restano.

## Modificato
- `CLAUDE.md`: le regole sulla scrittura delegata, su ICM obbligatorio e sui worker ammettono il lavoro leggero entro le soglie. `ICM_SKIP` resta vietato.
- `.claude/skills/sviluppo-icm/SKILL.md`: punto 5, stesse regole.

## Motivi
- I testi seguono il comportamento di `light-path.cjs`, confrontato nella revisione del diff. Tre frasi corrette dopo la revisione: i file di test contano nel totale dei file; la catena ICM serve oltre le soglie o per scelta; con un debito aperto si negano le deleghe di scrittura.
- La regola sul dryer risponde a una richiesta dell'utente.
- Il contratto dava per già indicato in `doc/14` il commit di `bench-kit-001`, ma non c'era: è stato usato `38772e6` (kit e banco identici a `ed6e7ab`).

## Tool di qualità
crapper, dryer e mutator non eseguiti: la fase contiene solo documentazione e configurazione senza logica (esenzione di `CLAUDE.md`).

## Verifica
- Test mirati rilanciati dall'orchestratore nel repository: 22 test, 19 passati, 0 falliti, 3 saltati (`auto-update`: la revisione storica non è disponibile in questo checkout).
- Verify della fase: `docs-rules ok`, exit 0 nel clone del worker; ripetuto da `icm.cjs check`.
- Primo giro del worker: un test di `regole-sviluppo` fallito perché mancava la frase «sempre dentro una fase»; testo corretto.
- `delivery.cjs check` non è eseguibile con le copie di lavoro: i test sono stati lanciati direttamente.
