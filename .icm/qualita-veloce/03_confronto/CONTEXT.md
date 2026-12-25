# Fase 03 - confronto

Run: `.icm/qualita-veloce/run.json` (qualita-veloce-001). Disegno: D8, I10, I11, I12, I13, A2, A4 e A7 in `.icm/qualita-veloce/input/disegno-consolidato.md`. Dipende da 02_wrapper-veloce.

## Obiettivo
Questa fase dimostra che il metodo nuovo dà gli stessi esiti del metodo sequenziale e che la ripetizione senza modifiche riusa lo snapshot. Registra anche tempi e carico. È una fase di misura: non modifica codice.

## Scelte confermate
- I13, scelta del file prima delle corse (non dopo, e non si cambia dopo aver visto un esito). Il file, lo stesso nelle tre corse (al massimo un secondo file con le stesse proprietà), deve:
  - avere meno di 60 siti (da `--scan` o dallo snapshot);
  - non contenere cicli che un mutante può rendere infiniti: niente `while`/`do`/`for` con condizione o incremento mutabile; ammessi solo `for...of`/`forEach` su array finiti. Esempio candidato: `tools/ub-quality/bail-runner.cjs`, se rispetta la regola;
  - con il comando canonico, avere almeno un test escluso dalla selezione e almeno due inclusi.
  
  L'handoff motiva la scelta su questi tre punti. La macchina deve essere scarica, cioè senza altri mutator o suite in corso, e prima di ogni corsa si annota `loadavg`.
- Il comando canonico è lo stesso nelle tre corse: `node --test <file di test>`. Se nessun file sotto 60 siti soddisfa la condizione sui test con i comandi canonici esistenti, si compone così:
  - almeno due file di test del repository che raggiungono il sorgente scelto, con un `require` statico della sua catena o avviandolo come processo figlio (per `bail-runner.cjs`: `tests/ub-quality.test.cjs` più un secondo file che lo raggiunge);
  - almeno un file di test del repository che, provatamente, non richiede la catena del sorgente né avvia processi figli (per esempio un test puro di un modulo non collegato, verificato con Grep su `require` e `spawn`/`exec`/`fork`);
  - nessun file di test nuovo: se mancano due test che raggiungono il sorgente, si sceglie un altro sorgente; se nessun sorgente va bene, BLOCCATO con l'elenco dei candidati esaminati.
  
  Il comando composto si scrive nell'handoff ed è identico in A, B e C.
- Le ricevute vanno in cartelle assolute temporanee fuori dal repository (`--receipt <tmp>/A`, `<tmp>/B`, `<tmp>/C`), così nessuna fase ICM viene toccata.
- Le tre corse, eseguite in quest'ordine, sono:
  - A: `--workers 1 --full --all-tests` (il mutator riceve il comando canonico senza bail runner, I10);
  - B: `--full`, con worker di default (3 su 4 CPU) o `--workers 2` se il default fosse 1;
  - C: lo stesso comando di B senza `--full`, subito dopo B e senza modifiche ai file.
- Tutte le corse si lanciano con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --test-command "..." --receipt <dir> <file>`.
- `<tmp>/A/output/quality.json`, `<tmp>/B/output/quality.json` e `<tmp>/C/output/quality.json` si copiano senza modifiche in `output/A.json`, `output/B.json` e `output/C.json`.

## Chi scrive cosa
- L'esecutore (implementazione-haiku, classe meccanica, CAPABILITY: write limitata a `.icm/qualita-veloce/03_confronto/output/`; in alternativa l'orchestratore come ciclo di misura dedicato) esegue le tre corse. Copia le ricevute e scrive l'handoff.
- Non si modificano codice, test né configurazione. Se `--compare` fallisce, la fase si ferma con BLOCCATO e riporta i motivi.
- A7, riapertura: un confronto fallito riapre la fase 02. La sua ricevuta non vale più come evidenza del metodo, anche se `icm.cjs status` la mostra valida: l'orchestratore riprende la fase 02 con i motivi di `--compare` come evidenza, ne rifà la procedura di qualità e il check, poi ripete questa fase con lo stesso file scelto. La fase 04 resta ferma finché questa fase non ha un check valido.

## File esatti
- `.icm/qualita-veloce/03_confronto/output/A.json`
- `.icm/qualita-veloce/03_confronto/output/B.json`
- `.icm/qualita-veloce/03_confronto/output/C.json`
- `.icm/qualita-veloce/03_confronto/output/qualita-veloce-001/handoff.md`

## Criteri di accettazione
1. `mutation.timeouts` vale 0 per ogni file in B e in C (I11) e `mutation.tests` di B ha almeno un escluso e due selezionati per file (I12, I13): `--compare` lo verifica.
2. Il comando `node tools/ub-quality/ub-quality.cjs --compare .icm/qualita-veloce/03_confronto/output/A.json .icm/qualita-veloce/03_confronto/output/B.json .icm/qualita-veloce/03_confronto/output/C.json` esce con codice 0.
3. L'handoff riporta, per A, B e C:
   - la durata (finishedAt - startedAt);
   - `loadavg` prima della corsa;
   - `workers`;
   - i siti eseguiti;
   - lo speedup B/A.

   Riporta inoltre i file scelti con il numero di siti, i test selezionati ed esclusi e il motivo della scelta.
4. Nessun file del repository fuori da `output/` di questa fase risulta modificato (`git status --porcelain`).

## Casi negativi obbligatori
Le ricevute non si modificano a mano. Se un mutante risulta `killed` in A e `survived` in B, o B o C hanno timeout, il confronto è fallito: non si ripete la corsa per ottenere un esito diverso e non si cambia file.

## Regole dei test
Questa fase non scrive test e non esegue la suite completa.

## Procedura di qualità (orchestratore)
Non serve una ricevuta di qualità, perché non c'è codice consegnato. Il controllo è `--compare`, poi `node .claude/routing/icm.cjs check .icm/qualita-veloce/run.json 03_confronto`.

## Esclusioni
Restano fuori le modifiche al wrapper, ai test, al mutator e a percorso-leggero, e le corse su file con 60 o più siti.

## Handoff (stile Keep a Log)
Sezioni:
- Aggiunto
- Modificato
- Corretto
- Motivi
- Comandi ed esiti
- Mutanti (sopravvissuti di B e loro riesecuzione in C)
- Limiti e voci da verificare

## Da verificare (segnalare, non decidere)
- Su Windows `loadavg` vale 0, quindi lì serve un'annotazione del carico diversa.
- La variabilità dei tempi: le corse sono singole e i tempi indicativi.

## Criterio di arresto
La fase è chiusa quando `--compare` esce con 0 e l'handoff è scritto. Se `--compare` esce con 1, BLOCCATO con i motivi, senza altri tentativi.
