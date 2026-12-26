# Fase 06 - verifica-finale

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più le fasi 01-05. Disegno: `input/disegno-consolidato.md`, sezioni 11, 14 e 15.

## Obiettivo
Provare che l'insieme regge:
- suite completa verde;
- crapper e mutator `--changed` sui file di codice delle fasi 01-04;
- ricevute di qualità presenti per le fasi 01-04;
- `policy.cjs` collegato a `light-path.cjs`.

## Scelte dell'utente
Questa fase verifica ciò che le fasi 01-05 hanno applicato con i valori confermati della sezione 0 del disegno. Le scelte sono confermate dall'utente; crapper e mutator sono sempre obbligatori sul codice consegnato.

## Chi scrive cosa
- Questa fase la esegue l'orchestratore, perché solo l'orchestratore lancia la suite completa e i tool di qualità.
- Il profilo dichiarato (implementazione-sonnet) serve solo se il coordinatore delega la stesura dell'handoff. Non modifica file del repository.
- Il coordinatore scrive soltanto `output/percorso-leggero-001/handoff.md`.

## File esatti
- Output: `.icm/percorso-leggero/06_verifica-finale/output/percorso-leggero-001/handoff.md`.
- Sola lettura: `input/disegno-consolidato.md`, `.github/workflows/tests.yml` (per allineare la suite a quella della CI) e gli output delle fasi 01-05.

## Passi
1. Esegui `node --test` su tutti i `tests/*.test.cjs`, senza `NODE_TEST_CONTEXT`. Baseline a `80d6f0e`: 1744 pass, 0 fail, 11 skip. Il nuovo conteggio deve avere 0 fail e pass non inferiori alla baseline più i test aggiunti.
2. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --changed
   ```
   limitato ai file di codice delle fasi 01-04, con i test mirati delle fasi come test command.
3. Scrivi l'handoff, poi esegui `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 06_verifica-finale`.

## Criteri di accettazione
1. Il verify riesegue la suite completa e fallisce se l'exit è diverso da 0.
2. `quality.json` e `review.json` esistono per le fasi 01, 02, 03 e 04.
3. `.claude/routing/policy.cjs` contiene `light-path.cjs`.
4. L'handoff contiene le parole `suite completa`, `crapper`, `mutator` e `--changed`, con i numeri di pass, fail e skip e l'esito di crapper e mutator.

## Durata della suite (non verificata)
Il verify ha `timeoutMs` 600000, il massimo ammesso. Che la suite completa resti entro 600 s non è stato misurato. Se la supera, la fase si ferma con BLOCCATO e si torna ad architetto-icm: non si tolgono test dal verify.

## Casi negativi
Il verify fallisce se:
- la suite fallisce o supera il tempo;
- manca una ricevuta di 01-04;
- `policy.cjs` non usa il modulo;
- l'handoff omette una delle parole richieste.

## Esclusioni
Nessuna modifica a codice, documenti o altri run. Un difetto trovato riapre la fase che possiede il file: BLOCCATO, con la fase indicata.

## Handoff (stile Keep a Log)
- sezione Verificato: comandi, conteggi, durata della suite ed esiti;
- sezione Aperto: punti della sezione 15 del disegno ancora non risolti, con lo stato dichiarato dalle fasi.

## Criterio di arresto
Fermati quando il verify passa.
