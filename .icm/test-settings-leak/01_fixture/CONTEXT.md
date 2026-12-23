# Fase 01_fixture: fixture di tests/routing.test.cjs isolate dai symlink

Comandi dalla root. Percorsi in backtick relativi alla root. Regola di riferimento: [../../../CLAUDE.md](../../../CLAUDE.md), sezione «Metodo di sviluppo: ub-mode», punto sulle fixture (`cpSync` con `dereference: true`).

## Obiettivo
Il test «l’aggiornamento ignora i settings locali del clone di Caronte» (circa riga 371 di `tests/routing.test.cjs`) copia `.claude` e altri file del kit con `fs.cpSync(..., { recursive: true })` (circa riga 380) senza `dereference: true`, poi scrive `.claude/settings.local.json` nella copia. Quando il kit è una copia di lavoro fatta di symlink (mutator), la copia conserva i symlink e la scrittura arriva al vero `.claude/settings.local.json`. È già successo due volte. La fase rende le fixture indipendenti dai symlink.

## Input
- `CLAUDE.md`, in sola lettura: regola sulle fixture.
- `tests/routing.test.cjs` è solo output (modificato dalla fase); leggerlo è ovviamente ammesso.

## Output (uniche scritture ammesse)
Worker `ecc-tdd-guide` (classe `regressione`), test-first:
- `tests/routing.test.cjs`.

Orchestratore o worker, a fine fase:
- `.icm/test-settings-leak/01_fixture/output/test-settings-leak-001/handoff.md`.

Nessun altro file. Nessuna modifica a codice di produzione (`install.cjs`, `.claude/routing/*`, `.claude/hooks/*`, setup), a `CLAUDE.md` o ad altri test.

## Requisiti
1. Regressione dimostrata, prima della correzione. Aggiungi in `tests/routing.test.cjs` un test che costruisca, in `fs.mkdtempSync(os.tmpdir())` (o con l'helper `temporary(t)` già presente), un sorgente del kit in cui `.claude/settings.local.json` (o l'intera `.claude`) è un symlink verso un file «reale» anch'esso temporaneo, esegua la stessa copia del test dei settings e la scrittura del file nella copia, e verifichi che il file reale non cambi (contenuto o sha256 identici). Usa `fs.symlinkSync`; su Windows senza privilegi il test può fare `t.skip` motivato. Con la copia attuale (senza `dereference`) il nuovo test deve fallire: riporta nell'handoff l'esito osservato prima della correzione.
   - Preferibile: estrarre la copia dei file del kit in un helper locale al file di test, usato sia dal test dei settings sia dalla regressione, così che la regressione eserciti davvero la copia corretta.
   - Il test non deve mai toccare i file reali del repository: il «file reale» del caso è un file temporaneo.
2. Correzione: aggiungi `dereference: true` al `cpSync` del test dei settings (circa riga 380).
3. Valuta il `cpSync` di `.claude/agents` in `kitFiles` (circa riga 80). Se un test scrive nella copia di `.claude/agents` o se la copia può alterare il sorgente, aggiungi `dereference: true`; altrimenti aggiungilo comunque se non rompe i test, per uniformità con la regola di `CLAUDE.md`. Motiva la scelta nell'handoff citando `kitFiles`.
4. I test esistenti restano e passano. Nessun test nuovo legge o scrive file reali del repository fuori dalla lettura dei sorgenti del kit.

## Test mirati
`node --test tests/routing.test.cjs`. Il worker esegue solo questo comando, non la suite completa.

## Qualità ub-mode
Esenzione da crapper e mutator: la fase cambia solo un file di test e nessun codice di produzione, quindi non ci sono funzioni di produzione su cui misurare CRAP né mutanti significativi. Se la fase finisse per toccare codice di produzione, l'esenzione decade e la fase va ripianificata.

## Handoff
`.icm/test-settings-leak/01_fixture/output/test-settings-leak-001/handoff.md`, almeno 300 caratteri, con: azioni e motivi (Keep a Log), esito del nuovo test prima della correzione (frase «prima della correzione» seguita dall'esito osservato) e dopo, decisione su `kitFiles` motivata, comando di test eseguito ed esito.

## Verifica (manifest)
`node -e <script>` dichiarato in `.icm/test-settings-leak/run.json`, timeout 600000 ms. Fallisce se:
- nel blocco del test dei settings locali nessun `cpSync` ha `dereference: true`;
- `tests/routing.test.cjs` non contiene `symlinkSync(` (regressione assente);
- l'handoff manca, è più corto di 300 caratteri, non cita `kitFiles` o non contiene «prima della correzione»;
- `node --test tests/routing.test.cjs` fallisce;
- lo sha256 del vero `.claude/settings.local.json` (o la sua assenza) cambia durante l'esecuzione dei test.
