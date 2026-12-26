# Decisione: baseline permanente dei difetti noti (P00, PR 1)

Fonte: decisione-opus, con integrazioni del coordinatore marcate [C]. Base Git `6ed33f2`. Fatti, fixture e script: [fatti.md](fatti.md).

## Scelte
- D1. Registro unico `tests/fixtures/formal/findings.json`: lo leggerà il gate formale (PR 2); chi corregge un difetto cambia solo `stato`.
- D2. Xfail stretto: una proprietà dichiara la violazione solo lanciando `FormalViolation` con il proprio id. Stato `aperto`: il test passa solo con quella violazione; se la proprietà vale fallisce con «risulta corretto: aggiorna stato in findings.json». Stato `corretto`: la proprietà deve valere. Ogni altro errore resta un errore.
- D3. L'interleaving conta gli agganci: se il punto di lettura non viene raggiunto lancia un errore d'impianto (non FormalViolation), così il test fallisce in entrambi gli stati.
- D4. Nessuna prova a due processi qui: senza barriera è probabilistica (66/150), con barriera serve attesa. Lo schedule peggiore di T03 (due letture prima di ogni salvataggio) è riprodotto esattamente in un processo. Lo stress a due processi va nella PR che corregge R1.
- D5. Chiamate dirette ai moduli, senza avviare hook.
- D6. Al caricamento l'helper toglie da process.env CARONTE_*, CLAUDE_* e NODE_OPTIONS. Le chiamate che richiedono un ambiente ricevono un env esplicito.
- D7. [C] Il registro porta `fase` (dal piano): R1,R2a,R2b = P03; R3a,R3b = P06b; R4 = P05; R5 = P06; R6a,R6b = P07; R7a,R7b,R7c = P06b. Niente campo `pr`.
- D8. Coerenza statica: gli id nel registro sono uguali agli id estratti con `/knownDefect\('([^']+)'/g` dai file `tests/formal-baseline-*.test.cjs`, ognuno una volta sola.
- D9. Tre fasi, cinque file nuovi, nessun file esistente modificato.
- D10. [C] crapper, dryer e mutator non si applicano: tutti gli output sono sotto `tests/`, esclusi da TEST_PATTERN (`.claude/routing/quality-receipt.cjs:12`, verificato, vale anche per `tests/helpers/`). Il verify delle fasi non usa quality-receipt.
- D11. [C] Lo stress del doppio permesso e la seconda delega con lo stesso REVIEW_ID restano annotati per la PR di P03.

