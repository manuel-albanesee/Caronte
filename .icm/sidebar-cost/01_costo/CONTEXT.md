# 01_costo — costo in dollari per subagent

Obiettivo: ogni scheda agent mostra il costo stimato in USD, calcolato dai token gia' mostrati (`card.usage` = [input, output, cache read, cache write]) e dal modello dell'agent.

## Perche' una stima

Claude Code fornisce soltanto il costo di sessione (`projectTotals.usd`, gia' nel footer). Per subagent non esiste un costo riportato: va calcolato localmente con il listino. L'etichetta deve dire che e' una stima.

## Listino (USD per milione di token, fonte: skill claude-api, cache 2026-11-03)

| Modello (id normalizzato) | Input | Output |
| --- | --- | --- |
| fable-5-2, mythos-5-2 | 8 | 40 |
| fable-5-1, fable-5, mythos-5-1, mythos-5 | 10 | 50 |
| opus-5-5 | 4 | 20 |
| opus-5, opus-4-8, opus-4-7, opus-4-6 | 5 | 25 |
| sonnet-5-5, sonnet-5 | 2 | 10 |
| sonnet-4-6 | 3 | 15 |
| haiku-5-5 | 0,10 | 0,50 |
| haiku-4-5 | 1 | 5 |

Cache read: tariffe esplicite dal listino per tre modelli, 0,1 x input per tutti gli altri. Esplicite (USD per milione): opus-5-5 = 0,20; sonnet-5-5 = 0,10; fable-5-2 e mythos-5-2 = 0,20 (cioe' 0,05 x input per opus-5-5 e sonnet-5-5, 0,025 x input per fable-5-2). Cache write (TTL 5 minuti) = 1,25 x input per tutti. CORREZIONE: la prima versione di questo contratto usava 0,1 x input per ogni modello, ed era errata per i tre modelli sopra. `modelPrice` deve quindi contenere una terza colonna `cacheRead` (USD per milione) invece di derivarla dal rapporto. Alias senza versione dal frontmatter degli agent: `opus` = opus-5-5, `sonnet` = sonnet-5-5, `haiku` = haiku-5-5. Normalizzazione dell'id: togli il prefisso `claude-`, un suffisso data `-AAAAMMGG` e un suffisso `[1m]`. Modello non riconosciuto o assente: costo non disponibile, mai un valore inventato.

Semplificazioni accettate e da dichiarare nel commento sopra la tabella: nessuna tariffa maggiorata per prompt oltre 100K token su haiku-5-5, nessun fast mode, cache write sempre a 5 minuti.

## Decisioni

1. Tabella e funzione in `view.js`, senza nuovi file (il kit installa la cartella della skill a manifest fisso): `export const modelPrice = ...` e `export function agentCost(model, usage)` che ritorna USD (numero) oppure `null`. La funzione e' pura e testabile. Nessun arrotondamento interno.
2. `agentCards` aggiunge `cost` alla scheda, calcolato sul modello grezzo dell'agent (`agent.model`, prima di `label()` e della pulizia del prefisso) e su `usage`. Se `usage` manca: `null`.
3. Schede dallo storico: il costo deve sopravvivere al riavvio. Verifica in `register.js` come si salva la scheda (`saveRecord(... 'card' ...)`) e come si rilegge (`readHistory` in history.js, che non va modificato): se la scheda salvata include gia' tutti i campi di `agentCards`, `cost` si persiste da solo; altrimenti aggiungilo nel record salvato in `register.js`.
4. Formato: `$` + `Intl.NumberFormat('it-IT', {minimumFractionDigits: 2, maximumFractionDigits: 4})`, come il footer (`dollars`). Costo `null`: `$ —`.
5. Scheda compressa, attiva: nella riga dei token aggiungi il costo, `In x   Out y · $0,0123`. Se supera la larghezza il testo si tronca come oggi (`truncate-end`): metti il costo prima di cache e dopo Out, cosi' sopravvive al troncamento. Sotto 24 colonne resta una riga sola con il costo.
6. Scheda compressa, conclusa: la seconda riga diventa `In x   Out y · $0,0123 · profilo · task`.
7. Scheda espansa: una riga `Costo stim.  $0,0123` subito dopo le quattro righe dei token, in colore `warm` come il footer; se `null`, `Costo stim.  —`.
8. L'altezza delle schede compresse non cambia (nessuna riga in piu'), quindi la paginazione resta uguale. Le schede espanse crescono di una riga e la paginazione le misura gia' per altezza reale.
9. Il footer del progetto resta com'e': il totale riportato da Claude Code non e' la somma dei costi stimati dei subagent e non va mescolato.

## Fuori perimetro

`history.js`, `wordmark.js`, `ferryman.js`, la vista ASCII, i comandi `/caronte-panel`, il footer dei totali, GUIDA.md.

## Verifica

`node --test tests/panel.test.cjs`. Test da aggiungere: `agentCost` con valori calcolati a mano (per esempio sonnet-5-5 con 1.000.000 input + 1.000.000 output = 12; opus-5-5 con 1.000.000 di cache read = 0,40; haiku-5-5 con 1.000.000 di cache write = 0,125), alias `sonnet`, id con prefisso `claude-` e suffisso data, modello sconosciuto e assente = `null`; `agentCards` che espone `cost`; la riga dei token compressa e la riga `Costo stim.` espansa; `$ —` senza modello; il costo ricomparso dopo il ripristino dallo storico (stesso test `project history` gia' esistente, esteso). I test esistenti restano invariati salvo dove la nuova riga li rompe.

## Esito

Da compilare nell'handoff. Priorita' di scrittura: scrivi l'handoff presto con lo stato reale e aggiornalo alla fine; hai un numero limitato di turni.
