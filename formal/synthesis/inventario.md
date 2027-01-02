# Inventario F00: budget e protocollo red-green

Riferimento codice: commit `e01d0a10395dfb29c2322ebba0d7e40af1c40606`, file `.claude/routing/formal/budget.cjs` SHA-256 `85c745cc4b770e078a1344afd53ae3416fa0f3bee0e3c3a0bd097cdf14fe5271`. Il file sorgente Lean è `formal/lean/Caronte/Budget.lean`; i teoremi seguenti sono enunciati del modello esistente, non nuove prove di corrispondenza con JavaScript.

| Proprietà | Enunciato e ipotesi nel modello | Funzioni JS correlate | Evidenza e lacuna | Responsabile proposto |
| --- | --- | --- | --- | --- |
| `inv_from_empty` | Per ogni limite naturale e lista di operazioni del modello, `Inv (run { limit } ops)`. | `emptyLedger`, `reserve`, `settle`, `markUnknown`, `cancel`, `charge`, `attach`, `compact`, `update` | Modello: teorema Lean. Codice: transizioni esistenti. Test: `tests/budget.test.cjs` e `tests/synthesis-budget.test.cjs`. Runtime: nessuna nuova osservazione. Corrispondenza Lean–JS non dimostrata. | Responsabile verifica formale: relazione di raffinamento e limiti numerici. |
| `admit_bound` | Se `reserve l id q e` ritorna `accepted`, il registro risultante ha `consumed + reserved ≤ l.limit`. | `reserve` | Modello: teorema Lean. Test: 908 coppie e corpus pubblico. Runtime: non osservato. Corrispondenza Lean–JS non dimostrata; i test non quantificano su tutti gli snapshot. | Responsabile verifica formale: dimostrare la relazione sui domini validi. |
| `retry_idem` | Se la prima `reserve` è `accepted`, una seconda con lo stesso ID lascia invariato il registro, anche per quota e flag diversi. | `reserve` | Modello: teorema Lean; codice: digest uguale dà `idempotent`, diverso `conflict`, entrambi senza modifica. Test: retry e conflitto. Runtime: non osservato. Il modello identifica le richieste tramite quota richiesta, JS tramite digest; equivalenza non dimostrata. | Responsabile contratto identità: specificare digest e dimostrare corrispondenza. |
| `settle_within` | Se `Inv l`, nessuna sospensione iniziale e `settle` restituisce `settled`, allora il risultato non è sospeso e resta entro il limite iniziale. | `settle`, `measure` | Modello: teorema Lean; test: casi di chiusura e sforamento. Runtime: nessuna osservazione provider. Campioni, deduplicazione e affidabilità delle misure non sono modellati; corrispondenza non dimostrata. | Responsabile budget: formalizzare campioni ed evidenza e validare la relazione. |

Il modello usa `Nat`, ID numerici, quota `asked`, un booleano per stima, e non rappresenta digest, `samples`, ownership dei messaggi, duplicati, timestamp, lock, crash, IO o la precisione degli interi JavaScript. L'assunzione che tutti gli operandi **e le somme** siano interi sicuri è esplicita nel perimetro del pilota; la sola validazione degli operandi non dimostra l'assenza di overflow della somma.

| Protocollo | Evidenza distinta | Limite |
| --- | --- | --- |
| T01 | `formal/criteria/properties.json`: modello TLC `CR_SAFE`, mutanti `CR_M1` e `CR_M2`, raggiungibilità `CR_PROBE_NeverAccepted`; `tests/criteria-outcome.test.cjs` copre sostituzione del test e check mancato. | La prova del modello non prova automaticamente l'implementazione JS. |
| T02 | `formal/criteria/properties.json`: query Z3 e `tests/formal-criteria.test.cjs` C03–C05. | Disponibilità del solver e corrispondenza delle query devono essere verificati nell'ambiente della prova. |
| Freschezza | `criteria-proof.cjs`: baseline, digest dei test e chiavi risultati; check e prova rossa sono valutati separatamente. | Nessuna nuova prova runtime della sessione Claude è dichiarata qui. |

Tutti i collegamenti Lean–JS sopra sono **scoperti** come prova di raffinamento. I responsabili indicano ruoli da assegnare, non persone già nominate.

# Riproduzione e limiti

