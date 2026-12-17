# Handoff 02_budget (worker) - REVIEW_ID 5a38621f-c23f-4b79-8aee-250bbd79bde5

## Test (tests/ptc-local-budget.test.cjs)
Helper nuovo: `many(n, calls = 0, at)` genera n record validi.

Nuovi (rossi con policy.cjs attuale):
- un record con calls 30 vale 1 lettura, non 30: nessun deny (atteso reads 3, oggi 32)
- in strict un solo record con calls 30 non supera 10
- tre record con calls 0, 1, 24 aggiungono 3 letture
- un record con calls 0 (piano fallito dopo l'avvio) costa 1 lettura
- in strict 12 invocazioni del runner superano 10 (rinominato da "30 chiamate interne"; oggi 12 record con calls 0 non pesano)

Nuovo, verde per costruzione (regressione): un record con at <= ptcSeenAt non conta.

Adattati (motivo: assumevano costo = calls; ora ogni record vale 1):
- deny oltre 25 in balanced; riga malformata con molti validi; azzeramento dopo Agent (parte "tornano a contare"); Bash runner a budget esaurito; Bash generico a budget esaurito; i quattro comandi ;, |, $(), cd; record con at nel futuro (parte finale): il record singolo {calls:30} diventa many(30) (30 record con calls 0).
- sotto soglia / nessun doppio conteggio: due record con calls 5/10 -> reads 1+2+1.
- riga malformata: record 3 e 4 -> 2 letture (1+2+1).
- Bash runner sotto budget e Bash accumula: un record -> +1.
Invariati: file assente, illeggibile, prima valutazione, reset nuovo turno, nativeFlow, agent_id, matcher.

## Esito
`node --test tests/ptc-local-budget.test.cjs`: 25 test, 8 pass, 17 fail. Rossi per il motivo giusto: policy.cjs somma `calls` (record con calls 0 pesano 0, calls 30 pesa 30).
Rossi: 1,2,3,4,5,6,8,9,12,13,15,18,19,20,21,24,25. Verdi: at<=ptcSeenAt, file assente/illeggibile, prima valutazione, reset turno, nativeFlow, agent_id, matcher.

## Diff atteso in .claude/routing/policy.cjs (minimo)
In `pendingPtcCalls`: `calls += record.calls;` -> `calls += 1;` (opzionale rinomina in pendingPtcRuns con chiamante in coordinatorPre). `ptcRecord` invariato (calls intero >= 0 resta requisito di validità). Aggiornare il commento "ognuna costa una lettura" in "ogni invocazione".

## Log (Keep a Log)
- Changed: test v1 adattati alla regola 1 record = 1 lettura.
- Added: test per calls 30, tre record 0/1/24, calls 0, at <= ptcSeenAt, strict.
- Not done: policy.cjs non toccato; mutator e suite completa non eseguiti (orchestratore).

## Round 2: mutanti sopravvissuti in policy.cjs (18)
Test aggiunti (fine di tests/ptc-local-budget.test.cjs), tutti verdi con policy.cjs attuale. Verificato su copia di lavoro in scratchpad applicando a mano le mutazioni: tutte uccise tranne le equivalenti sotto.

Coperti (riga, mutazione -> test):
- 341 `<=`->`<`: "un record con at uguale a now è valido" (Date.now bloccato)
- 367 `||`->`&&`: "Grep con path esente (.claude/routing)..." (path vs file_path)
- 375 `>=`->`>`: "Bash del runner con reads == maxReads è negato..."
- 380 `??`->`||`: "NotebookEdit con file_path vuoto..."
- 388 `+`->`-`, `>`->`>=` (righe e file), `||`->`&&`: test edit su soglie esatte, file e righe
- 389 `+`->`-` (template e concatenazione), 390 `+`->`-`: messaggio completo asserito dal test sulle righe
- 398 `?.`->`.`: "policy senza nativeFlow..." (un crash lascerebbe reads e ptcSeenAt senza addebito)
- 398 `??`->`||`: "nativeFlow.windowMinutes 0..."
- 399 `<=`->`<`: "nativeFlow: a età pari alla finestra..." (Date.now bloccato)
- 409 `||`->`&&`: "Skill del modello: esce subito..."

Equivalenti (riga<TAB>funzione<TAB>mutazione<TAB>motivo):
341	ptcRecord	?. -> .	con r null (riga JSON `null`) `r.at` lancia TypeError, intercettato dal try/catch che restituisce null: stesso risultato di `r?.at` (test "riga JSON null" lo documenta).
375	coordinatorBash	?. -> .	senza tool_input il TypeError esce da coordinatorPre, ma coordinatorBash è l'ultima operazione e lo stato è già scritto; run() ingoia gli errori senza reason (fail open): esito null identico.
381	editTarget	?. -> .	target null (senza percorso): il TypeError sale a run(), che lo ingoia; coordinatorEdit avrebbe comunque restituito senza modificare lo stato. Esito osservabile identico.

## Esito
`node --test tests/ptc-local-budget.test.cjs`: 38 test, 38 pass, 0 fail (con policy.cjs implementato dall'orchestratore).

## Log (Keep a Log)
- Added: 13 test su soglie esatte, nativeFlow, Skill, Date.now bloccato, policy modificata per progetto di prova.
- Not done: mutator ufficiale non rilanciato da me; verifica manuale su copia, policy.cjs non toccato.

## Orchestratore
- policy.cjs implementato dall'orchestratore (file di controllo): pendingPtcCalls -> pendingPtcRuns, `runs += 1` per record, commenti aggiornati. Nessun altro cambiamento.
- Test del verify: verdi (vedi ricevuta ICM). Suite completa eseguita prima del commit.
- Mutator su policy.cjs (NODE_OPTIONS=--preserve-symlinks --preserve-symlinks-main, test ptc-local-budget + policy): funzioni del budget PTC al 100% tranne i 3 equivalenti motivati sopra (341, 375, 381, tutti `?.` -> `.`). Punteggio del file 56,7%: i sopravvissuti restanti sono in funzioni preesistenti fuori dal perimetro PTC.
- crapper: pendingPtcRuns 6,0, coordinatorPre 7,1, ptcRecord 7,0.
