# Fase 04 - rivalidazione

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: I8, DR11, DR12 e W1 in `.icm/qualita-veloce/input/disegno-consolidato.md`. Dipende da 03_confronto e da 03b_test-windows.
Precondizione (A7): non si parte senza un confronto superato e senza 03b chiusa. Servono `node .claude/routing/icm.cjs gate .icm/qualita-veloce/run.json 04_rivalidazione` con exit 0 (03_confronto e 03b_test-windows valide) e l'ultimo `--compare` della fase 03 con exit 0 dopo l'ultima ripresa della fase 02. Se manca, BLOCCATO.

## Obiettivo
Riportare percorso-leggero 01, 02 e 03 a uno stato di ricevuta valida e attuale dopo le modifiche di questa catena. Il gate di percorso-leggero 04_banco deve tornare aperto.

## Perché serve
- percorso-leggero 01 ha tra gli output `quality-receipt.cjs`, `ub-quality.cjs`, `tests/quality-receipt.test.cjs` e `tests/ub-quality.test.cjs`. Le fasi 01 e 02 di questa catena li cambiano, quindi i digest degli output non corrispondono più e la ricevuta ICM di 01 è invalida. Diventano errati anche gli sha256 nel suo `quality.json` e nel suo `review.json`.
- percorso-leggero 02 ha tra gli output `tests/light-path.test.cjs`, che la fase 03b cambia (W1): i suoi `quality.json` e `review.json` vanno rigenerati, non basta il check.
- percorso-leggero 03 ha `tests/light-path.test.cjs` tra gli input e nel verify, e il suo `quality.json` (v1) ne registra lo sha256 tra i file: dopo W1 il suo check fallisce per «sha256 di tests/light-path.test.cjs diverso». Si invalida anche per transitività da 02. Il wrapper nuovo produce soltanto v2, quindi 03 si rigenera in v2 (DR12: la v1 vale solo per la prima chiusura di 03, avvenuta prima di questa catena).

## Procedura (orchestratore)
1. Controllo iniziale: `node .claude/routing/icm.cjs status .icm/percorso-leggero/run.json`, da annotare nell'handoff. Prima di ogni nuova review, l'orchestratore annota l'array `equivalent` dell'attuale `review.json` di 01, 02 e 03 (oggi vuoto in tutti e tre). `review` riscrive l'array, quindi ogni motivo già presente va ripassato con `--equivalent <id>:<motivo>` se lo stesso id ricompare in `dry.pairs`. Un id che non ricompare non si ripassa.
2. percorso-leggero 01, rigenerazione v2:
   - `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/01_quality-plan-mode --base 7620f49`, con la stessa base di ricevuta dichiarata in percorso-leggero 01;
   - esegui:
     ```
     NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/01_quality-plan-mode --test-command "node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs" .claude/routing/quality-receipt.cjs tools/ub-quality/ub-quality.cjs tests/quality-receipt.test.cjs tests/ub-quality.test.cjs
     ```
   - per ogni coppia di `dry.pairs`: di nuovo `review ... --base 7620f49 --equivalent <id>:<motivo>`, con un `--equivalent` per id e i motivi già presenti conservati come al passo 1.
