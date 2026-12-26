# Fase 04 - banco

Run: `.icm/percorso-leggero/run.json`. Base Git: `80d6f0e` più le fasi 01, 02 e 03 applicate. Disegno: `input/disegno-consolidato.md`, sezioni 0, 11 (criterio 21) e 13. Requisito W4 (CI Windows della PR 19) spostato qui da `.icm/qualita-veloce/03b_test-windows`: disegno della catena qualita-veloce, sezione «Test Windows (W1-W6)» in `.icm/qualita-veloce/input/disegno-consolidato.md`.

## Precondizione (dipendenza fra catene)
La fase parte solo dopo la chiusura di `.icm/qualita-veloce/run.json` 04_rivalidazione (check con ricevuta valida). All'avvio l'orchestratore registra BASE_04, un commit successivo a quella chiusura che contiene già le correzioni W1 e W2 di qualita-veloce 03b; la review usa questa base, così il diff della fase contiene solo il lavoro di 04_banco (P1 e W4). `icm.cjs` non esprime dipendenze fra run: se qualita-veloce 04_rivalidazione non è chiusa, la fase non parte (BLOCCATO).

## Obiettivo
Allineare il banco `tools/caronte-bench` al nuovo kit (P1 deciso):
- nessuna ancora letterale su `policy.cjs` o sull'hook resta nell'overlay del braccio B;
- braccio B = «kit con percorso leggero spento»: `CARONTE_LIGHT=off` esplicito;
- braccio C e default = kit con percorso leggero acceso, con `CARONTE_LIGHT=on` esplicito;
- ogni braccio con kit imposta `CARONTE_LIGHT` in modo esplicito e non lo eredita dall'ambiente;
- il braccio A resta vanilla e non riceve la variabile.
`tests/caronte-bench-runner.test.cjs`, rosso dopo la fase 03, torna verde.

