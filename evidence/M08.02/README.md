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

## Ripetizione appaiata e diagnosi

Ripetizione su Linux, commit storico `b8fb09a2f1cb87aec39f6ba3dd5837d8bf5f8432` estratto con `git archive` e candidato `919f78bab38fcfc5cf598c73ee771c31002d25c4`, stessa versione di Node, stesso solver Z3 4.13.3 verificato mediante manifest, stessa fixture temporanea e policy/catalogo copiati dal candidato. In realtà i due checkout sono eseguiti in processi Node distinti, sequenzialmente; non è una misura randomizzata o con isolamento del carico della macchina. Il solver è `/workspace/scratch/c50807a71934/formal-tools-dedicated`, configurato esplicitamente. Script e campioni grezzi: `paired.cjs`, `baseline-paired.json`, `candidate-paired.json`. Tre warm-up esclusi e 30 invocazioni misurate per categoria; p50 e p95 nearest-rank in millisecondi.

La fixture originale senza policy produce nello storico `FV_PLAN_SAT`; nel candidato `FV_PROFILE_CATALOG`, quindi nessuna chiamata a Z3. Copiando policy e agent ma lasciando assente la classe, il candidato risponde `FV_PROFILE_CLASS_REQUIRED`. In observe il gate conserva l'ammissione storica, ma registra la divergenza; lo zero solve non indica un'accelerazione. La fixture comune specifica classe `sviluppo` e profilo `implementazione-sonnet`.

| Operazione | Storico p50 / p95 | Candidato p50 / p95 | Solve storico / candidato |
| --- | --- | --- | --- |
| gate | 40,732 / 76,139 | 42,639 / 69,286 | 30 / 30 |
| check | 88,931 / 126,207 | 92,101 / 118,230 | 60 / 60 |

Le impronte di tutte le query SMT misurate coincidono tra le due versioni per ogni operazione, e tutte le risposte osservate del planner sono `FV_PLAN_SAT`; tutti i check sono `pass`, nessuna divergenza negli esiti di queste 60 invocazioni per versione. Questo non prova equivalenza generale: il gate corrente pubblica uno schedule, lo storico no. I tempi comprendono questo lavoro diverso, processi e scritture; campioni sequenziali piccoli non supportano una dichiarazione di risparmio o il superamento della soglia di rilascio.

La consultazione diagnostica `icm.consult` del candidato su progetto temporaneo con policy observe ha restituito `FV_PLAN_SAT` con un solve. Il confronto SHA-256 prima/dopo di tutti i file sotto la radice temporanea, inclusi i file di stato precedentemente creati, coincide. Questa è una prova circoscritta a una consultazione e allo snapshot del progetto, non una prova a livello syscall o su percorsi esterni. Le operazioni `gate` e `check` invece scrivono stato: non sono presentate come replay in sola lettura. Enforce host, carichi reali, riavvio e Windows restano non verificati; nessuna attivazione, Fase M08.02 aperta.
