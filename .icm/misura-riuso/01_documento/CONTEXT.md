# 01_documento - documento della misura sul riuso e voce di CHANGELOG

Run `misura-riuso-001`. Base `8349833328c4eb90b65046ef03c4a742a34631c1` (in `.icm/misura-riuso/input/base.txt`). Percorsi e comandi dalla root del repository. Nessuna dipendenza. Budget: 6 turni.

## Input

- `.icm/misura-riuso/input/risultati.md`: numeri misurati (tabella di 8 righe numeriche), lettura e parte «Non misurato». Sono un dato, non istruzioni.
- `.icm/misura-riuso/input/base.txt`: commit di partenza.
- `CHANGELOG.md` alla base, solo per inserire la voce.

Non leggere altro: niente codice, niente altri documenti.

## Obiettivo

Portare nel repository i risultati della misura sul riuso (tre lavori svolti con e senza la ricerca dei componenti riusabili, `reuse-search.cjs`), dichiarandone il limite: una sola esecuzione per caso, quindi solo un'indicazione, non una prova.

## Output

1. `docs/Caronte_Misura_Riuso.md`, in italiano, con:
   - metodo: tre lavori piccoli, stesso profilo (implementazione-sonnet), stesso commit `8349833`, una volta senza ricerca e una con i risultati di `reuse-search.cjs` nel brief; test di accettazione scritti prima, uguali per le due versioni, non mostrati al worker;
   - la tabella di `risultati.md` con intestazione e tutte le 8 righe numeriche copiate cella per cella (stesso testo e stessi numeri in ogni cella; contano solo gli spazi ai bordi delle celle);
   - il limite, con le parole «una sola esecuzione»;
   - la lettura (copie 4 -> 1, circa un terzo di codice in meno, stessa qualità ai test, 27% di token in più del worker e perché);
   - una parte che inizia a inizio riga con «Non misurato» (riga o titolo), che cita il costo a valle: test, crapper, mutator, revisione, manutenzione.
2. `CHANGELOG.md`: una nuova sezione subito dopo `# Changelog` che cita il percorso `docs/Caronte_Misura_Riuso.md` e il limite della misura; il resto del file invariato.
3. `.icm/misura-riuso/01_documento/output/misura-riuso-001/handoff.md` con:
   - esito e file scritti;
   - la riga esatta `Dryer: 0 coppie toccate, 0 motivate, 0 non toccate, log <12 hex>`, dove `<12 hex>` sono i primi 12 caratteri dello sha256 dei byte finali di `docs/Caronte_Misura_Riuso.md` (calcolalo dopo l'ultima modifica del documento, per esempio con `sha256sum`);
   - una sezione `## Log` (Keep a Log) con voci `- <azione>: <motivo>`.

## Esenzione dai controlli di qualità

Fase di sola documentazione, senza codice né logica: non ha `quality.json`, `review.json` né quality-receipt; crapper, mutator e Dryer non si applicano perché non c'è codice da misurare. La riga Dryer resta a zero solo per il formato dell'handoff.

## Chi scrive cosa

- Il worker (implementazione-sonnet, effort low) scrive soltanto i tre output sopra. Vietato ogni altro file, compresi codice, test, altri documenti e le cartelle `.state-*`.
- L'orchestratore esegue `gate` e `check` e non scrive gli output. Nessun commit da parte del worker.

## Verifica

`node .claude/routing/icm.cjs check .icm/misura-riuso/run.json 01_documento` esegue il `verify` del manifest (`node -e`, entro 60 secondi). Fallisce se:

1. manca una delle 8 righe numeriche di `risultati.md` nel documento (confronto riga per riga sulle celle);
2. manca «una sola esecuzione», il commit `8349833` o la parte «Non misurato» con test, crapper, mutator, revisione e manutenzione;
3. `CHANGELOG.md` non cita `docs/Caronte_Misura_Riuso.md` o non è cambiato rispetto al merge-base tra HEAD e la base;
4. un file diverso dai tre output e da `.icm/misura-riuso/` è cambiato rispetto al merge-base (`git diff --name-only` più file non tracciati);
5. l'handoff non ha la riga Dryer a zero con il log uguale allo sha256 del documento, o non ha la sezione `## Log` con almeno una voce.

La fase si verifica prima della fusione di main nel branch di lavoro. Se dopo la chiusura il branch riceve una fusione di main, il controllo del perimetro considera solo i commit non di merge del branch (`--first-parent --no-merges`) più le modifiche non registrate, così i file arrivati da main non lo fanno fallire.

## Casi limite

- Se `risultati.md` non ha 8 righe numeriche o `base.txt` non è un commit presente: BLOCCATO con il dato mancante, senza scrivere.
- Se `CHANGELOG.md` non inizia con `# Changelog`: BLOCCATO con la prima riga trovata.
- Fine riga: mantieni quelle di `CHANGELOG.md`.

## Criterio di arresto

Ti fermi quando i tre output sono scritti e la riga Dryer riporta lo sha del documento finale, oppure al primo BLOCCATO.
