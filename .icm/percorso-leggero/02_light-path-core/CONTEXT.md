# Fase 02 - light-path-core

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più la fase 01 applicata. Disegno: `input/disegno-consolidato.md`, sezioni 0 e 2-11.

## Obiettivo
Il nuovo modulo `.claude/routing/light-path.cjs` espone `classify`, `gate`, `debt`, `qualityReady`, `close`, `void` e `settle`, più la riga di comando:
- `node .claude/routing/light-path.cjs close <id>` (senza `--tests`)
- `node .claude/routing/light-path.cjs settle <id>`
- `node .claude/routing/light-path.cjs status`

Exit: 0 ok, 1 negato o fallito, 2 errore d'uso. Lo stato del debito sta sotto `<git-dir>/claude-routing-work/<id>/`. In questa fase nessun hook usa ancora il modulo.

## Scelte confermate dall'utente
Le scelte della sezione 0 del disegno sono confermate dall'utente e l'implementazione ha il via libera:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node: respinta. Crapper e mutator si eseguono sempre sul codice consegnato; un piano con codice che non può produrre la ricevuta di qualità è negato nel percorso leggero (criterio c2 della sezione 4 del disegno). Non esiste uno stato «non applicabile».

Valori diversi da questi riportano la fase ad architetto-icm prima di partire.

