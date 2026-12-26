# Fase 02 - light-path-core

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più la fase 01 applicata, compresa la sua riapertura (criteri 11-20 del contratto 01). Disegno: `input/disegno-consolidato.md`, sezioni 0 e 2-11, con le due decisioni sul debito di qualità (criteri 28-44; la seconda prevale) e le due precisazioni successive: `void.json` solo a grant chiuso, rimedio non revisionato non debito finché il debito che rimedia è aperto (criteri 9, 10, 12, 33, 36, 41, 44).

Stato: fase in corso con una bozza del modulo; il piano di consegna già registrato non vale più e va rifatto (decisione-opus) dopo la chiusura della 01 riaperta, sui criteri di questo contratto.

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
- l'output della fase 01 (`quality-receipt.cjs`), coperto da `dependsOn`: `changedRanges` e l'helper `differs(root, base, rel, spawn)` (criterio 3 della 01) sono l'unico criterio di «file diverso» per debito e void;
- `delivery.cjs`: `tree(root, files)` (righe 54-65) considera solo i file esistenti; `authorize` (righe 278-282) nega una nuova delega con grant attivo di un altro id.

## Criteri di accettazione
I numeri sono quelli della sezione 11 del disegno, verificati a livello di modulo. Le soglie arrivano da un oggetto `lightPath` passato come argomento; i test usano i valori confermati della sezione 2, comprese `qualityExt` e `docExt`. `qualityReady(plan, lightPath, toolsDir)` restituisce `{ ok, motivi }` (criterio c2 della sezione 4); non esiste un esito «non applicabile».
1. `gate` ammette `LAVORO_LEGGERO` (motivo >= 20 caratteri) con piano di 1 sorgente e 1 test fuori dai percorsi sensibili.
2. Motivo di 19 caratteri: negato con il messaggio sul motivo.
3. Marcatore più `ICM_RUN`: negato.
4. Soglie: balanced nega 5 file o 3 di codice; strict nega 3 file o 2 di codice; il messaggio riporta i numeri.
5. Piano con `.claude/skills/x/SKILL.md`: negato come percorso sensibile.
6. Piano senza test o con `noTestsReason`: negato.
7. `CARONTE_LIGHT=off` o `enabled=false`: negato con il messaggio dedicato della sezione 5 (P7 deciso); `CARONTE_LIGHT=on` non riabilita contro `enabled=false`.
8. (riscritto) Debito su un piano con `light.json` e senza `quality-ok.json`, `void.json`, `superseded.json`, `settled.json`: nasce se almeno un file di codice del piano differisce dalla baseline della radice (criterio di «diverso», sezione 7) oppure se `review.json` ha `diff: present` con almeno un file di codice in `changed`, qualunque sia l'esito di `checks` e `acceptance`; nega la delega successiva senza RIMEDIO. Con `diff: empty` o `rejected` non nasce. `codeFiles` = file di codice esistenti che differiscono (per un rimedio l'unione della catena); i file eliminati sono esclusi da `codeFiles` e da `filesDigest`. Per un rimedio vale il criterio 10.
9. Rimedio leggero con X di 4 file: 2 test nuovi più i soli file di codice di X (e i test node di X) ammesso; 1 sorgente nuovo in balanced ammesso; 3 sorgenti nuovi negato con l'indicazione della via ICM; secondo rimedio aperto (`light.json` con `remediates` e senza review di delivery) negato. `maxFiles` non si applica al rimedio leggero (P10 deciso).
9b. Rimedio via ICM: ammesso anche oltre le soglie e con interruttore spento; deleghe dello stesso run ammesse, di un altro run negate; fase che non dichiara `X.codeFiles` negata.
10. Trasferimento a Y con l'unione dei file alla prima review di Y con `diff: present` (qualunque file, test compresi); con `diff: empty` di Y resta su X. Un rimedio Y senza review non è un debito finché X è il debito aperto; se X viene chiuso o decade prima della review di Y, Y segue la regola di nascita del criterio 8 con l'unione della catena, compresi i file nuovi di Y.
11. Dopo un `close` riuscito, una modifica dei file non riapre il debito.
12. (riscritto) `codeFiles` riportati alla baseline della radice (nessun file differisce secondo `changedRanges`): se esiste la review di delivery del titolare il debito decade con `void.json { reason: 'baseline' }`; senza review non si scrive nulla e il debito non risulta finché nessun file differisce.
13. `close <id>` senza `--tests` (P11): usa sempre tutti i test del piano con `quality-receipt.cjs check --plan <id>` (fase 01); fallisce con test `fail`, `stale` o `not-run`; con delivery check `pass` ma senza ricevuta di qualità valida (`check --plan`) fallisce con il secondo testo di rifiuto della sezione 5. Dopo ogni rifiuto `quality-ok.json` non esiste; dopo un successo vale `{ esito: 'ok', sha }`. Un `--tests` passato a `close` è un errore d'uso (exit 2).
15. OBIETTIVO con «migrazione» o di almeno 1200 caratteri, piano di 1 sorgente: negato (criterio h).
16. Interruttore spento con debito preesistente: `close` funziona, rimedio leggero negato.
17. Piano mancante (P-piano): `LAVORO_LEGGERO` con `plan` null è negato con reason `icm_gate`; il messaggio contiene «piano di consegna» e indica `REVIEW_ID` / `delivery.cjs plan` oppure `ICM_RUN`/`ICM_STAGE`.
18. (riscritto) Ref della radice e base dei rimedi (P3). La funzione `lightRef(root, radice)`, estratta da `transfer`:
    - valida la radice con il pattern UUID di delivery prima di costruire percorsi o ref (con `../x` nessun file né ref creato);
    - crea un commit senza genitore dal tree `baseline` della radice con `git commit-tree`, identità e data fisse passate per env (`GIT_AUTHOR_NAME`, `GIT_AUTHOR_EMAIL`, `GIT_AUTHOR_DATE` e i corrispondenti `GIT_COMMITTER_*`), così il commit è riproducibile e una seconda chiamata lo riusa;
    - lo protegge con `git update-ref refs/caronte/light/<radice> <commit>`;
    - non scrive `transferred.json`.
    Il gate chiama `lightRef` quando concede un rimedio leggero. `transfer` (rimedio via ICM) chiama `lightRef` e in più scrive `transferred.json` = `{ manifest, stage, baseCommit, ref }`.
    Test: X modifica un file, lo si committa; dopo un rimedio leggero concesso `quality-receipt.cjs review --plan <Y> --base light:<X>` dà `ranges` non vuoti; dopo `transfer` `quality-receipt.cjs review <dir> --base light:<X>` dà `ranges` non vuoti; senza `transferred.json` la forma di fase fallisce.
