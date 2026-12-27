# Confronto: che cosa trovano TLA+ e Z3

Questo registro mette a confronto i difetti trovati dai modelli formali (TLA+ e Z3) con quelli visti da test, crapper e mutator. Una tabella per linguaggio, una riga per difetto; se un modello non trova nulla, la riga dice «nessun difetto nuovo» con il tempo.

## TypeScript

| ID | Difetto | Trovato da | Quando | Visto da test | Visto da crapper | Visto da mutator | Tempo | Note |
|---|---|---|---|---|---|---|---|---|
| D5 | Test `.ts` escluso a torto dal mutator | lettura del codice | 26/12/2026 | no | no | no | | Riprodotto poi dal mutante 1 di T02 (Z3). |
| D-check | `check` rilancia con node anche per vitest e jest | lettura | 26/12/2026 | no | no | no | | Riprodotto dal mutante M1 di T01 (TLA+). |
| D6 | `require` con testo concatenato o più argomenti non riconosciuto, test escluso | lettura durante la scrittura | 27/12/2026 | no | no | no | | Z3 non lo vede: il modello parte dal tipo di import già riconosciuto. |
| D7 | Su Windows un percorso con maiuscole diverse nel file di copertura non veniva riconosciuto | test scritto per la fase 03 | 27/12/2026 | sì | no | no | | Fuori dai modelli. |
| Grammatica del comando | Nessun difetto nuovo | prova esaustiva in Node di 597870 comandi | | | | | 0,7 s | |
| T01 TLA+ | Nessun difetto nuovo nel disegno corretto; tutte le varianti sbagliate respinte | TLA+ | | | | | 13 s | |
| T02 Z3 | Nessun difetto nuovo; tutte le varianti sbagliate respinte | Z3 | | | | | meno di 1 s | |

## Python

Suite `py-quality`: gate 2/2 in 6,9 s. TLC (TLA+) 953, 1387, 1521 e 1528 ms; 7 query Z3 da 13 a 28 ms.

| ID | Difetto | Trovato da | Quando | Visto da test | Visto da crapper | Visto da mutator | Tempo | Note |
|---|---|---|---|---|---|---|---|---|
| M2 | L'installatore toglieva la cartella finale mentre un altro installatore l'aveva già completata | TLA+ (T01) | 27/12/2026 | no | no | no | 1521 ms | Descriveva ciò che faceva davvero l'installatore di ESLint già scritto per la prima parte dell'analisi statica. Difetto vero, corretto per i due strumenti con la stessa funzione. |
| T02 Z3 | Nessun difetto nel codice | Z3 | 27/12/2026 | | | | 13-28 ms | 7 query. |
| `invalid-syntax` | Il codice di Ruff per un errore di sintassi non era quello scritto nella decisione | prova con Ruff vero | 27/12/2026 | no | no | no | | Solo gli strumenti veri. |
| coverage mancante | Messaggio sbagliato quando manca coverage | prova con strumenti veri | 27/12/2026 | no | no | no | | Solo gli strumenti veri. |

## Java

Suite `java-quality`: modello TLA+ `CoverageFreshness` (lancio con pulizia, Maven e lettura dei report Surefire e JaCoCo) e 5 query Z3 sul confronto a multinsieme. Il gate completo della suite, TLC compreso, dura 7 secondi. Crapper e mutator sul codice del kit (fasi 02-04): 592 mutanti misurati, 537 uccisi e 55 sopravvissuti; i sopravvissuti nelle funzioni della fase sono motivati negli handoff, gli altri stanno in funzioni già presenti. Nessun difetto del codice trovato da crapper o mutator: solo test mancanti, aggiunti.