Correggere anche W4, obbligatorio prima del merge su main (l'utente chiede tutti i 94 fallimenti della CI Windows corretti): la ricostruzione di `--remeasure` produce gli stessi byte del diff qualunque sia la configurazione Git dell'ambiente.

## Scelte confermate dall'utente
Le scelte della sezione 0 del disegno sono confermate dall'utente e l'implementazione ha il via libera:
1. ICM sempre nel repository Caronte (`.claude/settings.json` con `CARONTE_LIGHT=off`, file non distribuito);
2. soglie 4 file / 2 di codice in balanced, 2 / 1 in strict;
3. runner diversi da node: respinta. Crapper e mutator si eseguono sempre sul codice consegnato; un piano con codice che non può produrre la ricevuta di qualità è negato nel percorso leggero (criterio c2 della sezione 4 del disegno). Non esiste uno stato «non applicabile».

Valori diversi da questi riportano la fase ad architetto-icm prima di partire.

## Requisito W4 (spostato da qualita-veloce 03b)
- Motivo dello spostamento: al commit d848e7b `tests/caronte-bench-runner.test.cjs` ha 20 test rossi su 242 (metà con «patch non applicabile: 0 occorrenze»: le ancore di `arms/B/overlay.json` non esistono più dopo la fase 03). Il test torna verde solo con questa fase, quindi la ricevuta di W4 non poteva chiudersi in qualita-veloce 03b, da cui dipende la partenza di questa fase. W4 tocca solo `bench.cjs` e il test del runner, già output di questa fase.
- Scelta tecnica: in `rebuildProject` (`bench.cjs`, riga 466 circa al commit d848e7b) la chiamata `run('git', ['apply', '--whitespace=nowarn', patch], ...)` riceve `env: { ...process.env, GIT_CONFIG_COUNT: '1', GIT_CONFIG_KEY_0: 'core.autocrlf', GIT_CONFIG_VALUE_0: 'false' }` oltre a `cwd` ed `encoding`. Il primo argomento resta `'apply'`: il test «--remeasure: diff non applicabile, errore chiaro e stato invariato» riconosce il comando con `a[0] === 'apply'`. Non basta `git config core.autocrlf false` nel repository ricostruito né `-c` davanti al comando: le variabili `GIT_CONFIG_*` dell'ambiente hanno la precedenza e spostare `'apply'` romperebbe il test esistente. La scelta è già stata provata in una copia; una variante diversa va motivata nell'handoff con lo stesso esito della regressione.
- Regressione: in `tests/caronte-bench-runner.test.cjs` il test «--remeasure: la ricostruzione ignora core.autocrlf dell'ambiente Git» esegue la ricostruzione di `--remeasure` con `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=core.autocrlf`, `GIT_CONFIG_VALUE_0=true` nell'ambiente dei processi Git (impostate e ripristinate in `finally`, oppure iniettate tramite `deps.git`) e verifica che il file ricostruito non contenga `\r\n`. Senza la correzione il test fallisce su Linux; il worker registra l'esito rosso prima della correzione.
- W6: nessun `skip`, `todo`, `only`, test disattivato o condizione `process.platform` usata per evitare un'asserzione in `tests/caronte-bench-runner.test.cjs`.
- W5: la CI Windows si legge dopo la pubblicazione congiunta di questa fase e di qualita-veloce 03b. Un fallimento in `bench.cjs` o `tests/caronte-bench-runner.test.cjs` riapre questa fase con la stessa regola (difetto di prodotto: correzione più regressione eseguibile su Linux; portabilità del test: attesa corretta senza indebolirla) e si ripete la procedura di qualità. Un fallimento che richiede un file fuori dagli output di questa fase e di qualita-veloce 03b ferma con BLOCCATO.

## Chi scrive cosa
- Worker (implementazione-sonnet oppure ecc-tdd-guide, classe sviluppo, CAPABILITY: write) scrive nel clone candidato i soli file elencati sotto.
- Coordinatore: legge il diff, esegue la procedura di qualità, scrive `output/quality.json`, `output/review.json` e `output/percorso-leggero-001/handoff.md`, lancia `icm.cjs check`.

## File esatti
Modificabili:
- `tools/caronte-bench/bench.cjs`
- `tools/caronte-bench/arms/B/overlay.json`
- `tools/caronte-bench/arms/B/CLAUDE.append.md`
- `tests/caronte-bench-runner.test.cjs`

Ogni file elencato deve cambiare davvero: `quality-receipt.cjs check` richiede righe cambiate per ogni output. Se `overlay.json` diventa inutile si riduce al minimo coerente (per esempio `edits` vuoto con la nuova intestazione), non si elimina: l'eliminazione richiede di tornare ad architetto-icm.

Sola lettura:
- `input/disegno-consolidato.md`
- `tools/caronte-bench/review.cjs` (`KIT_TERMS` alla riga 35 resta; se servisse cambiarlo si torna ad architetto-icm)
- `.icm/bench-kit/01_protocollo/output/bench-kit-001/protocol.json` (cita l'overlay di `arms/B` e `bProcedure: leggera`; non si modifica)
- gli output delle fasi 01-03, coperti da `dependsOn`

## Fatti (base 80d6f0e)
- `bench.cjs` riga 32 `OVERLAY_PATH` (solo `.cjs` in hooks e routing); riga 33 `overlayHeadOk` con scope `icm-chain-light-work`; righe 121-126 `kitEnv(out, base, ctx)`; righe 127-134 `sessionEnvFor(arm, ctx)`, che chiama `kitEnv` se `arm !== 'A'` senza passargli il braccio; `sessionEnvFor` è chiamata anche alle righe 316, 351, 383, 678 e 830; righe 185-191 `applyArmB` agisce solo con `bProcedure === 'leggera'`; riga 103 `DROP_A` toglie già `CARONTE_*` al braccio A; riga 1426 esporta `applyOverlay`.
- `tests/caronte-bench-runner.test.cjs`: `copyKit` alle righe 31-40; pulizia dell'env alle righe 11-13; matrice degli agent alle righe 73-75; mutanti dell'overlay alle righe 1381-1397 e 1459-1472.

## Criteri di accettazione
1. `kitEnv` riceve il braccio; `out.CARONTE_LIGHT` vale `off` per B e `on` per C e per il default, anche se l'ambiente di partenza ha un valore diverso.
2. Per A, `sessionEnvFor('A', ...)` non contiene `CARONTE_LIGHT`, anche con `CARONTE_LIGHT=on` nell'ambiente di partenza.
3. `armAVanillaOk` resta vero solo se i settings di A hanno la sola chiave `permissions`. Nei bracci con kit i settings scritti dal banco hanno solo `permissions` ed eventualmente `env` con la sola chiave `CARONTE_LIGHT`; altre chiavi fanno fallire il controllo.
4. L'overlay di B non contiene più `find` letterali su `policy.cjs` o `validate-agent-brief.cjs`; `applyArmB`, `overlayHeadOk` e `OVERLAY_PATH` non dipendono da quei testi.
5. Test: `copyKit` esclude `.claude/settings.json`; accanto alle righe 11-13 si aggiunge `delete process.env.CARONTE_LIGHT`.
6. Accettazione funzionale:
   - copia del kit senza `settings.json` né env, brief con `LAVORO_LEGGERO` e piano leggero valido: esito ok;
   - stessa copia con `CARONTE_LIGHT=off`: throw con reason `icm_gate`;
   - con meta ICM valida, esito identico fra le due copie per tutta la matrice delle righe 73-75.
7. La misura vecchia resta ripetibile con il commit indicato in `doc/14-Benchmark.md`; il banco nuovo non pretende di riprodurla.
8. Le funzioni nuove o modificate in `bench.cjs` hanno CRAP < 10.
9. W4: in `rebuildProject` la chiamata `git apply` porta `GIT_CONFIG_COUNT=1`, `GIT_CONFIG_KEY_0=core.autocrlf`, `GIT_CONFIG_VALUE_0=false` nell'env e ha ancora `'apply'` come primo argomento. La regressione «--remeasure: la ricostruzione ignora core.autocrlf dell'ambiente Git» passa con la correzione e fallisce senza (esito rosso registrato nell'handoff). I test «--remeasure: normalizza i costi, ricostruisce dal diff, conserva gli oracoli, idempotente» (riga 1730 circa) e «--remeasure: diff non applicabile, errore chiaro e stato invariato» (riga 1757 circa) passano con asserzioni invariate.
10. W6: `git diff <BASE_04> -- tests/caronte-bench-runner.test.cjs` non contiene nuovi `skip`, `todo`, `only` né `process.platform`.
11. La ricevuta v2 della fase passa `quality-receipt.cjs check` con nessun mutante sopravvissuto non motivato su `bench.cjs`, coppie dryer toccate motivate e riga `Dryer:` nell'handoff.
12. L'handoff ha la voce aperta «CI Windows» con commit, run della CI ed esito, letta dopo la pubblicazione congiunta con qualita-veloce 03b; resta aperta finché la CI Windows non è verde.

## Casi negativi obbligatori
- ambiente di partenza con `CARONTE_LIGHT=on` e braccio B: risultato `off`;
- ambiente con `CARONTE_LIGHT=off` e braccio C: risultato `on`;
- braccio A con la variabile nell'ambiente: assente;
- settings di un braccio con chiave estranea (per esempio `hooks`): controllo fallito;
- overlay con un `find` che non trova il testo: errore come oggi;
- regressione W4 eseguita sul codice senza correzione: deve fallire per `\r\n` (se Git su Linux non converte, BLOCCATO con l'evidenza, non un test che passa a vuoto);
- ricostruzione con diff non applicabile: resta l'errore «diff non applicabile per <id>: stato invariato», anche con il `git` iniettato che fallisce su `apply`.

## Regole dei test
- Fixture con `mkdtempSync`; copie con `cpSync` e `dereference:true`; root con symlink supportata; env passato esplicitamente; i test passano con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.
- Variabili d'ambiente modificate (compresi `GIT_CONFIG_*` della regressione W4) si ripristinano in `finally`. Nessuna dipendenza nuova, nessuna lettura di file reali tramite il runner PTC.
- Il worker esegue solo `node --test tests/caronte-bench-runner.test.cjs`.

## Procedura di qualità (orchestratore)
1. `node tools/ub-quality/ub-quality.cjs --check`
2. `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/04_banco --base <BASE_04>`, dove BASE_04 è il commit registrato all'inizio della fase, successivo alla chiusura di qualita-veloce 04_rivalidazione (vedi «Precondizione»).
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/04_banco --test-command "node --test tests/caronte-bench-runner.test.cjs" tools/caronte-bench/bench.cjs tests/caronte-bench-runner.test.cjs
   ```
   La ricevuta è v2 con dryer. Il test del runner è un output di codice e deve stare nella ricevuta. `overlay.json` e `CLAUDE.append.md` sono dati senza logica e restano fuori dal mutator e dal dryer. Crapper e mutator sono obbligatori su `bench.cjs`.
4. Se un mutante sopravvive nel codice toccato o una funzione ha CRAP >= 10, il lavoro torna al worker; i mutanti equivalenti si motivano nell'handoff.
5. Per ogni coppia di `dry.pairs`: `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/04_banco --base <BASE_04> --equivalent <id>:<motivo>`. Una duplicazione non motivabile torna al worker.
6. Handoff con la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 di dry.edn.sha256>`, gli id citati e la voce aperta «CI Windows», poi `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 04_banco`.
7. Dopo la pubblicazione congiunta con qualita-veloce 03b: esito della CI Windows nell'handoff; un fallimento in `bench.cjs` o nel test del runner riapre questa fase secondo W5. La CI verde è condizione per il merge su main, non per il check.

## Esclusioni
- `.icm/bench-kit` e il suo protocollo;
- `tools/caronte-bench/review.cjs` e gli altri file del banco non elencati;
- routing, hook, `light-path.cjs`, `quality-receipt.cjs` (un difetto lì dà BLOCCATO);
- la documentazione, compreso `doc/14-Benchmark.md` (fase 05);
- gli altri run.

## Handoff (stile Keep a Log)
`output/percorso-leggero-001/handoff.md`: Aggiunto, Modificato, Corretto, Motivi; BASE_04; per ogni criterio il test che lo copre; i comandi con esito, compreso l'esito rosso della regressione W4 prima della correzione; i mutanti equivalenti; Dryer (riga e id motivati); Voci aperte (CI Windows); cosa cambia per chi ripete la misura vecchia; Limiti e voci da verificare (ricevute di altri run che dichiarano `bench.cjs` o il test del runner e non si rigenerano qui).

## Criterio di arresto
Fermati quando `tests/caronte-bench-runner.test.cjs` passa (compresa la regressione W4), i criteri 1-11 sono coperti, la ricevuta di qualità v2 è valida, l'handoff porta la riga `Dryer:` e la voce «CI Windows» e il verify passa. La voce resta aperta fino alla CI Windows verde dopo la pubblicazione congiunta con qualita-veloce 03b.
