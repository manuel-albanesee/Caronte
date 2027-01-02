# F05.04 — esperimento Dafny, rinvio

Base `3fb7e479`, worktree separato. F05.03.04 è prerequisito ancora pendente: questa è preparazione, non completamento della fase. Il kit non acquisisce una dipendenza Dafny o .NET.

## F05.04.01 — trascrizione parziale

`Reserve.dfy` descrive solo una nuova prenotazione con `enforce = true` su quattro interi non negativi e una sospensione booleana. Le precondizioni, i risultati per ammissione e diniego, il frame vuoto (`modifies {}`) e la terminazione (`decreases 0`, senza cicli o ricorsione) sono espliciti. La funzione è un'astrazione scalare e non modella record, identità, retry, conflitti, observe, validazione dei tipi JS o overflow degli interi esatti.

## F05.04.02 — corretta e mutante, verifica rinviata

`ReserveMutant.dfy` conserva il contratto e sottrae uno nell'unico ramo ammesso. Ad esempio, con consumo e riserva zero, limite uno e quota uno, il ramo mutante restituisce zero mentre il contratto richiede uno; questo è un esempio aritmetico, non un controesempio prodotto dal verifier. Nessun `assume` o assioma libero è inserito. Il  controllo `command -v dafny` e `command -v dotnet` non ha trovato eseguibili nel PATH. Non sono state eseguite compilazione, verifica o misure Dafny; sintassi e contratto stessi attendono il controllo reale. Con una versione Dafny nota e installata, eseguire separatamente `dafny verify Reserve.dfy` e `dafny verify ReserveMutant.dfy` nella directory di questo file, registrando versione, comandi, exit code e output: la corretta deve essere verificata e il mutante deve fallire per la postcondizione, non per errore di sintassi o ambiente.

## F05.04.03 — confronto e percorso

Lean `Caronte/Budget.lean:reserve` include anche record, idempotenza, conflitto e modalità observe; `inv_reserve` e `admit_bound` dichiarano proprietà sul modello più ampio. Il codice JS `.claude/routing/formal/budget.cjs:reserve` usa digest e record, limiti su numeri esatti e gestione dello stato. Il caso Dafny corrisponde solamente al ramo di nuova richiesta enforce, con sospensione e quota validata. Le rappresentazioni e la semantica dei record vanno mappate esplicitamente prima di qualunque confronto più ampio; nessuna prova della copia viene trasferita al codice di produzione.

Il test `node --test tests/budget-lean.test.cjs` confronta il codice JS con i vettori registrati del modello Lean e verifica anche il checker con un Lean simulato: 7 passati, 0 falliti, 0 saltati (`js-tests.log`), Node v24.24.0. Non è una verifica Dafny né un'esecuzione Lean reale. Sforzo misurato, durata di verifica, diagnostica e confronto quantitativo non disponibili: sarebbe arbitrario inventarli. Per confrontarli occorre fissare versioni e hardware, riportare comandi ripetibili, tempi, esiti, messaggi e differenze del perimetro, inclusa la traduzione dei record e dei rami mancanti.

## F05.04.04 — decisione

Rinvio dell'adozione: strumenti non disponibili e campione troppo ridotto per giudicare valore o costo rispetto a Lean già presente. Riprendere dopo F05.03.04, con verificatore reale, esecuzione dei due file e confronto documentato sopra. Il criterio consente un rinvio documentato, ma il prerequisito resta pendente e questa ricevuta non certifica la microfase integrata.

## SHA-256

```text
42070b957705310ab76a8c6608f86600f1310ca5044654c93a30889adc1fd677  formal/experiments/dafny/Reserve.dfy
9e721cdb2901adffd732e9d12365322a5998ea18021b9f02f16732276afad398  formal/experiments/dafny/ReserveMutant.dfy
8dba7e321974fd2bc69e1f972cf67531b20cc525f361de283e45dbebdef8735b  formal/lean/Caronte/Budget.lean
3b9d61a2d1a64c40c078fa25c5f7726ef845e90090c50af18a7aa50f5588fcc6  .claude/routing/formal/budget.cjs
40a8b0d95ce8e63dba9767f5b29c657040fb1e971d46caeeb50dec2687aaa1b3  tests/budget-lean.test.cjs
7285491b59974f5a47e5c1b479b82e5418f8b3c226870f63cc9d7e658d4fe145  formal/lean/vectors.json

```
