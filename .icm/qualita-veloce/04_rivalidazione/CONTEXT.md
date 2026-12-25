# Fase 04 - rivalidazione

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: I8 in `.icm/qualita-veloce/input/disegno-consolidato.md`. Dipende da 03_confronto.
Precondizione (A7): non si parte senza un confronto superato. Servono `node .claude/routing/icm.cjs gate .icm/qualita-veloce/run.json 04_rivalidazione` con exit 0 e l'ultimo `--compare` della fase 03 con exit 0 dopo l'ultima ripresa della fase 02. Se manca, BLOCCATO.

## Obiettivo
Riportare percorso-leggero 01, 02 e 03 a uno stato di ricevuta valida e attuale dopo le modifiche di questa catena. Il gate di percorso-leggero 04_banco deve tornare aperto.

## Perché serve
- percorso-leggero 01 ha tra gli output `quality-receipt.cjs`, `ub-quality.cjs`, `tests/quality-receipt.test.cjs` e `tests/ub-quality.test.cjs`. Le fasi 01 e 02 di questa catena li cambiano, quindi i digest degli output non corrispondono più e la ricevuta ICM di 01 è invalida. Diventano errati anche gli sha256 nel suo `quality.json` e nel suo `review.json`.
- percorso-leggero 02 dipende da 01 e ha `quality-receipt.cjs` come input. 03 dipende da 02. Entrambe si invalidano per transitività, ma i loro output non cambiano: basta rieseguire il check.

## Procedura (orchestratore)
1. Controllo iniziale: `node .claude/routing/icm.cjs status .icm/percorso-leggero/run.json`, da annotare nell'handoff.
2. `node .claude/routing/quality-receipt.cjs review .icm/percorso-leggero/01_quality-plan-mode --base 7620f49`, con la stessa base di ricevuta dichiarata in percorso-leggero 01.
3. Esegui:
   ```
   NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/percorso-leggero/01_quality-plan-mode --test-command "node --test tests/quality-receipt.test.cjs tests/ub-quality.test.cjs tests/ub-quality-metrics.test.cjs" .claude/routing/quality-receipt.cjs tools/ub-quality/ub-quality.cjs tests/quality-receipt.test.cjs tests/ub-quality.test.cjs
   ```
   Il risultato è una ricevuta v2. Con un mutante sopravvissuto nel codice toccato o un CRAP >= 10 la fase si ferma con BLOCCATO: la correzione torna alla fase di qualita-veloce che ha toccato quel file.
4. Si aggiunge in coda a `.icm/percorso-leggero/01_quality-plan-mode/output/percorso-leggero-001/handoff.md` una voce datata «Rivalidazione qualita-veloce-001», con comandi, esiti e mutanti.
5. In ordine:
   - `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 01_quality-plan-mode`
   - `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 02_light-path-core`
   - `node .claude/routing/icm.cjs check .icm/percorso-leggero/run.json 03_policy-integration`
6. Si scrive l'handoff di questa fase, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 04_rivalidazione`.

## Chi scrive cosa
- Il coordinatore esegue le operazioni di stato e ricevute: review, quality, check e handoff.
- Il profilo catena-icm (classe catena) può eseguire i check in ordine.
- Non si modificano manifest, contratti, codice né test di percorso-leggero.

## File esatti
- Output di questa fase: `.icm/qualita-veloce/04_rivalidazione/output/qualita-veloce-001/handoff.md`
- Riscritti come stato e ricevute di percorso-leggero 01, non come output dichiarati qui:
  - `.icm/percorso-leggero/01_quality-plan-mode/output/review.json`
  - `.icm/percorso-leggero/01_quality-plan-mode/output/quality.json`
  - `.icm/percorso-leggero/01_quality-plan-mode/output/logs/`
  - l'handoff di percorso-leggero 01, solo con un'aggiunta in coda

## Criteri di accettazione
1. `node .claude/routing/icm.cjs gate .icm/percorso-leggero/run.json 04_banco` esce con codice 0, cioè 01, 02 e 03 sono valide e attuali.
2. L'handoff riporta lo stato prima e dopo, i tre esiti di check e l'esito dei tool di qualità su percorso-leggero 01.

## Casi negativi obbligatori
Se il check di percorso-leggero 03 fallisce con il checker nuovo, la fase si ferma con BLOCCATO e riporta il motivo. Non si modificano le ricevute di 03 per farle passare.

## Regole dei test
Nessun test nuovo. Si eseguono solo i test dei verify di percorso-leggero 01, 02 e 03.

## Procedura di qualità (orchestratore)
È quella dei passi 2 e 3. Non c'è una ricevuta di qualità propria, perché la fase non consegna codice.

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
- Limiti e voci da verificare

## Da verificare (segnalare, non decidere)
- Se percorso-leggero 03 ha una ricevuta di qualità che il checker nuovo rilegge senza differenze.
- La durata del mutator su `quality-receipt.cjs` e `ub-quality.cjs` in modalità `lines`, da annotare.

## Criterio di arresto
La fase è chiusa quando il gate di percorso-leggero 04_banco esce con 0 e il check di questa fase ha una ricevuta valida.