19. Estinzione del debito trasferito (P8): alla delega successiva il gate, oppure `light-path.cjs settle <X>`, legge la ricevuta check della fase destinataria; se `valid(loadRun(root, manifest), stage).ok` è vero e il `verify` di quella fase nel manifest contiene `quality-receipt.cjs check`, scrive `X/settled.json` = `{ esito: 'icm', manifest, stage, receiptSha256, at }`. Da quel momento il debito è estinto in via definitiva e non si riapre se la ricevuta decade. Se il verify della fase non contiene `quality-receipt.cjs check`, `settle` rifiuta (exit 1) con messaggio. `debt()` considera chiuso un piano con `settled.json`.
22. Un sorgente `.js` con test vitest, e un piano misto con un test node e uno vitest: negati con il messaggio c2 («test <file> con runner vitest»).
23. Un piano con un sorgente `.cs`, `.ts` o `.rb`: negato con il messaggio c2 («estensione <ext> senza ricevuta di qualità»).
24. Un piano di soli file `.md` con un test vitest: ammesso; la sua review non crea debito.
25. `UB_TOOLS_DIR` vuoto e piano con codice: negato con il messaggio c2 («tool mancanti in <dir>»).
26. Un rimedio leggero con un test vitest: negato con il messaggio c2.
27. Il modulo non ha alcun esito `non-applicabile`: né `qualityReady`, né `close`, né `quality-ok.json` lo producono.
28. Rimedio leggero Y su X: `review --plan <Y> --base light:<X>` più `check --plan <Y>` danno intervalli non vuoti su un file cambiato solo da X; il file è misurato con CRAP e mutanti sopravvissuti (test di integrazione con il ref creato dal gate e tool finti di `UB_TOOLS_DIR` per `quality.json`).
30. Gate di un rimedio leggero il cui piano non include un file di codice esistente del debito o un test node del membro aperto: negato con «RIMEDIO: <Y> deve includere tra i file <…> e tra i test <…>.».
31. Rimedio Y di soli test con review `diff: present`: X diventa superseded; `close Y` riesce con `test.json` pass fresco e ricevuta di qualità su `light:<X>`.
32. `close Y` (rimedio) con ricevuta di qualità generata sulla baseline di Y (`baseRef` diverso da `light:<radice>`): rifiutato con «QUALITÀ: rigenera con review --plan <Y> --base light:<radice> e poi check --plan <Y>.».
33. Consegna autorizzata che modifica codice senza review: il gate rileva il debito e nega la delega successiva. Dopo il ripristino dei file, finché manca la review di delivery, il debito non risulta e `void.json` non esiste; se il file viene rimodificato il debito riappare. Con la review presente il ripristino scrive `void.json { reason: 'baseline' }`.
34. Piano isolato non applicato (worktree che non differisce): nessun debito.
35. Un file del piano eliminato e uno modificato: `review --plan` e `check --plan` non lanciano errori e misurano il file rimasto; `filesDigest` non fallisce; il file eliminato non è in `codeFiles`.
36. Tutti i file di codice del debito eliminati: con la review di delivery presente `void.json { reason: 'deleted' }`; senza review nessun debito e nessun file scritto. Se resta almeno un file di codice che differisce, niente void: il debito si chiude con `close` e ricevuta, e tutti i test del piano devono passare.
37. Il rimedio via ICM non crea `light.json` per il piano della fase; il gate non vede una seconda catena aperta.
38. Catena X, Y, Z: il ref è `refs/caronte/light/<X>`; Z deve includere X∪Y; `close Z` misura le righe cambiate da X e da Y.
39. X dichiara `a.js` e `b.js` e modifica solo `a.js`: `codeFiles` = [`a.js`], `check --plan` riesce, `close X` riesce senza rimedio.
40. `b.js` modificato dopo la review di X: `close X` fallisce perché `check --plan` rifiuta con «b.js assente da review.json»; il debito resta aperto.
41. Nessun file del piano differisce: il debito non nasce e non si scrive nulla; se era nato e la review di delivery esiste, decade con `void.json { reason: 'baseline' }` (nessuna chiamata a `review --plan`, che uscirebbe con «niente da misurare»).
42. Un file revisionato e poi riportato alla base, in un piano con almeno un altro file che differisce: `close` fallisce perché `check --plan` rifiuta con «non differisce più dalla base: rigenera review»; il file riportato esce da `codeFiles`.
43. `baseCommit` di `review.json` alterato: `close` fallisce perché `check --plan` rifiuta con «non corrisponde alla base ammessa».
44. Un file con soli cambi di fine riga è escluso da `debt.codeFiles`; se è l'unico cambiamento il debito non risulta, e con la review di delivery presente decade con `void.json { reason: 'baseline' }`.

