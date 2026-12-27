# Handoff 02_formato (requisiti-versione-001)

Dryer: 0 coppie toccate, 0 motivate, 172 non toccate, log 6f80c2f076f6

## Consegna

- Nuovo `.claude/routing/requirements.cjs`: `normalizeText`, `criterionDigest`, `parseRequirement`, `checkRequirement`, `statusOf`, `main` e CLI `status [file...]`. Nessuna dipendenza da `tools/`; lettore del front matter minimo nel modulo.
- Nuovo `tests/requirements.test.cjs`, nessuno skip, nessuna fixture su disco: file in cartelle temporanee (`fs.realpathSync.native`).
- Nessuna scrittura nel file di requisito; niente `accept` né `planRequirement` (fase 03).

## Criteri di accettazione

- Firme e righe esatte del contratto: verificate dai test mirati `tests/requirements.test.cjs`.
- Tabella di `statusOf` esaustiva (ritirato, mai accettato, digest uguale o diverso, revision accettata minore, uguale, maggiore, ultima accettazione dello stesso ID).
- Valori limite: testo di 300 e 301 caratteri, digest di 11, 12 e 13 caratteri, due accettazioni dello stesso ID in ordine.
- Codici d'uscita 0, 1 e 2, sia con `main` e io finto sia come processo.
- Restano all'orchestratore: suite completa, crapper, mutator, quality.json, ricevuta.

## Log di azioni e motivi

- Scelta: `io` di `main` è `{cwd, out(riga), err(riga)}` con default su process; motivo: test senza processi.
- Scelta: errori su stderr, righe di stato su stdout; l'errore di revision esce da `checkRequirement` (non duplicato tra stato e errori).
- Scelta: un criterio ritirato è sempre `ritirato`, anche con accettazione o digest diverso.
- Scelta: ordine degli errori di `checkRequirement`: parse, ID ripetuti, accettazioni orfane, revision; ID ripetuti e orfani una sola volta per ID.
- Scelta: file illeggibile dà `Errore: file illeggibile in <file>.` e codice 1; senza file e senza cartella o `.md` stampa `Nessun requisito trovato.` e dà 0.
- Scelta: con più file, intestazione `<file>:` prima delle righe di ciascuno; con uno solo nessuna intestazione.
- Scelta: percorsi mostrati con `/` (backslash convertiti); elenco predefinito ordinato per nome.
- Scelta: front matter: tutte e nove le chiavi richieste; vuote ammesse solo `validTo` e `supersedes`; `meta.revision` è NaN se mancante o non valida; front matter non chiuso conta come mancante.
- Scelta: BOM e CRLF normalizzati prima del parse; il testo del criterio resta grezzo (spazi finali compresi) e conta il digest normalizzato; i 300 caratteri sono misurati sulla riga grezza.
- Scelta: `parseRequirement` aggiunge anche `file` al risultato (serve a `checkRequirement`).
- Motivo Dryer: nessun codice duplicato rilevato nei file toccati; il valore reale lo scrive l'orchestratore.

## Mutanti equivalenti motivati
- 7f435666ec83, 76cbcc82356e (splitFrontMatter, `end + 1`): il corpo comincerebbe una o due righe prima, con la riga `---` o l'ultima chiave; prima di una sezione `## ` nessuna riga viene letta, quindi il risultato è identico.
