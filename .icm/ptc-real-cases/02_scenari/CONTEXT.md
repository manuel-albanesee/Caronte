# Fase 02_scenari: suite di casi reali R1-R5 nel runner live

Run: `.icm/ptc-real-cases/run.json` (runId `ptc-real-cases-001`). Profilo ecc-tdd-guide, classe `sviluppo`, ub-mode. Il worker non ha shell: l'orchestratore esegue test e verify.

## Obiettivo

Aggiungere a `tools/ptc-bench/live-v3.cjs` una suite `reali` di 5 casi estratti dalle nostre sessioni, eseguiti su una copia fissa del repository Caronte. Si estende il runner, non lo si duplica: senza `--suite` (o con `--suite sintetici`) tutto resta com'è (B01-B04, 24 righe, `runId` `ptc-bench-v3-live-001`) e i `results.json` esistenti continuano a passare `check-results`.

## Nuovo modulo `tools/ptc-bench/real-cases.cjs`

Esporta almeno:

- `FIXED_COMMIT = '504c0903bf3d9e7f4f7f5589cd18719b8da05901'`, `CASE_IDS = ['R1','R2','R3','R4','R5']`;
- `writeCopy(root)`: estrae in `root` `git archive` di `FIXED_COMMIT` dal repository, escludendo `.icm/ptc-bench*`, `.icm/ptc-recipes-desc`, `.icm/ptc-real-cases` e `docs/*Benchmark*` (la copia non deve contenere risposte), più `tools/ptc-local` e `CLAUDE.md`, che l'installer ricrea e che nella versione di 504c0903 farebbero rifiutare l'installazione; il verify controlla che tutti questi percorsi manchino;
- `oracleFor(id, root)`: risposta attesa calcolata solo con `fs`, `git` e, per R1, `.claude/routing/icm.cjs` della copia. Vietato usare il runner PTC (il verify respinge il file se corrisponde a `/require\([^)]*ptc-local|ptc_run|runPlan/`, cioè un `require` del runner o le sue API; il percorso escluso `'tools/ptc-local'` e `.icm/ptc-locale-v2/run.json` di R1 non corrispondono).

Insieme dei file: `git ls-files` in `root`; ordinamento per percorso con `sort()` JS di default. Forme esatte, risposta solo JSON, confronto esatto:

- **R1** stato del run ICM `.icm/ptc-locale-v2/run.json`: `{"runId","next","stages":[{"id","ok"}]}`, con valori da `status(loadRun(root, rel))` di `icm.cjs` (`next` è un id o `null`).
- **R2** file `.cjs` con righe che soddisfano `/isolationStrict|CARONTE_ISOLATION/`: array di `{"path","righe"}` con `righe > 0`.
- **R3** `{"install.cjs":{"kitAsset":n,"snapshotAt":n,"previous-files":n},"auto-update.cjs":{...}}`, n = righe che contengono la sottostringa.
- **R4** per ogni `.claude/agents/*.md` (non ricorsivo): `{"file","name","model"}`. Frontmatter = blocco iniziale tra `---` e `---`; valore = testo dopo `chiave:` sulla riga, trim, senza virgolette esterne; `null` se assente o vuoto.
- **R5** caso di controllo (PTC non conveniente) per `tools/ptc-bench/*.cjs` (non ricorsivo): `{"path","bytes","righe"}`; `righe` = numero di `\n`, +1 se il file non è vuoto e non termina con `\n`.

## Runner

- `--suite sintetici|reali` (default `sintetici`); `planLive(seed, suite='sintetici')`: per `reali` 5 casi x A/C x 3 ripetizioni, stato freddo = 30 righe. `promptFor(id, variant)` gestisce anche R1-R5 (forma + ONLY_JSON + PTC_HINT per C), con testo che nomina file e forma ma non la risposta.
- In `setupProject` per `reali`: `writeCopy` al posto di `writeFiles`, poi `git init`, installazione del kit come oggi, commit di base; quindi `expected = oracleFor(id, root)` salvato nella riga.
- `meta.suite = 'reali'` e `runId = 'ptc-real-cases-001'`; `check-results` per `reali` confronta ogni risposta con `r.expected` e richiede lo stesso `expected` per tutte le righe di un caso; risultati senza `suite` = `sintetici`. `summaryLines` usa gli id della suite (`- R1: A x/3, C y/3, ...`).

## Uscite (solo queste)

`tools/ptc-bench/real-cases.cjs`, `tools/ptc-bench/live-v3.cjs`, nuovo `tests/ptc-bench-real-cases.test.cjs`, `tests/ptc-bench-v3-live.test.cjs` (solo se serve), `output/ptc-real-cases-001/handoff.md`.

## Regole

- Test con fixture in `mkdtemp` (`cpSync` con `dereference: true`); nessuna sessione `claude` e nessuna rete; `installFn` e `runSession` iniettati come negli altri test del runner.
- Comando mirato: `node --test tests/ptc-bench-real-cases.test.cjs tests/ptc-bench-v3-live.test.cjs tests/ptc-bench-v3.test.cjs`. Dopo la consegna l'orchestratore esegue crapper e mutator su `real-cases.cjs` e `live-v3.cjs`.

## Handoff

Log Keep a Log; dimensione della copia; per ogni caso la forma e un estratto dell'oracolo sulla copia; nota sulle esclusioni e su R2.

## Criterio di arresto

Verify con exit 0: il verify ricalcola tutti gli oracoli in modo indipendente su una copia reale e li confronta con `oracleFor`, controlla le esclusioni, i piani (30 reali, 24 default), la compatibilità di `check-results` sui due `results.json` esistenti e i test mirati. Poi ricevuta check valida.
