# 02_prova - settle con vera prova di qualità (R3a, T23, T24, T26)

Run: `.icm/formale-settle/run.json` (runId `formale-settle-001`), base Git della revisione `4929374`.
Dipende da 01_marker (check valido). Comandi dalla root. Fonte unica: `input/decisione.md` (PR 4),
sezione «Fase 02_prova» e «Criteri».

## Chi scrive cosa
Worker implementazione-sonnet (classe sviluppo), TDD con ub-mode. L'orchestratore, dopo la revisione del diff,
produce `output/review.json` (`node .claude/routing/quality-receipt.cjs review .icm/formale-settle/02_prova --base 4929374`)
e `output/quality.json`:
`NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "node --test tests/light-path.test.cjs tests/formal-baseline-routing.test.cjs" --receipt .icm/formale-settle/02_prova .claude/routing/light-path.cjs`.
Poi rigenera review/quality di 01_marker e ricontrolla 01 prima del check di 02 (01 decade quando 02 scrive).

## File esatti
Leggere: `input/decisione.md`; handoff di 01_marker; in `.claude/routing/light-path.cjs` settle, status,
CHECK_MARK, receiptOf e i simboli di 01; in `.claude/routing/quality-receipt.cjs` solo l'export `check` e i
motivi di rifiuto; in `.claude/routing/icm.cjs` la validazione della ricevuta; `tests/light-path.test.cjs`
(test «19 settle», «verify senza», «ricevuta assente»). Sola lettura: quality-receipt.cjs, icm.cjs, policy.json.
Scrivere solo: gli stessi file di 01_marker (light-path.cjs, i due test, findings.json, properties.json,
previous-files.json) più `.claude/routing/CONSEGNA.md` (punto sul debito, testo esatto di decisione.md; in
sidebarHashes l'hash di `4929374`, `c7d4896a...316f3fe`) e l'handoff
`.icm/formale-settle/02_prova/output/formale-settle-001/handoff.md` (log azioni e motivi, riga `Dryer: ...`).

## Processo
1. Rimuovere la via CHECK_MARK/receiptOf; `_deps = {check: qr.check}` esportato, sostituibile solo dai test.
2. settle nell'ordine di decisione.md, controlli economici prima e `_deps.check` per ultimo; salvare settled v2
   con buildProof; proofCurrent solo diagnostico in status.
3. Messaggi esatti di decisione.md, tutti terminati da `; il debito resta aperto.`.
4. Test: T23/R3a, T24c, T24d, T24e, file fuori dagli output, test assenti, T26 (close e settle). I test
   «19 settle» creano quality.json e review.json nella fixture e iniettano `_deps.check`; asserzioni invariate.
5. findings R3a e R3b `corretto`; F11.casi T23, T24, T26 con i test nuovi; T22, T25, T32 vuoti.
6. Test mirati: `node --test tests/light-path.test.cjs tests/formal-baseline-routing.test.cjs`.

## Criteri di accettazione (il verify li controlla)
- handoff non vuoto; `validateProperties` reale `[]`; titoli di F11 presenti nei file citati;
- R3a e R3b `corretto`; F11 T23/T24/T26 non vuoti, T22/T25/T32 vuoti; sidebarHashes con gli hash precedenti
  di light-path.cjs e CONSEGNA.md; light-path.cjs contiene `marker malformato (`, `; il debito resta aperto.`,
  `_deps`; CONSEGNA.md contiene «settle riesegue il controllo di qualità sulla directory di fase», «Il testo del
  comando non vale come prova.», «Un marker malformato non chiude il debito.»;
- tap sui due test: exit 0, fail/cancelled/skipped/todo 0, pass >= 94;
- `node .claude/routing/quality-receipt.cjs check .icm/formale-settle/02_prova --tests tests/light-path.test.cjs tests/formal-baseline-routing.test.cjs` exit 0.

## Casi limite
Un verify che stampa «quality-receipt.cjs check» ed esce 0 non chiude (T23). Fixture temporanee con
`cpSync` `dereference: true`; ambiente dei figli senza `NODE_TEST_CONTEXT` e `CARONTE_*`.

## Criterio di arresto
Fermarsi quando i test mirati passano. Verify completo (dopo quality/review, circa 5 min):
`node -e "const s=require('./.icm/formale-settle/run.json').stages[1];process.exit(require('child_process').spawnSync(s.verify.command,s.verify.args,{stdio:'inherit'}).status)"`.
Non eseguire `icm.cjs check` né la suite completa.