Corrispondenze con la sezione 11 del disegno: il criterio 13 qui sopra copre anche il 19 del disegno (`close` senza `--tests`, «tests fuori piano»); il 19 qui sopra è il 20 del disegno (`settle`). Il 14 e il 21 del disegno spettano alle fasi 03 e 04; il 29 è coperto dalla fase 01 (criterio 12 del contratto 01) e qui non si ritesta.

Precisazioni operative:
- Grant attivo: una delega chiesta mentre il grant di una consegna precedente è ancora attivo (worker al lavoro, nessuna review) la nega già `delivery.cjs authorize` con «Chiudi la delega scrivibile precedente con review <id>.»; il gate di questa fase non la duplica e valuta il debito dopo la review di quella consegna.
- `debt` e il gate possono scrivere `superseded.json` e `void.json` durante una lettura dello stato: effetto collaterale dichiarato, idempotente (una seconda lettura non cambia nulla). `void.json` si scrive solo con la review di delivery del titolare presente.
- «Review di delivery» è `<git-dir>/claude-routing-work/<id>/review.json`, non `quality/output/review.json`, che può esistere a grant aperto. `void.json` ha sempre `reason`, con i soli valori `'baseline'` e `'deleted'`.
- I `codeFiles` di un titolare risalgono la catena fino alla radice e non includono mai i file dei rimedi a valle.
- Il gate non scrive `light.json` per il piano di una fase ICM di rimedio.

