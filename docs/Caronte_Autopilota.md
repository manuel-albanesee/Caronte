# Autopilota ICM

## Scopo

L'autopilota porta avanti una catena ICM fase per fase, senza un prompt per ogni fase. Si attiva solo dopo la tua approvazione e si ferma da solo quando serve una decisione tua, quando un controllo fallisce o quando un limite è raggiunto.

Non sostituisce i controlli: ogni fase di codice si chiude solo con una ricevuta di qualità valida (vedi [Ricevuta di qualità](#ricevuta-di-qualità)).

## Come si approva

1. Dalla root del repository esegui:

   ```
   node .claude/routing/autopilot.cjs fingerprint <manifest>
   ```

2. Il comando stampa l'impronta, che comprende manifest, contratti, policy (`policy.json`, la configurazione formale) e limiti, la riga `verify wrapper (forma b): …` e, solo se tutto è valido e Git è pulito, la riga `autopilota approva <manifest> <impronta8>`.
3. Il coordinatore mostra la riga in chat. Se non hai un terminale, copiala e incollala come messaggio: deve essere l'unico contenuto del prompt.
4. Dopo l'approvazione lo stato è `pending` per 10 minuti. Al primo Stop successivo, l'autopilota controlla che l'ultimo prompt `human` sia proprio quello di approvazione (non contano né le notifiche né gli handback) e che l'impronta sia invariata. Solo allora diventa `on`.

Un altro prompt inviato prima dello Stop annulla l'approvazione. Un'approvazione scaduta va rifatta con `fingerprint`.

Il coordinatore non scrive mai la riga di approvazione al posto tuo.

## Stati e comandi

| Stato | Significato |
|---|---|
| `pending` | Approvazione registrata, in attesa del primo Stop. Scade dopo 10 minuti. |
| `on` | Autopilota attivo: continua con la fase successiva a ogni Stop. |
| `waiting` | Ci sono deleghe in background ancora aperte. |
| `paused` | Fermo. Serve una tua decisione o una ripresa. |
| `done` | Catena completata. |
| `off` | Spento: approvazione annullata, impronta cambiata, scadenza o stop. |

Comandi da scrivere come prompt:

- `autopilota approva <manifest> <impronta8>`: approva o riprende. Da `paused` si riprende con la stessa riga.
- `autopilota stato`: mostra lo stato corrente.
- `autopilota stop`: spegne l'autopilota.

Un prompt qualsiasi dell'utente mentre lo stato è `on` o `waiting` lo porta in `paused`. I messaggi che iniziano con `<task-notification>`, con `Another Claude session sent a message:` o con `<agent-message from="` non sono prompt umani e non cambiano lo stato.

## Limiti

- Continuazioni: al massimo 2 × numero di fasi + 2.
- Token: al massimo 3.000.000 contati dal solo transcript del coordinatore. I sotto-agent non entrano nel conteggio.
- Budget: ogni continuazione prenota una quota (predefinita 62500 token, `budgetLimitTokens / (budgetSlots × 2)`) prima di essere emessa e la salda allo Stop successivo con il consumo misurato; se la quota non è disponibile in modalità `reserve` va in `paused` con motivo `limite budget`. Uno `stop` durante la continuazione annulla la prenotazione.
- Stallo: se due Stop di seguito non fanno avanzare la fase, va in `paused`.
- Controllo fallito: al secondo fallimento della stessa fase va in `paused`.
- Scadenza: l'approvazione vale 24 ore.
- Git: l'approvazione richiede un repository pulito. Il controllo riguarda le modifiche ai file tracciati. Anche i file nuovi non tracciati e non ignorati bloccano l'approvazione e sono elencati per nome (al massimo cinque). Le ricevute ICM `.state-*` non contano. Un manifest, un contratto o una policy cambiati dopo l'approvazione portano a `off`.

## Robustezza dello stato

- Ogni scrittura dello stato è una transazione con un numero di revisione.
- Uno `stop` vince sempre su uno Stop in corso.
- Lo stesso evento Stop consegnato due volte produce una sola continuazione.
- Un transcript senza identificativi porta a `paused`.
- Uno stato salvato dalla versione 1 non vale più: serve una nuova conferma.
- Un errore interno porta a `paused`, mai a una continuazione.
- Se lo stato è occupato, non c'è nessuna continuazione e il comando va ripetuto.

## Cosa succede a fine turno

Ad ogni Stop l'autopilota esegue i controlli in quest'ordine:

1. controllo di fine turno (ha la precedenza: se blocca, l'autopilota non viene chiamato);
2. stato e conferma dell'approvazione `pending`;
3. validità: scadenza, impronta, transcript;
4. deleghe in background aperte;
5. catena completata;
6. fase che richiede una tua risposta: `paused` con la domanda;
7. tentativi falliti, stalli e limiti;
8. interruzione della continuazione;
9. altrimenti, continua con una fase.

Se il coordinatore ha modificato file senza delega, il controllo di fine turno riapre il turno una volta con il motivo.

## Ricevuta di qualità

Una fase di codice si chiude solo con una ricevuta valida nella sua cartella `<dir-fase>/output/`. Passi:

1. `node .claude/routing/quality-receipt.cjs review <dir-fase>` legge il diff dei file di codice della fase e registra `review.json`. Leggi il diff prima di proseguire.
2. `node tools/ub-quality/ub-quality.cjs --run --receipt <dir-fase> --test-command "node --test <test>" <file>` scrive `quality.json`. Se restano sopravvissuti del mutator, aggiungi test oppure rilancia `review` passando tutte le motivazioni `--equivalent <id>:<motivo>` (rilanciare `review` azzera quelle precedenti), poi rilancia ub-quality.
3. `node .claude/routing/quality-receipt.cjs check <dir-fase> --tests <test...>` verifica la ricevuta.

Il controllo richiede:

- CRAP sotto 10 sulle sole funzioni toccate, cioè la più interna che contiene la modifica. Per i file nuovi, su tutte le funzioni.
- Nessun mutante sopravvissuto e nessun sito non coperto nelle funzioni toccate, oppure motivazione esplicita.
- Hash dei file uguale a quello registrato, in modo che nessuna modifica successiva passi inosservata.
- I test indicati con `--tests` devono passare.

`coverage/lcov.info` viene generato dai test mirati e poi rimosso.

Forme valide del verify di una fase di codice nel manifest:

- (a) diretta: `node .claude/routing/quality-receipt.cjs check <dir> …`;
- (b) wrapper `node -e`: il testo richiama `quality-receipt.cjs` e `check` e cita la directory della fase, anche composta da costanti. Non cita la directory di un'altra fase.

La forma (b) è controllata solo come testo: il controllo non prova che il comando sia stato eseguito. La garanzia è questa: `fingerprint` e la conferma di approvazione mostrano all'utente la riga `verify wrapper (forma b): …`, e l'impronta congela il manifest, quindi una modifica dopo l'approvazione porta a `off`.

Se la ricevuta manca, fallisce o è obsoleta, il controllo resta aperto e la fase non si chiude.

## Rischi

- Un messaggio inviato mentre il turno è in corso può non essere registrato come prompt. Quindi `autopilota stop` può avere effetto solo a fine turno. Per fermare subito, usa Esc.
- Pressione di Esc: non verificata in una sessione reale. Il comportamento atteso è `paused` al prompt successivo.
- Blocchi Stop consecutivi: Claude Code potrebbe limitare quante volte di seguito un hook Stop riapre il turno. Questo limite non è verificato. Se la continuazione si interrompe, al primo evento utile l'autopilota va in `paused` con il messaggio «Claude Code ha interrotto la continuazione automatica», mai in `done`.
- `session_id` alla ripresa: se la sessione cambia, lo stato precedente non viene trovato e si parte da zero. Non verificato in una sessione reale.
- Prompt pianificati o di altre sessioni: si riconoscono solo i tre prefissi noti (`<task-notification>`, `Another Claude session sent a message:` e `<agent-message from="`) e l'origine registrata. Altre forme non hanno un marcatore verificato. Un prompt non umano riconosciuto non può confermare un'approvazione (va a `off`). Uno non riconosciuto mentre è `on` è trattato come tuo e porta a `paused`.
- Falsificazione: chi ha Bash può alterare transcript, file di stato e ricevute. La garanzia non copre questo caso.
- Forma (b) del verify: controllata solo come testo, non è prova di esecuzione.
- Hook Stop: catene lunghe possono superare i 30 secondi dell'hook. Il verify di una fase ha un timeout di 600 secondi. Un timeout non è un esito positivo e il controllo resta aperto. Il comportamento a timeout non è stato provato in una sessione reale.
- Hook e autopilota sono stati provati con eventi simulati e un processo figlio, non con una sessione Claude vera. Ogni comportamento dipendente dalla sessione reale è dichiarato come non verificato.
- Il conteggio dei token non include i sotto-agent.
