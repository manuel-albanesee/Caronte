# 03_decisioni - le 12 decisioni, README e misura di taratura

Run `registro-decisioni-001`. Base `13a45ed`. Percorsi e comandi dalla root. Precondizione: 02_ricerca valida. Disegno in `.icm/registro-decisioni/input/decisione.md`: leggi i punti 6 (tabella), 7 (misura), 8 (caso 26), 9 (testo del README) e 10. Leggi l'handoff `.icm/registro-decisioni/02_ricerca/output/registro-decisioni-001/handoff.md`. Non leggere `.icm/registro-decisioni/input/da-parte.md` e non riportarne il contenuto: il verify fallisce se una richiesta da parte compare nei test o nel modulo. Budget: 12 turni.

## Obiettivo

Generare i 12 file di `docs/decisioni/` dalla tabella del punto 6, scrivere `docs/decisioni/README.md` col testo esatto e `tests/decision-files.test.cjs` col caso 26 e la misura del punto 7.

## Scelte confermate

- I file si generano con uno script usa e getta in una cartella temporanea fuori dal repository, poi cancellato; non entra nei file della fase.
- Ogni file: front matter con i campi comuni del punto 6, `validTo:` e `supersedes:` vuoti, `## Decisione`, `## Motivo (<etichetta>)` col testo senza l'etichetta, `## Conseguenze`, testi identici alla tabella. Nessun nome di persona.
- `README.md` identico byte per byte al primo blocco `text` del punto 9, con LF.
- Misura in `tests/decision-files.test.cjs`: le 10 richieste e le 4 estranee scritte alla lettera; 10 su 10 tra i risultati (limite 5), 4 su 4 estranee con uscita 1, il primo posto (almeno 8 su 10) riportato con `t.diagnostic` e non asserito. Nessun controllo di posizioni, conteggi o punteggi.
- Se la misura non passa si tarano solo sinonimi e costanti del modulo, mai la logica.

## Chi scrive cosa

- Il worker (implementazione-sonnet) scrive solo i 13 file di `docs/decisioni/`, `tests/decision-files.test.cjs`, eventualmente sinonimi e costanti in `tools/ptc-local/decision-search.cjs`, e l'handoff `.icm/registro-decisioni/03_decisioni/output/registro-decisioni-001/handoff.md` con Keep a Log, riga Dryer ed elenco delle tarature (o «nessuna»).
- L'orchestratore scrive `output/quality.json`, `output/review.json` e la ricevuta, rilancia crapper e mutator ed esegue `check`.
- `tests/decision-search.test.cjs` resta invariato; vietati i file «Non toccati» del punto 1.

## File esatti

- Nuovi: i 12 nomi del punto 6 e `README.md` in `docs/decisioni/`, `tests/decision-files.test.cjs`.
- Modificabile solo per la taratura: `tools/ptc-local/decision-search.cjs`.
- Test mirati: `node --test tests/decision-files.test.cjs tests/decision-search.test.cjs`.

## Criteri di accettazione

1. `docs/decisioni/` contiene esattamente i 12 file e `README.md`; `--check` sui file reali esce con 0 e almeno 12 file.
2. Le 10 richieste di taratura trovano la decisione attesa; le 4 estranee escono con 1.
3. Se il modulo cambia: CRAP < 10 e mutator `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" mutator --test-command "node --test tests/decision-files.test.cjs tests/decision-search.test.cjs" tools/ptc-local/decision-search.cjs`.
4. Il verify confronta ogni file con la riga del punto 6, il README col punto 9, la presenza letterale delle richieste in `tests/decision-files.test.cjs`, l'assenza delle richieste da parte, la misura reale, i test mirati e la ricevuta.

## Casi limite

- Le date dell'id (`dec-20261226-...`) coincidono con `validFrom: 2026-12-26`.
- Una taratura del modulo cambia un output già verificato da 01 e 02: segnalalo nell'handoff, l'orchestratore rivaluta con `status`.
- Testi con virgolette «» e apostrofi copiati senza normalizzare.

## Criterio di arresto

Ti fermi quando la misura passa e l'handoff è scritto. Se serve cambiare la logica di punteggio, restituisci BLOCCATO con le richieste che falliscono e i risultati ottenuti.