3. percorso-leggero 02, rigenerazione v2:
   - l'orchestratore registra nell'handoff la base della review di 02 (`baseCommit` dell'attuale `review.json`: f6b9129c52f8d3a0d140ec021b1b76f69ec05226) e la usa: `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/02_light-path-core --base <BASE_PL02>`;
   - esegui:
     ```
     NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/02_light-path-core --test-command "node --test tests/light-path.test.cjs" .claude/routing/light-path.cjs tests/light-path.test.cjs
     ```
   - per ogni coppia di `dry.pairs`: `review ... --base <BASE_PL02> --equivalent <id>:<motivo>`, con i motivi già presenti conservati.
4. Con un mutante sopravvissuto nel codice toccato, un CRAP >= 10 o una duplicazione non motivabile la fase si ferma con BLOCCATO: la correzione torna alla fase di qualita-veloce che ha toccato quel file (01, 02 o 03b). Per `policy.cjs` e `validate-agent-brief.cjs`, che questa catena non tocca, la fase riporta il problema al coordinatore senza correggerlo qui.
5. In coda agli handoff di percorso-leggero 01 e 02 (`.../output/percorso-leggero-001/handoff.md`) si aggiunge una voce datata «Rivalidazione qualita-veloce-001» con comandi, esiti, mutanti e la riga `Dryer: <T> coppie toccate, <M> motivate, <U> non toccate, log <primi 12 di dry.edn.sha256>` con gli id citati (DR9). La riga Dryer precedente, se presente, resta come cronologia ma il check legge la voce nuova.
6. percorso-leggero 03, rigenerazione v2 (stessa sequenza di 01 e 02):
   - l'orchestratore registra nell'handoff la base della review di 03 (`baseCommit` dell'attuale `review.json`: f23a33a50e64419b6349bbb295421c3aba1886c2) e la usa: `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/03_policy-integration --base <BASE_PL03>`;
   - esegui:
     ```
     NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/03_policy-integration --test-command "node --test tests/policy.test.cjs tests/light-path.test.cjs" .claude/routing/policy.cjs .claude/hooks/validate-agent-brief.cjs tests/policy.test.cjs
     ```
     `tests/light-path.test.cjs` resta nel `--test-command` e nel verify di 03 ma non tra i file misurati, perché è input e non output di 03: misurato, il wrapper ne conterebbe le coppie dryer come toccate mentre il check considera solo gli output, e rifiuterebbe la ricevuta (coppia 219b8637513a); quella coppia resta controllata e motivata in percorso-leggero 02, di cui il test è output.
   - per ogni coppia di `dry.pairs`: `review ... --base <BASE_PL03> --equivalent <id>:<motivo>`, con i motivi già presenti conservati;
   - in coda all'handoff di percorso-leggero 03 si aggiunge la voce «Rivalidazione qualita-veloce-001», come al passo 5, con la riga `Dryer:` verificata. La vecchia riga `Dryer: non controllato (ricevuta v1); misura manuale ...` resta come cronologia della prima chiusura, ma non vale più: il check legge la voce nuova. Il passo 4 vale anche per 03.
7. In ordine:
   - `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 01_quality-plan-mode`
   - `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 02_light-path-core`
   - `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 03_policy-integration`
8. Si scrive l'handoff di questa fase, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 04_rivalidazione`.

## Chi scrive cosa
- Il coordinatore esegue le operazioni di stato e ricevute: review, quality, check e handoff.
- Il profilo catena-icm (classe catena) può eseguire i check in ordine.
- Non si modificano manifest, contratti, codice né test di percorso-leggero.

## File esatti
- Output di questa fase: `.icm/qualita-veloce/04_rivalidazione/output/qualita-veloce-001/handoff.md`
- Riscritti come stato e ricevute di percorso-leggero, non come output dichiarati qui:
  - `.icm/percorso-leggero/01_quality-plan-mode/output/review.json`, `quality.json`, `logs/`
  - `.icm/percorso-leggero/02_light-path-core/output/review.json`, `quality.json`, `logs/`
  - `.icm/percorso-leggero/03_policy-integration/output/review.json`, `quality.json`, `logs/`
  - gli handoff di percorso-leggero 01, 02 e 03, solo con un'aggiunta in coda

## Criteri di accettazione
1. `node .claude/routing/icm.cjs gate .icm/percorso-leggero/run.json 04_banco` esce con codice 0, cioè 01, 02 e 03 sono valide e attuali.
2. Le ricevute di percorso-leggero 01, 02 e 03 sono v2 con `dry` completo, coppie toccate motivate (i motivi già presenti sono conservati a id invariato) e riga `Dryer:` coerente nei loro handoff; il loro check passa.
3. L'handoff riporta lo stato prima e dopo, le basi usate (7620f49 per 01, BASE_PL02 per 02, la base di 03), i tre esiti di check, l'esito dei tool di qualità su percorso-leggero 01, 02 e 03.

## Casi negativi obbligatori
- Se il check di percorso-leggero 03 fallisce dopo la rigenerazione v2, la fase si ferma con BLOCCATO e riporta il motivo. Non si modificano a mano le ricevute di 01, 02 o 03 per farle passare.
- Una coppia toccata senza `--equivalent` o una riga `Dryer:` assente o con T, M, U diversi dalla ricevuta fa fallire il check di 01, 02 o 03: si corregge la review o l'handoff, non la ricevuta.
- Se 03b non ha una ricevuta valida, il gate di questa fase fallisce: BLOCCATO.

## Regole dei test
Nessun test nuovo. Si eseguono solo i test dei verify di percorso-leggero 01, 02 e 03.

## Procedura di qualità (orchestratore)
È quella dei passi 2, 3 e 6. Non c'è una ricevuta di qualità propria, perché la fase non consegna codice.

## Esclusioni
Restano fuori percorso-leggero 04, 05 e 06, che proseguono nella loro catena, e ogni modifica al codice.

## Handoff (stile Keep a Log)
Sezioni:
- Aggiunto
- Modificato
- Corretto
- Motivi
- Comandi ed esiti
- Mutanti
- Dryer (righe di percorso-leggero 01, 02 e 03)
- Limiti e voci da verificare

## Da verificare (segnalare, non decidere)
- La durata del mutator su `quality-receipt.cjs`, `ub-quality.cjs`, `policy.cjs` e `validate-agent-brief.cjs` in modalità `lines`, da annotare.
- percorso-leggero 04_banco possiede `tools/caronte-bench/bench.cjs` e `tests/caronte-bench-runner.test.cjs` e porta il requisito W4 (spostato da 03b, che non modifica più quei file). Il gate di 04_banco qui non richiede il runner test verde: quel test diventa verde solo dentro 04_banco. La base di review di 04_banco sarà un commit successivo alla chiusura di questa fase, registrato dall'orchestratore.
- Divergenza fra wrapper e controllo per i file misurati che non sono output della fase: `tools/ub-quality/ub-quality.cjs` (intorno alla riga 876) tratta un file assente da `review.json` come nuovo, con tutte le coppie toccate, mentre `expectedPairs` in `.claude/routing/quality-receipt.cjs` (righe 738-745 circa) conta solo gli output. Il risultato è prudente (rifiuto, non accettazione); va deciso fuori da questa fase se allineare i due insiemi o se il wrapper debba rifiutare a monte i file che non sono output.

## Criterio di arresto
La fase è chiusa quando il gate di percorso-leggero 04_banco esce con 0 e il check di questa fase ha una ricevuta valida.
