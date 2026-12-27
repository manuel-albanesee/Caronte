# Decisione (Opus): scelta di riuso scritta nelle deleghe di scrittura

Il metadato `RIUSO:` va in INPUT ed è obbligatorio solo nelle deleghe di scrittura. Se manca o è malformato la delega è negata. Il contenuto non obbliga mai a riusare. L'hook non avvia mai la ricerca: controlla forma, esistenza del file e, se indicato, il simbolo.

## Forma
- `RIUSO: <percorso>[#<simbolo>][, <percorso>[#<simbolo>]]...` da 1 a 3 componenti; percorso relativo alla radice, senza spazi, `#`, virgole; qualsiasi linguaggio; simbolo `[A-Za-z_$][\w$.]*`.
- `RIUSO: nessuno: <motivo>`; `nessuno` anche maiuscolo, due punti facoltativi, motivo di almeno 3 parole.
- Vale quando `writeContext` dà `write === true` (CAPABILITY: write o REVIEW_ID), LAVORO_LEGGERO compreso. Esenti: sola lettura, architetto-icm (CAPABILITY: icm), brief che `skipsBrief` salta già.
- Correzioni meccaniche, test e documenti: basta `RIUSO: nessuno: nessuna funzione nuova`.

## Regole e messaggi esatti (tutti con reason `brief_invalid`)
- R1 assente o vuoto: `Una delega di scrittura richiede RIUSO: <percorso>#<simbolo> oppure RIUSO: nessuno: <motivo>.` + suggerimento
- R2 ripetuto: `Metadato duplicato: RIUSO` (già di inputMetadata)
- R3 `RIUSO: nessuno richiede un motivo di almeno 3 parole.`
- R4 `RIUSO non valido: <testo>. Usa <percorso>#<simbolo>, percorsi relativi separati da virgola.`
- R5 `RIUSO accetta al massimo 3 componenti.`
- R6 `RIUSO fuori dal progetto: <file>.` (assoluto o fuori dalla radice; su Windows anche `C:\` e `\`)
- R7 `RIUSO indica un file inesistente: <file>.`
- R8 `RIUSO: simbolo <simbolo> non trovato in <file>.` (parola intera nel testo)
- Suggerimento, solo nel diniego: se esiste tools/ptc-local/reuse-search.cjs nella radice ` Cerca prima con: node tools/ptc-local/reuse-search.cjs "<obiettivo>".`, altrimenti ` Cita un componente del progetto oppure il motivo per cui nessuno va bene.`

Non si controlla: se il riuso è opportuno, se il worker riusa davvero, se la ricerca è stata fatta, se il motivo è vero, se il simbolo è una definizione.

## Funzioni (in .claude/hooks/validate-agent-brief.cjs, complessità <= 8)
- `reuseHint(root)`; `parseReuseRef(text) -> {file, symbol|null}`; `parseReuse(value) -> {scelta:'nessuno', motivo} | {scelta:'riuso', refs}`; `insideRoot(root, file)`; `checkReuseRef(ref, root, readFile = fs.readFileSync)`; `escapeRegExp(text)` (riusare un helper equivalente se esiste); `checkReuse(meta, write, root, readFile) -> null | {scelta, componenti} | {scelta, motivo}`.
- `'RIUSO'` nelle chiavi predefinite di `inputMetadata`. In `validate`: `checkReuse` subito dopo `writeContext`, prima di `checkRouting`. Funzioni esportate per i test.

## Registrazione per la misura
Valore: `{ scelta: 'riuso', componenti: ['src/a.js#parseArgs'] }` oppure `{ scelta: 'nessuno', motivo }`. `authorize` riceve `admission` come funzione che restituisce effetti e NON conserva campi in più: l'architetto sceglie il luogo più semplice già usato per la singola delega (cartella dello stato accanto a plan.json, oppure telemetria se il suo schema lo ammette), senza cambiare delivery.cjs se evitabile, solo dopo che authorize è riuscita; un errore di registrazione non nega la delega.

## Test (radice temporanea, `src/a.js` con `function parseArgs() {}`, `tools/x.py` con `def load():`)
T1 scrittura leggera senza RIUSO, radice senza strumento: R1 + suggerimento «Cita»; T2 con strumento: suggerimento «Cerca prima»; T3 `RIUSO:` vuoto: R1; T4 solo dentro un blocco di codice: R1; T5 sola lettura senza RIUSO: ammessa, checkReuse null; T6 due righe: R2; T7 `nessuno`: R3; T8 `nessuno: troppo breve`: R3; T9 `NESSUNO: nessuna funzione nuova`: ammessa; T10 `src/a.js#`: R4; T11 `#parseArgs`: R4; T12 quattro componenti: R5; T13 tre: ammessa; T14 `../fuori.js`: R6; T15 `/etc/hosts`: R6; T16 `src/manca.js`: R7; T17 `src/a.js#parse`: R8; T18 `src/a.js#parseArgs`: ammessa; T19 `src/a.js`: componenti ['src/a.js']; T20 `tools/x.py#load`: ammessa; T21 registrazione di T18 con piano valido; T22 reuse-search.cjs che creerebbe un marcatore: mai creato. Più `insideRoot('/r','a/../b.js')` vero.
Gli altri test che validano deleghe di scrittura (architect-profile, attempts-hook, policy, routing, web-rule) ricevono il campo nelle fixture, senza togliere controlli.

## Documenti
- Nuova decisione `docs/decisioni/riuso-scelta-scritta-nella-delega.md` con `supersedes` dell'id della vecchia; la vecchia diventa `superata` con `validTo`, come dice il README. Decisione: ogni delega di scrittura dichiara RIUSO; il validatore controlla solo forma, file e simbolo; non valuta la scelta; `nessuno: <motivo>` è sempre accettato. Conseguenza: se diventa un rito vuoto si passa all'avviso con una nuova decisione. L'utente si cita «manuel» in minuscolo o «l'utente».
- CONSEGNA.md (Metadati del brief), CLAUDE.md (RIUSO nell'elenco dei metadati), GUIDA.md una riga, CHANGELOG.md, previous-files.json, .claude/skills/procedure/references/feature.md (la ricerca già citata porta a RIUSO), modelli di brief nelle skill se elencano i metadati.
- docs/confronto-formale.md: «Scelta di riuso nella delega: controllo sintattico senza stato né concorrenza. Bastano i test di esempio; un modello formale non aggiunge garanzie.»

## Fasi
01_codice (hook e test, rosso poi verde, ricevuta di qualità con crapper e mutator sul solo hook) e 02_documenti (decisione, documenti; esente da mutator perché senza logica; ricontrolla la ricevuta della 01).
Rischio principale: motivi di rito, soprattutto nei progetti non JavaScript.