## File (tutti nuovi)
- `tests/fixtures/formal/findings.json`
- `tests/helpers/formal-lab.cjs`
- `tests/formal-lab.test.cjs` (autotest dell'helper)
- `tests/formal-baseline-routing.test.cjs`: R1, R2a, R2b, R3a, R3b
- `tests/formal-baseline-tools.test.cjs`: R4, R5, R6a, R6b, R7a, R7b, R7c e test di coerenza D8

## Fasi (profilo implementazione-sonnet, classe sviluppo)
- `01_lab`: findings.json, formal-lab.cjs, formal-lab.test.cjs. Verify: `node --test tests/formal-lab.test.cjs`, più c4.
- `02_routing`: input gli output di 01, delivery.cjs, light-path.cjs, tests/light-path.test.cjs (righe 40-121 e 493-498 per le fixture da adattare). Output formal-baseline-routing.test.cjs.
- `03_tools`: input gli output di 01, tests/formal-baseline-routing.test.cjs, ptc-mcp-server.cjs, icm.cjs, coordinator-budget.cjs, policy.cjs, autopilot.cjs. Output formal-baseline-tools.test.cjs. Verify: i tre file di test insieme, più c6, c7, c8.
- Ogni fase ha un handoff. Vietati sleep e setTimeout.

## API dell'helper `tests/helpers/formal-lab.cjs`
```js
class FormalViolation extends Error { constructor(finding, message) } // .finding, .name = 'FormalViolation'
check(finding, cond, message)      // se !cond lancia FormalViolation
findings(file)                     // legge e valida il registro -> array; id unici, stato in {aperto, corretto}; file predefinito findings.json
knownDefect(id, property, { registry } = {}) // async; property async
SRC                                // root dei sorgenti
tempDir(t)                         // mkdtemp + realpath, cleanup in t.after
gitRepo(t, files = {'a.txt':'a.txt\n','b.txt':'b.txt\n'}) // init, identità locale, commit; ritorna la root
put(root, rel, value)              // mkdir ricorsivo, stringa oppure JSON
interleaveRead(match, action, body) // alla PRIMA fs.readFileSync il cui path soddisfa match esegue action() DOPO la lettura reale; ripristina in finally; ritorna {result, hits}; hits 0 -> Error('interleaving non raggiunto')
trySymlink(t, target, link)        // false e t.skip(motivo) su EPERM/EACCES
cleanEnv(extra = {})               // copia di process.env senza le tre famiglie di chiavi, più extra
```
[C] `t.skip` dentro knownDefect: per R4 il link va provato prima di chiamare la proprietà, così un salto non viene scambiato per «risulta corretto».

## Registro
`{ "version": 1, "base": "6ed33f2", "findings": [ {"id","proprieta","casi","stato","file","fase","titolo"} ] }`, 12 voci con stato `aperto`; proprietà, casi, file e titolo dalla tabella di fatti.md (file con percorso completo dalla root, senza numeri di riga; R6a `.claude/hooks/coordinator-budget.cjs`; R6b anche `.claude/routing/policy.cjs`).

## Test per difetto (proprietà CORRETTA; oggi è violata)
Fixture plan/auth/ev come in lib.cjs, dentro il file di test.
- R1: plan(['a.txt']), auth; interleaveRead su active.json con azione = enforceWorker di B e corpo = enforceWorker di A. Al massimo un permesso, e l'agente registrato è chi l'ha ricevuto.
- R2a: plan p, auth, enforceWorker(OLD), review(p); plan q stesso file, auth; OLD negato e NEW ammesso.
- R2b: nella finestra di lettura di enforceWorker(OLD) eseguire review(p), plan q, auth(q). Alla fine active().id === q.id.
- R3a: debito trasferito; verify `{command: process.execPath, args: ['-e', '// quality-receipt.cjs check']}`; icm.check; settle deve lanciare e settled.json non esistere.
- R3b: debito aperto (precondizione: debt non null); scrivere settled.json = `non json`; debt resta non null oppure lancia un errore esplicito.
- R4: come r4.cjs/rest.cjs con file_stats: store su p.txt, sostituzione con link assoluto a file esterno di byte identici; precondizione: la lettura nuova restituisce un errore; `{handle, op:'get'}` deve restituire un errore. Pulire store e cache in finally.
- R5: run ICM con una fase, check riuscito, cambiare .claude/routing/policy.json: valid(...).ok === false.
- R6a: due righe di calls.jsonl con lo stesso `at`, maxReads 100: reads aumenta di 1 anche con la seconda.
- R6b: policy.json = `x`: Read del coordinatore con env strict è `deny`.
- R7a: dopo activate cambiare policy.json: impronta diversa e stop successivo con decision diversa da `block`.
- R7b: `ap.main(['stop', session])` nella finestra di lettura del transcript durante onStop: stato finale diverso da `on`.
- R7c: file non tracciato: fingerprint(...).clean === false.
- Autotest: aperto+violazione stesso id passa; aperto+return normale fallisce con «risulta corretto»; aperto+TypeError rilanciato; aperto+violazione di altro id fallisce; corretto+return passa; corretto+violazione fallisce; id ignoto fallisce; interleaveRead senza agganci dà errore d'impianto; ripristino di fs.readFileSync se il corpo lancia; cleanEnv; registro non valido rifiutato (id doppio, stato ignoto).

## Criteri
- c1: `node --test tests/formal-lab.test.cjs` esce con 0.
- c2: `node --test tests/formal-baseline-routing.test.cjs` esce con 0.
- c3: i tre file insieme escono con 0, compresa la coerenza; anche con `CARONTE_DELEGATION=strict CLAUDE_PROJECT_DIR=/x NODE_OPTIONS=--no-warnings`.
- c4: il registro ha esattamente i 12 id, tutti `aperto`.
- c5: xfail stretto dimostrato negli autotest.
- c6: nessun file fuori da `tests/` e `.icm/` cambia rispetto a `6ed33f2`.
- c7: nessun setTimeout, Atomics.wait o sleep nei file nuovi.
- c8: package.json invariato.

## Casi limite
- Windows: EPERM sui link salta R4 con motivo; confronti di percorso con path.basename o path.resolve; root temporanee da realpath; identità Git locale.
- Orari fissi per l'autopilota.
- Rischio: se una correzione cambia modo di leggere, l'aggancio non scatta e il test fallisce in modo visibile (D3): chi corregge aggiorna lo scenario. Un lock introdotto per R1/R2 deve essere non bloccante o con attesa limitata, altrimenti la chiamata annidata resta ferma.
