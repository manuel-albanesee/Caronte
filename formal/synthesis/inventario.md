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

La mutazione `>` → `>=` viene caricata in un modulo temporaneo in memoria; il corpus pubblico la distingue al limite esatto. Non si invoca un provider. Gli esempi riservati all'accettazione non sono stati forniti e la loro custodia separata è pendente. M00S.03.04 non è completa: ricevute di uscita F00, prova integrata e dichiarazione di completamento restano pendenti; i test qui sono una misura locale, non una prova end-to-end.