## Chi scrive cosa
- Worker (implementazione-sonnet oppure ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive nel clone candidato `.claude/routing/light-path.cjs` (file di controllo) e `tests/light-path.test.cjs`.
- Coordinatore: applica `light-path.cjs` (secondo nell'ordine), esegue la procedura di qualità, scrive `output/quality.json`, `output/review.json` e `output/percorso-leggero-001/handoff.md`, lancia `icm.cjs check`.

## File esatti
Modificabili: `.claude/routing/light-path.cjs` (nuovo), `tests/light-path.test.cjs` (nuovo).

Sola lettura:
- `input/disegno-consolidato.md`;
- `.claude/routing/delivery.cjs` (`loadPlan`, struttura del piano, `baseline` = tree dei file del piano, `idPattern` UUID alla riga 10);
- `.claude/routing/icm.cjs` (`loadRun`, `valid`);
- `tests/isolated-delivery.test.cjs`, modello delle fixture;
- l'output della fase 01 (`quality-receipt.cjs`), coperto da `dependsOn`.

## Criteri di accettazione
I numeri sono quelli della sezione 11 del disegno, verificati a livello di modulo. Le soglie arrivano da un oggetto `lightPath` passato come argomento; i test usano i valori confermati della sezione 2, comprese `qualityExt` e `docExt`. `qualityReady(plan, lightPath, toolsDir)` restituisce `{ ok, motivi }` (criterio c2 della sezione 4); non esiste un esito «non applicabile».
1. `gate` ammette `LAVORO_LEGGERO` (motivo >= 20 caratteri) con piano di 1 sorgente e 1 test fuori dai percorsi sensibili.
2. Motivo di 19 caratteri: negato con il messaggio sul motivo.
3. Marcatore più `ICM_RUN`: negato.
4. Soglie: balanced nega 5 file o 3 di codice; strict nega 3 file o 2 di codice; il messaggio riporta i numeri.
5. Piano con `.claude/skills/x/SKILL.md`: negato come percorso sensibile.
6. Piano senza test o con `noTestsReason`: negato.
7. `CARONTE_LIGHT=off` o `enabled=false`: negato con il messaggio dedicato della sezione 5 (P7 deciso); `CARONTE_LIGHT=on` non riabilita contro `enabled=false`.
8. Debito: review con codice e `checks: fail` o `acceptance: blocked` fa nascere il debito e nega la delega successiva senza RIMEDIO; con `diff: empty` o `rejected` non nasce.
9. Rimedio leggero con X di 4 file: 2 test nuovi più i soli file di codice di X ammesso; 1 sorgente nuovo in balanced ammesso; 3 sorgenti nuovi negato con l'indicazione della via ICM; secondo rimedio aperto negato. `maxFiles` non si applica al rimedio leggero (P10 deciso).
9b. Rimedio via ICM: ammesso anche oltre le soglie e con interruttore spento; deleghe dello stesso run ammesse, di un altro run negate; fase che non dichiara `X.codeFiles` negata.
10. Trasferimento a Y con l'unione dei file; con `diff: empty` di Y resta su X.
11. Dopo un `close` riuscito, una modifica dei file non riapre il debito.
12. `codeFiles` tornati alla baseline: il debito decade (`void.json`).
13. `close <id>` senza `--tests` (P11): usa sempre tutti i test del piano con `quality-receipt.cjs check --plan <id>` (fase 01); fallisce con test `fail`, `stale` o `not-run`; con delivery check `pass` ma senza ricevuta di qualità valida (`check --plan`) fallisce con il secondo testo di rifiuto della sezione 5. Dopo ogni rifiuto `quality-ok.json` non esiste; dopo un successo vale `{ esito: 'ok', sha }`. Un `--tests` passato a `close` è un errore d'uso (exit 2).
15. OBIETTIVO con «migrazione» o di almeno 1200 caratteri, piano di 1 sorgente: negato (criterio h).
16. Interruttore spento con debito preesistente: `close` funziona, rimedio leggero negato.
17. Piano mancante (P-piano): `LAVORO_LEGGERO` con `plan` null è negato con reason `icm_gate`; il messaggio contiene «piano di consegna» e indica `REVIEW_ID` / `delivery.cjs plan` oppure `ICM_RUN`/`ICM_STAGE`.
18. Base del rimedio via ICM (P3): quando il gate scrive `X/transferred.json`:
    - valida X con il pattern UUID di delivery prima di costruire percorsi o ref;
    - crea un commit senza genitore dal tree `baseline` di X con `git commit-tree`, identità e data fisse passate per env (`GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_AUTHOR_DATE` e i corrispondenti `GIT_COMMITTER_*`), così il commit è riproducibile;
    - lo protegge con `git update-ref refs/caronte/light/<X> <commit>`;
    - scrive `transferred.json` = `{ manifest, stage, baseCommit, ref }`.
    Test: X modifica un file, lo si committa, `quality-receipt.cjs review <dir> --base light:<X>` dà `ranges` non vuoti; senza `transferred.json` fallisce.
19. Estinzione del debito trasferito (P8): alla delega successiva il gate, oppure `light-path.cjs settle <X>`, legge la ricevuta check della fase destinataria; se `valid(loadRun(root, manifest), stage).ok` è vero e il `verify` di quella fase nel manifest contiene `quality-receipt.cjs check`, scrive `X/settled.json` = `{ esito: 'icm', manifest, stage, receiptSha256, at }`. Da quel momento il debito è estinto in via definitiva e non si riapre se la ricevuta decade. Se il verify della fase non contiene `quality-receipt.cjs check`, `settle` rifiuta (exit 1) con messaggio. `debt()` considera chiuso un piano con `settled.json`.
22. Un sorgente `.js` con test vitest, e un piano misto con un test node e uno vitest: negati con il messaggio c2 («test <file> con runner vitest»).
23. Un piano con un sorgente `.cs`, `.ts` o `.rb`: negato con il messaggio c2 («estensione <ext> senza ricevuta di qualità»).
24. Un piano di soli file `.md` con un test vitest: ammesso; la sua review non crea debito.
25. `UB_TOOLS_DIR` vuoto e piano con codice: negato con il messaggio c2 («tool mancanti in <dir>»).
26. Un rimedio leggero con un test vitest: negato con il messaggio c2.
27. Il modulo non ha alcun esito `non-applicabile`: né `qualityReady`, né `close`, né `quality-ok.json` lo producono.

Il gate non esegue test né tool di qualità. Gli unici processi ammessi sono comandi git (lettura dello stato, `commit-tree`, `update-ref`, `diff --quiet` per il ritorno alla baseline). Per il criterio c2 il gate legge solo l'esistenza dei tool in `UB_TOOLS_DIR` (come `checkTools` in `tools/ub-quality/ub-quality.cjs:22-24`), senza eseguirli. Ogni funzione esportata ha CRAP < 10.

## Casi negativi obbligatori
Ogni criterio ha almeno un test di rifiuto con il testo della sezione 5. In più: X non UUID (`../x`) per `settle` e per il trasferimento, senza alcun file o ref creato; `settle` con ricevuta assente o non valida (debito resta aperto); `status` con stato corrotto (exit 1); argomenti errati, compreso `close <id> --tests` (exit 2).

## Regole dei test
- Fixture con `mkdtempSync` e repository Git temporaneo; copie con `cpSync` e `dereference:true`; root con symlink supportata; nessuna lettura di file reali via PTC.
- L'identità git dei test si passa per env, senza toccare la configurazione globale.
- Ogni test prepara un proprio `UB_TOOLS_DIR` temporaneo (tool finti per i casi ammessi, vuoto per il criterio 25) e non dipende dai tool installati sulla macchina; con `UB_TOOLS_DIR` popolato i criteri 1, 9 e 9b restano soddisfacibili con test node e sorgenti `.js`/`.cjs`.
- Il worker esegue solo `node --test tests/light-path.test.cjs`.

## Procedura di qualità (orchestratore)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/02_light-path-core`
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/02_light-path-core --test-command "node --test tests/light-path.test.cjs" .claude/routing/light-path.cjs
   ```
4. Mutante sopravvissuto o CRAP >= 10: il lavoro torna al worker.
5. Handoff, poi `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 02_light-path-core`.

## Esclusioni
- `policy.cjs`, hook, `policy.json`, `settings.json` (fase 03); banco (fase 04); documentazione (fase 05);
- `delivery.cjs` e `quality-receipt.cjs` (nessuna modifica: un difetto della fase 01 dà BLOCCATO);
- gli altri run.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md`: Aggiunto, Modificato, Motivi; per ogni criterio il test che lo copre; comandi con esito; mutanti equivalenti; voci da verificare.

## Da verificare (segnalare, non decidere)
- P2 ricevute dei run chiusi; P4 reset di `claude-routing-work` (limite dichiarato); P6 altri runner e linguaggi: negati dal criterio c2, il supporto è lavoro futuro da autorizzare; P9 CRAP misurato.
- Rischio P8: se la ricevuta decade prima di essere osservata, il debito resta aperto. Per questo chi esegue il check della fase di rimedio lancia `settle` subito dopo.

## Criterio di arresto
Fermati quando `tests/light-path.test.cjs` passa con tutti i criteri coperti, la ricevuta di qualità è valida e il verify passa.
