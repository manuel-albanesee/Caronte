# Benchmark A/B della PTC locale

Questo documento riporta l'esito della misura A/B della PTC locale (server MCP `ptc`, strumento `ptc_run`) in sessioni reali `claude -p`. L'esito e negativo: la PTC non ha mostrato risparmio in nessuna cella misurata. Il blocco generato dallo script sta tra i marcatori `ptc-bench:start` e `ptc-bench:end` ed e l'unica fonte dei numeri: il testo attorno lo cita e non ne ricopia i valori.

## Metodo

- Bracci: ON (PTC locale attiva, con istruzione di usarla), OFF (nessun server `ptc`, solo strumenti base) e `on-free` (PTC attiva senza istruzione, per misurare l'adozione spontanea).
- Compito: per ciascun file di `docs/*.md` riportare nome, titolo e numero di righe con la stringa `TODO`, ordinate per conteggio, con riga `TOTALE`. Il parametro k e il numero di file letti; un solo Grep risolve molti compiti di lettura, quindi il compito e un caso favorevole alla PTC.
- Riscaldamento: le prime ripetizioni di ogni braccio sono di riscaldamento e restano fuori dalle statistiche. `--reps` conta le sessioni concluse; le fasi "b" riprendono i run delle fasi "a" (`--resume-from`).
- Metrica: `modelEquivalent`, i token equivalenti consumati dal modello nella sessione (input, cache e output ponderati), non i byte.
- Validita del costo (`validCost`): un run ON conta se e conforme, ha almeno una chiamata `ptc_run` (anche fallita; strumenti base e ToolSearch sono ammessi) e la risposta e corretta; un run OFF conta se ha 0 chiamate `mcp__ptc__*` e la risposta e corretta.
- Accuratezza: risposte corrette su tentativi, come `c/n`. Adozione: quota dei run ON con almeno un `ptc_run`. `costPerCorrect`: costo mediano diviso per la quota di risposte corrette.
- Verdetti, in quest'ordine: `insufficiente`, `accuratezza-inferiore`, `risparmio`, `nessun-risparmio`. `breakEven` e il primo k con verdetto `risparmio`, altrimenti nessuno.
- Evidenza che ha motivato la regola di validita: nell'accettazione a k5 le sessioni ON chiamavano ToolSearch (i tool MCP sono differiti in `claude -p`), incontravano errori `E_TOOL` ed `E_REF` nel piano e tornavano agli strumenti base. Contare solo i run senza questi passaggi avrebbe scartato quasi tutto il braccio ON e nascosto il costo reale.
- Difetti del run precedente corretti qui: il costo era stimato in byte e non in token, i run non validi entravano nelle mediane e non esisteva una misura di adozione spontanea ne di `costPerCorrect`.

Dati: 9 results.json (celle `overhead`, `overhead-delega`, k1, k3, k5, k10, k20, k50 e `on-free` a k10).

<!-- ptc-bench:start -->
## Overhead fisso (ON meno OFF)

| cella | ON | OFF | delta | delta % | n ON/OFF | nonConformi ON/OFF |
|---|---|---|---|---|---|---|
| overhead | 3476.3 | 3473.3 | 3 | 0.1% | 5/5 | 0/0 |
| overhead-delega | 20712.85 | 20703.8 | 9.05 | 0.0% | 2/5 | 3/0 |

## Curva per k

| k | ON mediana | OFF mediana | delta % | costPerCorrect ON | costPerCorrect OFF | accuratezza ON | accuratezza OFF | adozione ON | ptcErrors ON | soloPtc ON | p | verdetto |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | 28802 | 15931 | 80.8% | 59337 | 15357 | 2/4 | 5/5 | 0.80 | 0.80 | n/d (0) | 0.0952 | insufficiente |
| 3 | 28953 | 15496 | 86.8% | 43191 | 14637 | 3/5 | 5/5 | 1.00 | 1.00 | n/d (0) | 0.0357 | accuratezza-inferiore |
| 5 | 22929 | 12512 | 83.3% | 29121 | 12367 | 4/5 | 5/5 | 1.00 | 1.00 | n/d (0) | 0.0159 | nessun-risparmio |
| 10 | 25882 | 13074 | 98.0% | 47933 | 13136 | 3/5 | 5/5 | 1.00 | 1.00 | n/d (0) | 0.0357 | accuratezza-inferiore |
| 20 | 25940 | 15162 | 71.1% | 30148 | 14437 | 4/5 | 5/5 | 1.00 | 1.20 | n/d (0) | 0.0159 | nessun-risparmio |
| 50 | 22230 | 13716 | 62.1% | 27467 | 19712 | 4/5 | 4/5 | 1.00 | 1.00 | n/d (0) | 0.3429 | nessun-risparmio |

Conformita ON: 29/30 (96.7%)

## Adozione spontanea (on-free)

- k10: ptc_run adottato in 4/5 ripetizioni

breakEven: nessuno

costUsd con abbonamento = equivalente a listino, non addebito
<!-- ptc-bench:end -->

## Overhead fisso

La cella `overhead` usa un compito banale del coordinatore, in cui la PTC non serve: la differenza tra ON e OFF e trascurabile rispetto al costo totale (vedi la prima riga della tabella). Il costo include ToolSearch e lo schema MCP differito, che in `claude -p` viene caricato solo quando serve. Lo schema di `ptc_run` quindi non pesa nel caso banale. Il costo vero della PTC non e lo schema ma l'uso: ogni sessione ON a ogni k richiede un ToolSearch per scoprire lo strumento e produce errori di grammatica del piano (colonna `ptcErrors`), con tentativi ripetuti.

## Punto di pareggio

Per k da 1 a 4 letture la chiamata iterata avrebbe dovuto convenire perche un unico piano sostituisce poche letture. La misura non lo conferma. La riga k1 ha verdetto `insufficiente` (pochi run ON validi): non dimostra nulla, ma la mediana ON e gia molto sopra la OFF. La riga k3 ha verdetto `accuratezza-inferiore`: la PTC risponde correttamente meno spesso. La riga k5 ha verdetto `nessun-risparmio`: anche con la soglia delle 5 letture la mediana ON resta ben sopra la OFF. Nessun k fino a 50 raggiunge il pareggio (`breakEven` nel blocco). La stima precedente di `misura.md` (mediana del 68,3% di riduzione) contava byte nel contesto, non token fatturati, e non regge in sessione reale: non tiene conto di ToolSearch, dello schema, degli errori di grammatica e dei tentativi di recupero.

## Fan-out

A k10, k20 e k50 il fan-out di letture cresce, ma lo stesso vale per le letture dirette dell'OFF, che un solo Grep risolve in gran parte. Il delta ON contro OFF non scende in modo regolare al crescere di k (vedi colonna `delta %` del blocco) e resta positivo in ogni cella, e `soloPtc` e sempre nullo: nessun run ON ha usato solo PTC, perche gli strumenti base restano nel percorso. A k10 senza istruzione (`on-free`) la PTC e stata adottata spontaneamente nella maggior parte delle ripetizioni (riga `on-free` del blocco): l'adozione non e il problema, l'esito e.

## Delega

La cella `overhead-delega` misura il costo con un subagent. Il numero di run ON validi e basso (colonna `n ON/OFF`) e molti run ON non sono conformi, quindi la misura e `insufficiente` e non permette conclusioni sulla delega. In questa misura non compaiono run con `conformanceVerifiable:false`: la conformita e sempre stata verificabile.

## Limiti

- Un solo compito, sintetico (titolo e conteggio `TODO` per file), favorevole alla PTC ma senza esito favorevole: la conclusione non si estende a compiti diversi.
- Un solo modello, Sonnet 5.5 (alias `sonnet`); nessuna prova con Haiku.
- 5 ripetizioni per braccio, quindi p-value poco potenti; l'analisi `soloPtc` e secondaria e priva di dati.
- Esecuzioni su Windows, con cache e rumore di sessione.
- Nessuna misura con subagent oltre la cella delega, in cui n ON valido e insufficiente.
- Abbonamento Claude: la PTC locale funziona anche con l'abbonamento perche e un server MCP locale e non richiede API a pagamento. Le sessioni di misura hanno consumato quota, non addebito: costUsd con abbonamento = equivalente a listino, non addebito.

### Protocollo v3 (offline)

Il sottocomando `v3` di `tools/ptc-bench/ptc-bench.cjs` prepara la misura della PTC v3 senza chiamare alcun modello. Non modifica la cella storica ne il sottocomando `report`.

- Varianti: A nativo, B storica congelata, C ricette e P0 senza FSR, D uguale a C con FSR, E uguale a D con cache e handle. Stati `freddo` e `caldo`.
- Scenari B01-B12, generati da un PRNG con seed (default 20260512). L'oracolo e calcolato dalla struttura del generatore, mai dai contenuti serializzati. B11 oltre 20000 file e solo in memoria e pigro; B12 usa uno snapshot congelato.
- Blocchi: ogni blocco (scenario, stato, replica) contiene una volta ciascuna variante, in ordine mescolato col seed. B09 ha tre turni nella stessa replica.
- Preset: `offline` (120 righe, modello stub deterministico), `pilot` (B01-B04, A/B/C, 72 righe) e `confirm` (1200 righe, 10 repliche). Pilota e Conferma non sono stati eseguiti; e stata eseguita una misura A/C ridotta (B01-B04, 3 repliche, stato freddo, 24 righe), descritta in Misura v3 delle ricette (reale).
- Metriche: accuratezza, costo per successo, risparmio rispetto ad A, retry e p95 del costo. Con denominatore nullo il valore e `null` con un campo motivo. Intervallo bootstrap sui blocchi, al massimo 1000 iterazioni.
- Decisione: abilitare in prova solo con risparmio almeno 15%, limite inferiore dell'intervallo oltre 0 e p95 non oltre 110% di A, con almeno 10 run.
- Prova a vuoto: `node tools/ptc-bench/ptc-bench.cjs v3 --dry-run --preset offline --out <file>`.
- Esecuzione a pagamento, richiede abilitazione esplicita e tetto di spesa: `PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/ptc-bench.cjs v3 --live --preset pilot --budget-usd <N> --out <file>`. Senza abilitazione, senza budget positivo o senza runner configurato termina con codice 2 senza alcuna chiamata. Quel comando non ha un runner collegato. Il runner reale e una CLI separata, per la sola misura A/C su B01-B04: `PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --out <results.json> --budget-usd <N>` (tetto massimo 10).

### Misura v3 delle ricette (reale)

Misura del 2026-12-22 con claude 2.1.355 e claude-sonnet-5-5: scenari B01-B04, varianti A (nativo) e C (ricette), 3 repliche, stato freddo, nessun arresto per budget e nessuna riga scartata. Dettaglio in `.icm/ptc-bench-v3-live/03_misura/output/ptc-bench-v3-live-001/misura.md`.

- risparmio C su costUsd (metrics-v3): -15.5%, IC95 [-28.7%, -1.5%], p95 ratio 1.05
- risparmio C su modelEquivalent (mediane): -39.8%
- decisione C (metrics-v3): mantenere il nativo

Un risparmio negativo significa che C costa di piu di A. Su modelEquivalent mediano C rispetto ad A: B01 +3%, B02 +42%, B03 +66%, B04 +1%. L'accuratezza e uguale nelle due varianti (83.3%); a B04 fallisce 1 riga su 3 in entrambe. Nessuna delle 12 righe C si e risolta con il solo `ptc_run`, e in B01 non e mai stato chiamato. Osservazioni nei transcript, non effetti misurati: la descrizione di `ptc_run` cita solo la ricetta `grep_rank`, e il modello ha inventato `json_fields`; il contratto citato nella descrizione non esiste nel progetto installato. Con 3 repliche per cella i risultati per scenario restano indicativi e l'IC e largo.

### Rimisura con le ricette descritte

Rimisura del 2026-12-22 (claude 2.1.355, claude-sonnet-5-5, B01-B04, A e C, 3 repliche, stato freddo, 24 righe valide). Unica differenza: la descrizione di `ptc_run` elenca le 14 ricette come id(arg,...) e non rimanda piu al contratto.

- risparmio C su costUsd (metrics-v3): -10.6%, IC95 [-41.1%, 4.7%], p95 ratio 1.07
- risparmio C su modelEquivalent (mediane): 2.8%
- decisione C (metrics-v3): correggere e ripetere

Rispetto alla misura precedente (-15.5% su costUsd, -39.8% su modelEquivalent, mantenere il nativo) i piani liberi in C passano da 4 a 0 e 5 righe C su 12 si risolvono con il solo `ptc_run`, ma l'IC95 comprende lo zero e il costo per successo resta piu alto in C: la differenza non e distinguibile dal rumore. Dettaglio in `.icm/ptc-recipes-desc/03_misura/output/ptc-recipes-desc-001/misura.md`.

### Casi reali

Misura del 2026-12-22 (claude 2.1.355, claude-sonnet-5-5) su 5 compiti reali R1-R5, varianti A e C, 3 repliche, stato freddo, 30 righe valide su 30, spesa 3.2489 USD. La copia del repository e al commit fisso 504c0903, con esclusi .icm/ptc-bench*, .icm/ptc-recipes-desc, .icm/ptc-real-cases, docs/*Benchmark*, tools/ptc-local e CLAUDE.md (gli ultimi due reinstallati dal kit corrente). Dettaglio in `.icm/ptc-real-cases/04_misura/output/ptc-real-cases-001/misura.md`.

- risparmio C su costUsd (metrics-v3): 2.2%, IC95 [-6.3%, 9.9%], p95 ratio 1.03
- risparmio C su modelEquivalent (mediane): 6.4%
- decisione C (metrics-v3): restare opt-in

L'accuratezza e 93.3% in entrambe le varianti. Per caso (mediane di costUsd, A -> C): R3 0.0939 -> 0.0857 e R5 0.1118 -> 0.0873 costano meno in C; R2 0.0852 -> 0.0855 e pari; R1 0.1642 -> 0.1683 e R4 0.0993 -> 0.1108 costano di piu. R5, scelto come controllo non conveniente per la PTC, ha dato il miglior risultato, contro l'attesa. L'IC95 comprende lo zero: la differenza complessiva non e distinguibile dal rumore. Limiti: 3 repliche per caso, 5 casi da un solo repository, differenze per caso mediane di 3 valori. La suite e diversa dalla rimisura sintetica (-10.6% su costUsd, "correggere e ripetere"): confronto solo qualitativo, numeri non sommati.

### Adozione e banco equo

Misura del 2026-12-22 (claude-sonnet-5-5) su R1-R8, varianti A e C, in due profili: lettura (senza shell, 5 ripetizioni, 80 righe) e bash (Bash libero, 3 ripetizioni, 48 righe). Dettaglio in `.icm/ptc-adoption/04_misura/output/ptc-adoption-001/misura.md`.

Profilo lettura:

- profilo: lettura, reps 5, warm-up scartati 2
- risparmio C su costUsd (metrics-v3): 28.4%, IC95 [6.2%, 48.2%], p95 ratio 0.81
- risparmio C su modelEquivalent (mediane): 8.5%
- decisione C (metrics-v3): abilitare in prova la famiglia

Profilo bash:

- profilo: bash, reps 3, warm-up scartati 2
- risparmio C su costUsd (metrics-v3): -2.4%, IC95 [-17.8%, 9.9%], p95 ratio 1.11
- risparmio C su modelEquivalent (mediane): 0.6%
- decisione C (metrics-v3): correggere e ripetere

Senza shell la PTC risparmia sul costo per risposta corretta, ma il 28.4% dipende in gran parte dall'accuratezza (A 72.5%, C 92.5%): il costo medio per sessione (costo per successo x accuratezza) è circa A 0.0595 e C 0.0543 USD, cioè circa -9%, e il resto viene dalle risposte corrette in più. Con Bash libero non c'è vantaggio (A 100.0%, C 95.8%). Limiti: 5 e 3 ripetizioni, un solo modello e un solo repository, R8 controllo negativo, intervallo largo. La regola d'uso in CLAUDE.md ne segue l'esito: PTC solo nel caso lettura e solo per icm_summary, file_stats e multi_grep.

#### Correzione di R4

Misura del run `ptc-headers-match` (profilo lettura, 3 ripetizioni, casi R1, R3, R4, R5, R8; dettaglio in `.icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/misura.md`):

- R1 mediana costUsd: A 0.0875, C 0.0383
- R3 mediana costUsd: A 0.0434, C 0.0379
- R4 mediana costUsd: A 0.0552, C 0.0731
- R5 mediana costUsd: A 0.0621, C 0.0389
- R8 mediana costUsd: A 0.0379, C 0.0381
- decisione C (metrics-v3): abilitare in prova la famiglia
- risparmio C su costUsd (metrics-v3): 36.1%, IC95 [8.0%, 60.7%], p95 ratio 0.82
- risparmio C su modelEquivalent (mediane): 22.6%

Il costo medio per sessione è A 0.0553 e C 0.0442 USD, circa -20%. R4 non è confermato: prima A 0.0543 e C 0.0724, dopo A 0.0552 e C 0.0731. In 2 sessioni su 3 la variante C ha chiamato `file_headers` con `lines` 20 e senza `match` (17 KB), nella terza ha usato Grep; `match` non è mai stato usato, mentre nel prototipo lo era 3 volte su 3. Per questo `file_headers` non è più promossa: per pochi campi iniziali di molti file si usa Grep; la ricetta e `match` restano disponibili. Limiti: 3 ripetizioni, un modello, un repository, casi scelti anche dopo aver visto i risultati.

#### Conferma dopo la rimozione

Misura del run `ptc-headers-match` dopo aver tolto `file_headers` dal preambolo di `ptc_run` (profilo lettura, 3 ripetizioni, casi R3, R4, R8; dettaglio in `.icm/ptc-headers-match/03_rimozione/output/ptc-headers-match-001/conferma.md`). Il run si è fermato per budget a 17 righe su 18 (0.8767 USD, tetto 0.85): manca una sessione C di R8.

- R3 mediana costUsd: A 0.0426, C 0.0379
- R4 mediana costUsd: A 0.0533, C 0.0589
- R8 mediana costUsd: A 0.0379, C 0.0381
- decisione C (metrics-v3): restare opt-in
- risparmio C su costUsd (metrics-v3): -1.3%, IC95 [-12.8%, 8.3%], p95 ratio 1.09
- risparmio C su modelEquivalent (mediane): 4.1%
- R4 C con file_headers: 0/3

Nelle 3 sessioni C di R4 nessuna ricetta è stata usata, quindi la risposta da 17 KB non si ripete. La mediana R4 di C scende da 0.0731 a 0.0589 (A 0.0533): resta circa il 10% sopra A, ma senza quel costo. R3 conferma il vantaggio (A 0.0426, C 0.0379). L'esito complessivo di questi tre casi (-1.3%) non contraddice la regola d'uso: due casi su tre (R4 e R8) sono quelli in cui la PTC non serve. Limiti: 3 ripetizioni, un modello, un repository, una sessione C di R8 non eseguita per il tetto di budget.

## Conclusione

breakEven: nessuno

- La PTC fa risparmiare token reali end-to-end in una sessione vera? No, nei compiti misurati. La mediana ON e superiore alla OFF a ogni k e il `costPerCorrect` ON e superiore al OFF, con accuratezza ON minore o uguale a OFF.
- Funziona con l'abbonamento Claude? Si: e un server MCP locale e non richiede API a pagamento.
- Perche da 1 a 4 letture convenga la chiamata iterata? Non conviene: lo schema e trascurabile nel caso banale, ma ToolSearch e gli errori di grammatica del piano superano il risparmio di letture gia nelle righe k1, k3 e k5.
- La soglia delle 5 letture e giustificata? No: la misura non mostra alcun punto di pareggio fino a k=50, quindi la soglia va rivista.
- La PTC di default e giustificata? Non da questi dati: nessun risparmio, accuratezza non migliore e nessun run solo PTC, a fronte di un'adozione alta.

La regola attuale è più mirata di questa conclusione (PTC solo per icm_summary, file_stats e multi_grep in agent senza Bash): vedi la sezione "Conferma dopo la rimozione".

Nota: dal run `ptc-solo-conveniente` la regola è imposta dal codice. Le suite del banco che usano altre ricette o piani liberi non sono più ripetibili via MCP con il kit attuale (serve una revisione precedente, ad esempio a5e3d1c). La variante C di live-v3 resta misurabile per le tre ricette, perché il banco toglie il blocco dal solo progetto temporaneo.

Prossimi passi suggeriti: correggere esempi e grammatica della skill `ptc-locale` (3 errori su 5 chiamate nella sonda), rivedere la soglia delle 5 letture, ripetere con compiti di aggregazione piu pesanti.
