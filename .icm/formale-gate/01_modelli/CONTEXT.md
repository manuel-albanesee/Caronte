# 01_modelli - modelli TLA+ nel repository e tabella dei casi

Run: `.icm/formale-gate/run.json` (runId `formale-gate-001`), base Git `3ff33e0`.
Nessuna precondizione. Comandi sempre dalla root del repository. Resto: `input/decisione.md` (D2, tabella file, rischi).

## Obiettivo
Portare i modelli TLA+ già verificati in `formal/tla/` senza modificarli, ricavare `formal/tla/cases.json`
dalla tabella di `input/run.py` righe 11-36, fissare eol=lf e scrivere `formal/README.md` e un test di coerenza.

## Scelte confermate
- Copia con `cp` da `/tmp/lab/zip/tlc/` (Lifecycle.tla, ApplyBoundary.tla, 27 .cfg): byte identici,
  verificati con `input/modelli.sha256` (formato `sha256sum`). Se `/tmp/lab/zip/tlc` manca o uno sha
  non torna: BLOCCATO con l'elenco. Non copiare run.py, README.md, logs né results.json di tlc/.
- `cases.json` = `{"version":1,"tlc":"1.7.4","cases":[{"id","module","exit","marker","tipo"}]}`,
  27 casi; `module` `ApplyBoundary.tla` per `AB_*`, altrimenti `Lifecycle.tla`; `tipo` `regge` se exit 0,
  `raggiungibilita` per `PROBE_*`/`AB_PROBE_*`, `mutante` gli altri. Il contenuto atteso esatto è
  `input/casi-attesi.json`: si può copiarlo (l'ordine dei casi è libero).
- `formal/.gitattributes` contiene la riga `* text eol=lf`.
- `formal/README.md` (breve): cosa c'è in formal/, che i modelli descrivono il protocollo voluto e da soli
  non provano il codice (la parola `protocollo`), che rinominare un test citato lo rende `assente` con exit 1,
  i comandi `node tools/formal-tools/formal-tools.cjs install` e `node formal/gate.cjs`.
- Nessun codice: niente ricevuta di qualità (dati e documentazione, decisione.md tabella file).

## Chi scrive cosa
Worker implementazione-haiku (classe meccanica). Scrive solo i file sotto e l'handoff.

## File esatti
Leggere solo: `input/decisione.md` righe 7, 26, 62-63, 85, 103; `input/run.py` righe 11-36;
`input/casi-attesi.json`; `input/modelli.sha256`; un test esistente per lo stile (es. `tests/formal-lab.test.cjs` righe 1-20).
Scrivere:
- `formal/tla/` (29 file copiati) e `formal/tla/cases.json`;
- `formal/.gitattributes`, `formal/README.md`;
- `tests/formal-models.test.cjs` (node:test, CommonJS, percorsi da `__dirname`);
- handoff `.icm/formale-gate/01_modelli/output/formale-gate-001/handoff.md` (log azioni e motivi, comandi eseguiti).

## Test da scrivere (almeno 6, nessuno saltato)
27 id unici; ogni `.cfg` di un caso e ogni modulo esiste in formal/tla; ogni `.cfg` della cartella è citato
da un caso; exit in {0,12,13}; tipo coerente con id ed exit; `AB_*` con ApplyBoundary.tla; marcatore non vuoto.

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; formal/tla contiene esattamente i 29 .tla/.cfg con gli sha di `input/modelli.sha256`;
- cases.json uguale a `input/casi-attesi.json` a meno dell'ordine dei casi;
- `formal/.gitattributes` con `* text eol=lf` e `git check-attr eol` = lf su NONE.cfg e Lifecycle.tla;
- README con `protocollo`, `assente`, `formal-tools.cjs`, `gate.cjs`;
- `node --test --test-reporter=tap tests/formal-models.test.cjs` con env ripulito: exit 0, fail 0, skipped 0, pass >= 6.

## Casi limite
- Windows: niente conversione CRLF (gitattributes), percorsi con `path.join`.
- Non toccare file di altre fasi (formal/z3, formal/lib, tools/formal-tools).

## Criterio di arresto
Fermarsi quando il verify passa
(`node -e "const s=require('./.icm/formale-gate/run.json').stages[0];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`).
BLOCCATO se i sorgenti mancano o uno sha non torna.
