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

## Giro completo finale

Il 27 e 28 dicembre 2026 abbiamo misurato i 24 file di codice della Software Factory che il giro della verifica formale (`docs/Caronte_Verifica_formale_Rapporto.md`, 47 file) non aveva misurato. Il valore massimo di Crapper è 9, sotto il limite di 10.

Per ogni file la tabella dà i mutanti totali, quelli uccisi dai test che c'erano già, quelli uccisi dai test nuovi e gli equivalenti. Ogni riga somma al totale del file.

| File | Mutanti | Uccisi dai test esistenti | Uccisi dai test nuovi | Equivalenti |
|---|---|---|---|---|
| `lint-notice.cjs` | 18 | 18 | 0 | 0 |
| `rules.cjs` | 3 | 1 | 2 | 0 |
| `runners.cjs` | 101 | 101 | 0 | 0 |
| `requirements.cjs` | 102 | 100 | 0 | 2 |
| `criteria-proof.cjs` | 212 | 212 | 0 | 0 |
| `lint-receipt.cjs` | 58 | 58 | 0 | 0 |
| `quality-receipt.cjs` | 451 | 450 | 0 | 1 |
| `criteria/queries.cjs` | 23 | 23 | 0 | 0 |
| `java-quality/queries.cjs` | 3 | 3 | 0 | 0 |
| `py-quality/queries.cjs` | 9 | 9 | 0 | 0 |
| `ts-quality/queries.cjs` | 9 | 9 | 0 | 0 |
| `analyzers.cjs` | 3 | 3 | 0 | 0 |
| `eslint-rules.cjs` | 3 | 3 | 0 | 0 |
| `eslint-runner.cjs` | 9 | 8 | 0 | 1 |
| `lint-backlog.cjs` | 90 | 86 | 1 | 3 |
| `lint-compare.cjs` | 67 | 67 | 0 | 0 |
| `lint-tools.cjs` | 120 | 119 | 0 | 1 |
| `lint.cjs` | 137 | 136 | 1 | 0 |
| `ruff-rules.cjs` | 0 | 0 | 0 | 0 |
| `ruff-runner.cjs` | 29 | 29 | 0 | 0 |
| `spotbugs-rules.cjs` | 0 | 0 | 0 | 0 |
| `spotbugs-runner.cjs` | 79 | 79 | 0 | 0 |
| `bail-runner.cjs` | 36 | 36 | 0 | 0 |
| `ub-quality.cjs` | 632 | 628 | 0 | 4 |
| Totale | 2194 | 2178 | 4 | 12 |

`ruff-rules.cjs` e `spotbugs-rules.cjs` contengono solo tabelle: non hanno mutanti, nessun sopravvissuto. In ogni altro file nessun mutante resta senza test: 2178 sono uccisi dai test esistenti, 4 da tre test nuovi e 12 sono equivalenti.

### Test nuovi

- `rules.cjs:9` (due mutanti): `rules: le tabelle annidate sono congelate`, in `tests/ub-runners.test.cjs`.
- `lint-backlog.cjs:44`: `withEntries: un elenco con una sola voce conta`, in `tests/lint-backlog.test.cjs`.
- `lint.cjs:104`: `readFiles: file non leggibile diventa fatal alla riga 1 colonna 1`, in `tests/lint.test.cjs`.

Ogni test è stato provato mettendo il mutante in una copia del progetto: fallisce con il mutante e passa senza. Il mutante `bail-runner.cjs:82` era già ucciso da `tests/ub-runners-python.test.cjs`, che mancava tra i test scelti per la misura.

### Equivalenti

- `requirements.cjs:42` (due mutanti): motivati in `.icm/requisiti-versione`.
- `eslint-runner.cjs:62`: provato con ESLint vero, le due varianti danno la stessa risposta.
- `lint-backlog.cjs:72` (due mutanti): i percorsi sono sempre diversi e l'ordinamento guarda solo il segno.
- `lint-backlog.cjs:120`: chi scrive la memoria mette sempre `version: 1`.
- `lint-tools.cjs:311`: lo zip esiste sempre, è appena stato letto.
- `ub-quality.cjs:36`: tutte le estensioni ammesse dal kit sono accettate anche da Dryer.
- `ub-quality.cjs:240`: `0 || 0` e `0 ?? 0` danno 0; il valore è un numero o assente.
- `ub-quality.cjs:412`: il file di copertura è cancellato prima del giro, quindi l'esito resta comunque negativo.
- `ub-quality.cjs:422` (`force`): la cartella è appena stata creata.
- `quality-receipt.cjs:576` (`block[1]` letto come `block[0]`): il testo in più è solo il tag `<modules>`, che la ricerca di `<module>` non trova.

### Copie tolte e rimaste

Abbiamo tolto dieci funzioni di aiuto copiate in sei file di test e le abbiamo sostituite con `put` e `tmpDir` di `tests/helpers/lint-fixture.cjs`. Le coppie viste da Dryer in quei file passano da 17 a 0. Il codice di produzione non è cambiato. `put` ora accetta un testo assente e scrive un file vuoto.

Restano `tmp` e `mk` in `tests/ub-quality.test.cjs`, `git` in `tests/lint-compare.test.cjs` e `tests/quality-receipt-runners.test.cjs`, più le copie di aiuti nei test di altri lavori.

### Limiti

- I due file più grandi, `ub-quality.cjs` e `quality-receipt.cjs`, sono misurati in due passaggi: prima con i test veloci, poi con quelli lenti sui soli mutanti rimasti. Per `quality-receipt.cjs` il secondo passaggio esegue solo i test che toccano la riga cambiata.
- Il mutator misura solo funzioni con nome: tabelle e funzioni anonime restano fuori.
- I 660 mutanti non scoperti su codice precedente, elencati nel rapporto della verifica formale, non rientrano in questo giro.