| ID | Difetto | Trovato da | Quando | Visto da test | Visto da crapper | Visto da mutator | Tempo | Note |
|---|---|---|---|---|---|---|---|---|
| T01 TLA+ | Nessun difetto nuovo nel disegno corretto; le due varianti sbagliate sono respinte (M1 senza pulizia, M2 report Surefire vecchio accettato) | TLA+ (`CoverageFreshness`) | 27/12/2026 | | | | 7 s con T02 | Handoff 01: nessun difetto trovato nel codice. |
| T02 Z3 | Nessun difetto nuovo; i due mutanti (confronto a insieme, chiave con la riga) sono respinti | Z3 | 27/12/2026 | | | | 7 s con T01 | 5 query sul multinsieme con chiave percorso, regola, classe, metodo. |
| Verde falso con `-Dtest` | Una classe inesistente con `failIfNoSpecifiedTests=false` esce con 0 e lascia i report vecchi | prova con Maven vero | 27/12/2026 | no | no | no | | Trovato prima di scrivere il codice; ora si pretende un report Surefire nuovo. |
| Dryer e `.java` | Dryer non accettava i file `.java` (lettura non provabile) | prova vera su un progetto a due moduli | 27/12/2026 | no | no | no | | Non lo hanno visto TLA+, Z3, test, crapper né mutator. |
| Test nella radice e in un modulo | Il controllo guardava solo la radice | rilettura del codice | 27/12/2026 | no | no | no | | Fuori dai modelli. |
| Prova vera | `s == new String("k")` bloccato da `lintJava` (ES_COMPARING_PARAMETER_STRING_WITH_EQ); dopo la correzione ricevuta valida con 4 mutanti uccisi su 4 e `quality-receipt.cjs check` superato | progetto Maven a due moduli | 27/12/2026 | | | | 8 s per il blocco, 31 s per la ricevuta | |

## Che cosa abbiamo imparato

TLA+ e Z3 non hanno trovato errori che non avessimo già visto leggendo il codice; li hanno riprodotti e ora impediscono che tornino.

Z3 ha chiarito una cosa utile: la protezione vera è la regola «quello che non si risolve si tiene». La sola corrispondenza da `.js` a `.ts` non basta e non serve da sola alla sicurezza.

Limite: provano il modello, non il codice. Il legame sono i test citati in `formal/ts-quality/properties.json`.

## Criteri legati ai test

Due modelli. TLA+: un criterio è accettato solo se la prova rossa riguarda il test attuale, non una versione vecchia. Z3: la tabella degli stati di `computeCriteria`, dalla classe della baseline all'esito del criterio.

Esito: nessun difetto nuovo. I quattro mutanti sono respinti: prova vecchia riusata, check vecchio accettato, `load-env` accettato come rosso, `green-green` senza test eseguiti. Il gate completo dura 12 secondi. La lettura del codice, non i modelli, ha trovato che l'errore di caricamento andava perso perché si leggevano solo gli ultimi 1200 caratteri del log.

## Requisiti con versione

Un modello TLA+, `RequirementAcceptance`: un criterio è accettato solo se il digest dell'accettazione è quello del testo attuale e il testo accettato è quello del piano provato. Il modello ha generato 43606 stati, 8127 distinti, in pochi secondi.

Esito: nessun difetto nuovo nel progetto. I due mutanti sono violati: `status` che confronta la revisione invece del digest, e `accept` che usa il digest del file attuale invece di quello del piano.

Z3 non è usato: la tabella dello stato è piccola e la copre un test esaustivo. Il modello prova il disegno, non il codice. L'accettazione non è firmata: rileva l'incoerenza, non la frode.

## Analisi statica

TLA+ e Z3 non sono usati qui: i confronti sono differenze tra insiemi finiti e non c'è concorrenza. ESLint ha trovato problemi veri che test, crapper e mutator non avevano segnalato: argomenti di troppo in `tools/caronte-bench/bench.cjs:152` e `tools/ptc-local/compile-recipe.cjs:103` e `105`, un `delete` senza effetto in `tests/quality-receipt.test.cjs` (corretto) e, durante lo sviluppo, tre ternari annidati appena scritti.

## Scelta di riuso nella delega

Scelta di riuso nella delega: controllo sintattico senza stato né concorrenza. Bastano i test di esempio; un modello formale non aggiunge garanzie.