`budget-probe.cjs` e `budget-baseline.log` sono copie del pacchetto fornito; SHA-256 della probe originale `d45f9050905296db2815e308af9478da599e11d44e148f45f26fe92040b8f508`. Il test non usa un seed: enumera esaustivamente `L=1..12`, `q=0..L`, `r=0..L+1`. L'atteso per la seconda ammissione è calcolato dall'espressione aritmetica indipendente `q+r ≤ L`, senza chiamare `reserve`. Il log originale contiene nove casi e 908 coppie. I casi aggiuntivi di limite abbassato e ID identico con digest diverso sono separati nel test.

La mutazione `>` → `>=` viene caricata in un modulo temporaneo in memoria; il corpus pubblico la distingue al limite esatto. Non si invoca un provider. Gli esempi riservati all'accettazione non sono stati forniti e la loro custodia separata è pendente. La prova mirata del ripristino M00S.03.04 con Docker reale è passata in CI; il job complessivo è fallito e il check ICM locale resta pendente per assenza di Docker. La prova CI non è acquisita come autorità da ICM. Si veda `evidence/M00S.03.04/LIMITI.md`; queste evidenze non dimostrano un flusso end-to-end.

## Tracciabilità F00.01

La revisione di partenza è `a8868313e7aba790981b3c9508d77a04b9000a6e`. Le quattro righe sopra riportano gli enunciati già presenti in `formal/lean/Caronte/Budget.lean:438–477`, non sono nuove dimostrazioni. `formal/properties.json` F07/T17 registra test sul budget JS, non certifica un raffinamento del modello Lean. `formal/criteria/properties.json` riguarda invece il protocollo red-green; T01 e T02 sono proprietà distinte, non test del budget.

| Proprietà | Modello | Codice | Test | Osservazione runtime | Stato collegamento e responsabile |
| --- | --- | --- | --- | --- | --- |
| `inv_from_empty` | teorema `inv_from_empty`, operazioni `Op` da ledger vuoto | transizioni e `audit` | `tests/budget.test.cjs` | nessuna osservazione provider | **scoperto**; responsabile proposto verifica formale |
| `admit_bound` | teorema `admit_bound`, esito `accepted` | `reserve` | `tests/budget.test.cjs`, `tests/synthesis-budget.test.cjs` | nessuna osservazione provider | **scoperto**; responsabile proposto verifica formale |
| `retry_idem` | teorema `retry_idem`, prima reserve `accepted` | `reserve`, confronto digest | `tests/budget.test.cjs`, `tests/synthesis-budget.test.cjs` | nessuna osservazione provider | **scoperto**; responsabile proposto contratto identità |
| `settle_within` | teorema `settle_within`, `Inv`, non sospeso e risultato `settled` | `settle`, `measure` | `tests/budget.test.cjs` | nessuna osservazione provider | **scoperto**; responsabile proposto budget |

I ruoli sono incarichi proposti e non assegnazioni personali. Per colmare i gap servono una relazione di raffinamento e la dimostrazione per ciascuna transizione nel dominio scelto; per `retry_idem` serve anche specificare la relazione fra quota e digest; per `settle_within` occorre modellare provenienza, ownership, deduplicazione e affidabilità dei campioni. In particolare `settle` JS distingue i record `libero` nel calcolo dello sforamento, distinzione che richiede giustificazione nella relazione con il modello. Nessun test finito prova la corrispondenza universale.

La riproduzione locale usa `HOME="$PWD/../dedicated-home" node --test tests/synthesis-budget.test.cjs tests/budget.test.cjs tests/criteria-outcome.test.cjs tests/criteria-proof.test.cjs tests/criteria-red.test.cjs tests/formal-criteria.test.cjs`; il log è `evidence/F00.01.04/test.log`. Nell’ambiente dedicato C01 TLC e C03–C04 Z3 sono passati, senza test saltati. Questo risultato riguarda i modelli e i test del protocollo, non dimostra il raffinamento Lean–JS. Il controllo del criterio di uscita è `HOME="$PWD/../dedicated-home" node --test tests/f00-inventory.test.cjs`, nello stesso log.

Criterio di uscita F00.01: **superato per inventario e assegnazione di responsabilità proposte**, non per dimostrazione Lean–JS. Il prerequisito ICM locale resta pendente come indicato sopra; questa ricevuta non lo sostituisce e non dichiara completata la catena ICM.