Il gate non esegue test né tool di qualità. Gli unici processi ammessi sono comandi git (lettura dello stato, `show` tramite `changedRanges`/`differs` della fase 01 per il criterio di «diverso», `commit-tree`, `update-ref`); `git diff --quiet` non si usa. Per il criterio c2 il gate legge solo l'esistenza dei tool in `UB_TOOLS_DIR` (come `checkTools` in `tools/ub-quality/ub-quality.cjs:22-24`), senza eseguirli. Ogni funzione esportata ha CRAP < 10.

## Casi negativi obbligatori
Ogni criterio ha almeno un test di rifiuto con il testo della sezione 5. In più: X non UUID (`../x`) per `settle`, per `lightRef` e per il trasferimento, senza alcun file o ref creato; rimedio leggero privo di un file o di un test della catena (criterio 30); `close` di un rimedio con ricevuta sulla baseline di Y (criterio 32); `settle` con ricevuta assente o non valida (debito resta aperto); `status` con stato corrotto (exit 1); argomenti errati, compreso `close <id> --tests` (exit 2).

## Regole dei test
- Fixture con `mkdtempSync` e repository Git temporaneo; copie con `cpSync` e `dereference:true`; root con symlink supportata; nessuna lettura di file reali via PTC.
- L'identità git dei test si passa per env, senza toccare la configurazione globale.
- Ogni test prepara un proprio `UB_TOOLS_DIR` temporaneo (tool finti per i casi ammessi, vuoto per il criterio 25) e non dipende dai tool installati sulla macchina; con `UB_TOOLS_DIR` popolato i criteri 1, 9 e 9b restano soddisfacibili con test node e sorgenti `.js`/`.cjs`.
- Il ref `refs/caronte/light/<X>` nei test lo crea il modulo (`lightRef`) nel repository temporaneo; i test non lo scrivono a mano, salvo i casi di ref assente.
- I test che richiedono `quality.json` (criteri 13, 28, 31, 38-43) usano tool finti in `UB_TOOLS_DIR` oppure scrivono la ricevuta come fixture nella cartella del piano; la logica di `check --plan` resta quella della fase 01, non reimplementata.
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
- `delivery.cjs` e `quality-receipt.cjs` (nessuna modifica: le modifiche alla ricevuta richieste dalle decisioni stanno nella riapertura della fase 01; un difetto residuo della fase 01 dà BLOCCATO);
- gli altri run.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md`: Aggiunto, Modificato, Motivi; per ogni criterio il test che lo copre; comandi con esito; mutanti equivalenti; voci da verificare.

## Da verificare (segnalare, non decidere)
- P2 ricevute dei run chiusi; P4 reset di `claude-routing-work` (limite dichiarato); P6 altri runner e linguaggi: negati dal criterio c2, il supporto è lavoro futuro da autorizzare; P9 CRAP misurato.
- Rimedio che riporta un file della radice alla baseline: quel file esce da `codeFiles`; se non resta nulla il debito non risulta e, con la review di delivery del titolare presente, decade con `void.json { reason: 'baseline' }`; altrimenti serve un nuovo rimedio o `close`.
- Rischio P8: se la ricevuta decade prima di essere osservata, il debito resta aperto. Per questo chi esegue il check della fase di rimedio lancia `settle` subito dopo.

## Criterio di arresto
Fermati quando `tests/light-path.test.cjs` passa con tutti i criteri coperti, la ricevuta di qualità è valida e il verify passa.
