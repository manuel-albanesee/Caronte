# M08.02 — misure locali preparatorie

Base dopo merge F07 `ef1bc9b`; M08.01 non è presente e l'ingresso rimane pendente. Nessun progetto reale è stato attivato. Linux locale, Node riportato in `results.json`; Windows non eseguito. M08.02 non è chiusa.

## M08.02.01

`m00-replay.cjs` riprende la fixture M00 di `.icm/caronte-m00/03_divergenze/measure.cjs`, usa una directory temporanea, tre invocazioni di warm-up escluse e 30 misurate per gate e check. La fixture osserva scritture nello stato temporaneo: non è observe in sola lettura. Usa il medesimo metodo di conteggio spawn e write/rename della baseline. Comando:

```sh
HOME=/workspace/scratch/c50807a71934/dedicated-home node evidence/M08.02/m00-replay.cjs
```

Uscita `m00-replay.out`: gate n=30, 0 solve, p50 2,156 ms e p95 3,985 ms; check n=30, 0 solve, p50 8,930 ms e p95 14,703 ms. Non sono stati verificati tutti gli scenari M00 né altri sistemi.

Separatamente `measure.cjs` esegue su Z3 reale due query diagnostiche, tre warm-up e 30 processi per scenario: una soddisfacibile e una insoddisfacibile. Ogni misurazione comprende avvio di processo e solver; campioni e hash in `results.json`. Esse non eseguono il planner M00 e non costituiscono replay di richieste reali.

## M08.02.02

La baseline `evidence/M00.03.04/measure.json` riporta 20 iterazioni gate con 20 solve (p50 105,178 ms, p95 261,478 ms) e 20 check con 40 solve (p50 184,433 ms, p95 317,004 ms). La ripetizione attuale della fixture segnala zero solve in entrambi i percorsi: non si può attribuire la differenza di tempi a miglioramenti, né calcolare un delta p95 comparabile; occorre chiarire la diversa attivazione del planner e ripetere sullo stesso percorso. I campioni hanno inoltre numerosità e condizioni ambientali diverse.

Le query diagnostiche hanno avuto 30 solve per scenario e nessuna discordanza solver rispetto agli esiti attesi. Il conteggio `unexpectedObserveBlocks` riguarda soltanto la funzione pura compose, non blocchi errati del runtime. Avvii non ammessi e prenotazioni residue non sono osservati e sono `null`, non zero. Il conteggio delle scritture M00 riguarda chiamate a write/rename su file temporanei, non prenotazioni.

## M08.02.03

La composizione pura in modalità observe conserva la decisione storica per i due esempi. Con allow storico e deny formale si osserva divergenza: il gate formale avrebbe negato mentre observe conserva allow; l'esempio volutamente usa una richiesta oltre soglia, ma non prova che una richiesta reale fosse valida o invalida. Con allow/allow non c'è divergenza. I test `tests/formal-contracts.test.cjs` e `tests/m02-dispatch.test.cjs` danno 42 passati, 0 falliti, 0 saltati (`contracts-tests.log`). Non è stato eseguito un ciclo observe integrato, non sono state acquisite richieste rappresentative da un host e non è stata dimostrata l'assenza di tutti gli effetti collaterali.

## M08.02.04

Enforce, riavvio, gara e policy modificata sul progetto pilota non eseguiti. Il confine host protetto non è disponibile in questo ambiente; non è stato aggirato o simulato come prova. La soglia p95 +15% resta da valutare su misure comparabili e prima di estendere il rilascio. Non si può dichiarare zero violazioni degli invarianti o nessun caso obbligatorio saltato.

SHA-256:

```text
7f5030c8369e004cda5173128462294a127f4368dd5fb6ff592a88a56de20d9b  evidence/M08.02/measure.cjs
2e8ed032fbc5766f19dcbfd537b4d5d152b9116f2e2f3caf6b79be9258da192d  evidence/M08.02/results.json
06e1b849ac0b6874cfa53113edbe013977040e985cff53665831777f399a6c54  evidence/M08.02/m00-replay.cjs
4ce607f15bd5825bc924a629f083e89e673be839e20789fe933a048202f88d71  evidence/M08.02/m00-replay.out
35b5d6eff70d6bdcb416b8cfb3033106a75d0a68ab355fdc0bee4ea4e9347b95  evidence/M00.03.04/measure.json
1f08e55755b88c931699ac9cd0fcd8ad2aed14f70385edd7683ed59de66cc8e0  .claude/routing/formal/contracts.cjs
4c13bd5b2526453ba7f88ffd852bbaec80a8132638cbe60ed3463dbc98952711  /workspace/scratch/c50807a71934/formal-tools-dedicated/z3-4.13.3/bin/z3

```
