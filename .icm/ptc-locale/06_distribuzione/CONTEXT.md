# Fase 06_distribuzione: runner e skill PTC nei progetti installati (TDD, ub-mode)

Comandi dalla root. Questa fase prende come input vincolanti:
- `tools/ptc-local/ptc-local.cjs` (fase 02);
- `.claude/skills/ptc-locale/SKILL.md` (fase 04);
- il matcher aggiornato in `.claude/settings.routing.example.json` (fase 05).

Oggi l'installer copia solo ciò che sta sotto `.claude/`: `kitAsset` in `install.cjs` richiede quel prefisso, `walk('.claude')` lo percorre, e `snapshotAt` in `auto-update.cjs` legge solo `.claude`, `CLAUDE.md` e `previous-files.json`. Di conseguenza un progetto installato riceverebbe la skill ma non il runner.

## Scelta di distribuzione (decisa nella catena)
Il runner resta in `tools/ptc-local/` e il kit distribuisce quella cartella. Motivi:
- il percorso coincide con il contratto validato (sezioni 11 e 15) e con gli input delle fasi 02-04, quindi non invalida ricevute;
- spostarlo sotto `.claude/` o copiarlo creerebbe due sedi per lo stesso file;
- `install.cjs` e `auto-update.cjs` non sono file di controllo, quindi il worker può modificarli.

Prefisso ammesso: solo `tools/ptc-local/`. Restano esclusi `tests/`, `tools/ub-quality/` e `tools/ptc-poc/`.

## Cosa fare
1. `install.cjs`:
   - `kitAsset(rel)` accetta anche `rel` che inizia con `tools/ptc-local/`, lasciando invariate tutte le esclusioni attuali;
   - l'installazione da checkout percorre anche `tools/ptc-local`, oltre a `.claude`;
   - i nuovi file non richiedono hash in `previous-files.json`: sono nuovi, quindi un file già presente e diverso nel progetto resta un conflitto ("Conflitto, file personalizzato"), come per gli altri asset.
2. `auto-update.cjs`: il pathspec di `snapshotAt` include `tools/ptc-local`, così gli aggiornamenti da revisione Git distribuiscono e aggiornano il runner. Il filtro resta `kitAsset`.
3. `GUIDA.md`: aggiungi una sezione breve "PTC locale" che indichi:
   - a cosa serve e chi lo usa nella v1 (solo il coordinatore, via Bash con RTK);
   - il comando `node tools/ptc-local/ptc-local.cjs <piano.json|->`, con `--validate` ed `--expect`;
   - la skill `ptc-locale`;
   - che le chiamate interne contano nel budget letture del coordinatore (fase 05).

   Non cambiare il numero di versione della guida.

## Divisione del lavoro
- CAPABILITY: write su `install.cjs`, `auto-update.cjs`, `GUIDA.md`, `tests/ptc-local-install.test.cjs` e l'handoff.
- Prima i test, che devono risultare rossi, poi l'implementazione (ub-mode).
- Non modificare `tests/routing.test.cjs` né `tests/auto-update.test.cjs`: sono input e regressioni del `verify`.
- Non modificare il runner, la skill, né i file di controllo (`.claude/routing/*`, `.claude/hooks/*`, `.claude/settings*.json`).

## Test minimi in `tests/ptc-local-install.test.cjs` (`node:test`)
Usa lo stile di `tests/routing.test.cjs` per l'installazione in una directory temporanea e quello di `tests/auto-update.test.cjs` per l'aggiornamento da revisione.
- `kitAsset`:
  - vero per `tools/ptc-local/ptc-local.cjs`;
  - falso per `tools/ub-quality/ub-quality.cjs`, `tools/ptc-poc/ptc-runner.cjs`, `tests/ptc-local.test.cjs` e `tools/ptc-localx/a.cjs`. Quest'ultimo verifica il confine del prefisso.
- Un'installazione in un progetto temporaneo crea `tools/ptc-local/ptc-local.cjs` e `.claude/skills/ptc-locale/SKILL.md`, entrambi identici alle sorgenti del kit.
- Dal progetto installato, `node tools/ptc-local/ptc-local.cjs --validate` su un piano d'esempio della skill termina con exit 0. Il piano va estratto dal blocco di codice di SKILL.md, e il comando si lancia con `process.execPath`.
- Un'installazione installa il matcher PreToolUse di `coordinator-budget`, che contiene `Bash`.
- Una seconda installazione identica non produce modifiche.
- Un runner personalizzato nel progetto di destinazione provoca il conflitto e nessuna modifica.
- Aggiornamento da revisione Git: un checkout temporaneo con commit che contiene `tools/ptc-local/ptc-local.cjs` porta il file nel progetto, mentre i file sotto `tests/` non vengono portati.
  - Usa l'API pubblica già usata dai test di auto-update. Se non basta, esporta `snapshotAt` da `auto-update.cjs`.

## Vincoli
- Nessuna dipendenza npm.
- Qualità (la esegue l'orchestratore dopo la revisione, `--changed`): CRAP < 10 per funzione su `install.cjs` e `auto-update.cjs`, mutator limitato ai file del piano. `GUIDA.md` è documentazione e non richiede tool di qualità.

## Handoff
Scrivi `.icm/ptc-locale/06_distribuzione/output/ptc-locale-001/handoff.md` con:
- log di azioni e motivi;
- esito rosso e poi verde dei test mirati;
- divergenze;
- limiti: `tools/` nella root del progetto utente può collidere con una cartella omonima; esiste il conflitto, non una migrazione.

## Criterio di arresto
Fermati quando `node --test tests/ptc-local-install.test.cjs tests/routing.test.cjs tests/auto-update.test.cjs tests/ptc-local.test.cjs tests/ptc-local-skill.test.cjs` è verde e l'handoff è scritto. Non modificare altri file.
