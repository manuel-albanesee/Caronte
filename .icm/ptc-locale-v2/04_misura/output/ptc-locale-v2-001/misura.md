# Misura del runner della PTC locale, v2

Commit misurato: `039e3fa`. Misura eseguita dall'orchestratore in un solo passaggio, nella propria sessione Claude Code, dal transcript `355bbe26-bae0-5fb2-84c3-0a128231c1b3.jsonl`. Ogni compito è stato eseguito in modalità runner e in modalità diretta, in messaggi separati.

Definizioni:
- Byte: JSON dell'input del tool più il contenuto del risultato, letti dal transcript.
- Token fatturati: il `cost` del gruppo `tool_use` restituito da `node tools/ptc-local/token-usage.cjs <transcript> --tool-use <id>`, sommato sui gruppi della modalità.
- Letture budget: quelle contate da `policy.cjs`. Contano Read e Grep, 1 ciascuno. Bash non conta, tranne il runner, che con la regola v2 vale 1 per invocazione. Glob non conta.
- Chiamate interne: dal log `calls.jsonl` del runner. Per la modalità diretta è il numero di chiamate ai tool.

## Risultati

| Compito | Modalità | Byte | Token fatturati | Letture budget | Chiamate interne |
|---|---|---|---|---|---|
| 1 | runner | 1963 | 749 | 1 | 13 |
| 1 | diretta | 2345 | 1073 | 12 | 13 |
| 2 | runner | 975 | 231 | 1 | 1 |
| 2 | diretta | 2694 | 1559 | 1 | 1 |
| 3 | runner | 1143 | 368 | 1 | 2 |
| 3 | diretta | 4861 | 2153 | 0 | 2 |
| C | runner | 385 | 67 | 1 | 1 |
| C | diretta | 88 | 153 | 1 | 1 |

Equivalenti diretti:
- Compito 1: 1 Glob più 12 Read con limit 1, in 2 gruppi con costi 325 e 748.
- Compito 2: 1 Grep in modalità count, 63 file.
- Compito 3: 2 Bash `icm.cjs status`, che non contano nel budget.
- Controllo C: 1 Read di 1 riga di `GUIDA.md`.

Hash dell'output del runner:
- Compito 1 `ba7fecc82ec25bc3` e compito 2 `266c2a44287a2dc7`, identici alla v1, quindi stesso output.
- Compito 3 `7f2895b6b38a8d03` (in v1 `6f780316fb3ca6a0`): piano diverso, senza filtro, e lo stato dei run è cambiato.
- Controllo C `cc1762e36534562c`, prima riga di `GUIDA.md` (in v1 `feb20ef2aaf8d3c7`: il file di controllo era diverso).

Piano del compito 3 (v2): `values` con i due manifest, poi `each` con `icmStatus`. I compiti 1 e 2 usano gli stessi piani della v1. L'operazione `concat` non è servita: nessun compito ha due liste da unire, e il compito 1 è un solo fan-out.

## Confronto con la v1

Valori v1 (commit `ca45937`, byte misurati con lo script v1, metodo diverso), runner/diretta:

| Compito | Byte v1 runner/diretta | Chiamate v1 | Byte v2 runner/diretta | Chiamate v2 |
|---|---|---|---|---|
| 1 | 1774/2418 | 13 | 1963/2345 | 13 |
| 2 | 762/2404 | 1 | 975/2694 | 1 |
| 3 | 987/3969 | 24 | 1143/4861 | 2 |
| C | 304/128 | 1 | 385/88 | 1 |

Con la regola v1 le letture di budget costavano quanto le chiamate interne: il compito 3 costava 24 letture. Con la v2 costa 1 lettura e 2 chiamate, grazie a `values`, che permette un `each` su una lista letterale senza il glob di tutti i manifest. I byte v1 e v2 non sono confrontabili in senso stretto: la v1 è misurata con uno script, la v2 dal transcript.

## Soglia

La soglia resta il 20% sulla mediana dei compiti 1-3, runner contro diretta.
- Byte: riduzioni 16,3%, 63,8% e 76,5%; mediana 63,8%.
- Token fatturati: riduzioni 30,2%, 85,2% e 82,9%; mediana 82,9%.

Soglia superata con entrambi i criteri.

## Divergenza

Sul controllo C i due criteri divergono: i byte dicono che il runner peggiora (-337,5%), i token che migliora (+56,2%). Causa probabile: tra la Read diretta e la richiesta successiva il sistema ha iniettato un promemoria (reminder) che entra nel delta dei token. Lo stesso promemoria compare dopo le 12 Read del compito 1 diretto, il cui secondo gruppo (748) ne è gonfiato. Il costo per gruppo è quindi un limite superiore, sensibile al testo iniettato tra due richieste. Sui compiti 1-3 i due criteri concordano sull'esito (sopra soglia).

Asimmetria del budget, compito 3: la modalità diretta via Bash costa 0 letture, perché Bash non conta come lettura, mentre il runner ne costa 1. È un'asimmetria della policy.

## Decisione

Il runner resta per fan-out e aggregazioni (compiti 1-3). Per il lookup singolo non va usato (byte: 385 contro 88). I parametri restano confermati «per il momento» dall'utente, che si riserva di rivalutarli. La regola v2 dà 1 lettura al compito 3 runner, come richiesto dal contratto di fase.

## Limiti

- Una sola esecuzione per modalità.
- I token includono il rumore dei promemoria.
- Il costo di scrittura del piano non entra nel `cost` del gruppo, perché i token per scrivere il piano stanno nell'output del messaggio precedente.
- I byte della v2 sono misurati sul transcript, quelli della v1 con lo script.
- I piani li ha scritti l'orchestratore.
- `concat` non è stata esercitata da nessun compito.
