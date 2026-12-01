# 01_docs — documentazione della sidebar

Obiettivo: allineare la documentazione al comportamento reale della sidebar (nei file `view.js` e `register.js`, fonti di verita') e aggiungere gli hash delle versioni precedenti dei file del pannello al manifest di aggiornamento.

## Comportamento da documentare (verificato dai file e dai test)

Layout e scheda:
- Il pannello ha tre aree: logo in alto, schede al centro, totali in basso (20% del footer). Con almeno una delega attiva il logo si riduce a una riga con CARONTE e il link GitHub (a 2 righe se l'altezza e' >= 12), e lo spazio va alle schede. Senza deleghe attive resta il logo grande (20%).
- Intestazione `SUBAGENT n/m attivi` (con `· pag a/b` quando c'e' paginazione).
- **Raggruppamento per giorno**: le schede sono divise per giorno di esecuzione (data locale dell'avvio, con ripiego sulla data di registrazione) con una riga `Oggi · N`, `Ieri · N` o `lun 01/12/2026 · N`, dal giorno piu' recente. Le attive restano fisse in cima. Le concluse si paginano a schede intere e l'intestazione del giorno si ripete in cima alla pagina che lo continua. Sotto 12 righe di altezza non compaiono intestazioni.
- **Scheda compatta**: attiva = `▸ ● Attivo · profilo · modello`, task, attivita' corrente, barra di avanzamento, riga costo e token. Conclusa = due righe: `▸ ✓ profilo · task` (grigio chiaro; `×` e `■` in rosso per falliti e interrotti, senza la parola di stato) e `$costo · In x   Out y`.
- **Click per espandere**: l'intestazione di ogni scheda e' cliccabile. La scheda espansa mostra il task completo a capo, il modello, la data di avvio o di registrazione, tutte le operazioni, quattro righe di token (Input, Output, Cache read, Cache write), `Costo stim.` e la riga dei test. Lo stato di espansione si azzera a fine sessione.
- **Costo stimato per subagent**: Claude Code riporta solo il costo di sessione, quindi il costo di ogni scheda e' una stima calcolata dai token e dal modello con un listino interno (USD per milione di token, copia della tabella della skill `claude-api` aggiornata al 2026-11-03: input, output, cache read, cache write a 1,25x l'input con TTL di 5 minuti; per opus-5-5, sonnet-5-5 e fable-5-2 la cache read ha tariffe esplicite piu' basse, 0,2, 0,1 e 0,2 USD per milione). Riconosce gli id con prefisso `claude-`, suffisso data e `[1m]`, e gli alias `opus`, `sonnet`, `haiku`. Modello sconosciuto: `$ —`, mai un valore inventato. Semplificazioni: nessuna tariffa maggiorata per prompt oltre 100K token su haiku-5-5, nessun fast mode. E' una stima, non la fattura; il totale di sessione nel footer e' quello di Claude Code e non la somma delle stime. Il costo e i token si aggiornano mentre l'agent lavora (il pannello si ridisegna ogni 900 ms) e si ricalcolano anche per le schede salvate senza il campo costo.
- **Colori**: l'importo del costo e la barra di avanzamento sono arancioni; il conteggio token In/Out e' grigio `#7F929C`; la cache e' grigio chiaro; l'intestazione delle concluse e' grigio chiaro.
- **Barra di avanzamento**: ogni scheda attiva la mostra sempre. Percentuale vera solo quando c'e' un piano di consegna del kit (delega scrivibile con `REVIEW_ID`/run ICM: checkpoint piano, test mirato, revisione del diff); altrimenti la barra e' vuota con un trattino (`────────── —`), senza percentuali inventate. L'utente ha scelto di NON aggiungere una barra di attivita' per gli agent senza piano. In arancione in ogni stato, anche al 100%.
- Terminali stretti: sotto 24 colonne spariscono modello e cache; sotto 12 righe restano intestazione e schede attive.
- Il pannello carica il codice all'avvio della sessione: dopo un aggiornamento serve riaprire Claude Code o il pannello.

## Cosa modificare

1. `GUIDA.md`: aggiorna SOLO la sezione `## Pannello subagent in Claude Code` (circa righe 202-260). Sostituisci la descrizione del layout 20/60/20 e delle schede con quella sopra; mantieni quanto resta valido (storico locale in `.git/caronte-sidebar/`, comandi `/caronte-panel prev|next|ascii|left|right`, vista ASCII, disattivazione, il paragrafo sui checkpoint del piano) correggendo cio' che e' cambiato. Italiano, tono e struttura della guida. NON toccare altre parti del file: ci sono modifiche non committate dell'utente nella tabella delle soglie e del controllo di fine turno (circa righe 341-345): non vanno modificate ne' riformattate.
2. `README.md` (circa riga 24, elenco funzioni) e `TECHNICAL.md` (circa riga 54 e sezione `## The live subagent panel`, circa righe 140-149): inglese, breve; aggiungi costo stimato per subagent, raggruppamento per giorno, schede espandibili e barra di avanzamento dove la descrizione attuale e' piu' scarna. Non allungare piu' del necessario.
3. `previous-files.json`: nell'oggetto `sidebarHashes` aggiungi in coda alla lista di `.claude/skills/caronte-panel/hooks/view.js` l'hash `333aed045ab7a1776a8956dea9639cfec48e14fad542808b151561209330b2af` e alla lista di `.claude/skills/caronte-panel/hooks/register.js` l'hash `55b9185d6dee1055bd3b002d1a304f41f87f19a1b76f2993b3b3de1dcb0104b3` (sono gli SHA-256 delle versioni attualmente pubblicate, cosi' l'aggiornamento automatico le riconosce come versioni del kit e non come file personalizzati). Non toccare altro, in particolare l'oggetto `v26Hashes` aggiunto dall'utente e non committato. Mantieni il formato e l'indentazione esistenti, e i fine riga.

## Fuori perimetro

Codice, test, `CLAUDE.md`, `.caronte/`, qualunque altro file.

## Verifica

Il verificatore del run controlla che `previous-files.json` sia JSON valido con i due hash e che `GUIDA.md` contenga `oggi`, `ieri` e `costo stimato`. Rileggi inoltre i punti che hai cambiato contro i fatti sopra: nessuna affermazione non supportata (per esempio niente percentuale per gli agent senza piano, niente barra di attivita').

## Esito

Da compilare nell'handoff, con l'elenco dei punti modificati per file. Hai pochi turni: scrivi l'handoff appena le modifiche sono fatte.
