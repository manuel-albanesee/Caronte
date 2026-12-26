# 04_da_parte - controllo con richieste mai viste dalla taratura

Run `registro-decisioni-001`. Base `13a45ed`. Percorsi e comandi dalla root. Precondizione: 03_decisioni valida. Disegno in `.icm/registro-decisioni/input/decisione.md`: leggi i punti 7 (soglie e regola sulle richieste da parte), 8 (caso 27) e 10. Le richieste stanno in `.icm/registro-decisioni/input/da-parte.md`: 4 righe con un id `dec-` atteso e 2 con «uscita 1». Leggi l'handoff `.icm/registro-decisioni/03_decisioni/output/registro-decisioni-001/handoff.md`. Budget: 12 turni.

## Obiettivo

Misurare una sola volta la ricerca su richieste che la taratura non ha visto e fissare l'esito in `tests/decision-search-holdout.test.cjs`, senza ritoccare il modulo.

## Scelte confermate

- Worker diverso da quello della 03 (nuovo agente implementazione-sonnet, senza la sua cronologia).
- Ogni richiesta si esegue una volta con `node tools/ptc-local/decision-search.cjs --json "<richiesta>"`. Riuscita: per un id atteso uscita 0 e l'id tra i risultati (o la sua sostituta, se in futuro superata); per «uscita 1» uscita 1.
- Se una richiesta fallisce l'esito si registra e non si ritara: modulo, sinonimi, decisioni e test della 03 restano invariati.
- Il test contiene ogni richiesta e ogni id atteso alla lettera. Asserisce i casi riusciti; per quelli falliti, elencati nel test come esito registrato, non asserisce e riporta con `t.diagnostic` richiesta, atteso e ottenuto. Nessun controllo di posizioni, conteggi o punteggi.
- Uscite 2 o 3 non sono un esito da registrare ma un difetto: BLOCCATO.

## Chi scrive cosa

- Il worker scrive solo `tests/decision-search-holdout.test.cjs` e l'handoff `.icm/registro-decisioni/04_da_parte/output/registro-decisioni-001/handoff.md`, con la riga `Da parte: <a> su 4 trovate, <b> su 2 con uscita 1` (a e b dal comando reale), l'elenco delle richieste fallite con il testo della richiesta e il risultato ottenuto (o «nessuna»), Keep a Log e la riga `Dryer: non eseguito` seguita dal motivo (la fase produce solo un file di test, senza codice sorgente).
- Questa fase non ha ricevuta di qualità propria (niente `quality.json` né `review.json`): ub-quality scarta un solo file di test (crapper, mutator e dryer senza bersagli) e aggiungere il modulo, che non è output della fase, darebbe una ricevuta incoerente.
- Il modulo è già misurato dalla ricevuta della 03 (202 mutanti, 201 uccisi, 1 equivalente), che il verify ricontrolla e che fallisce se il modulo cambia.
- Le richieste fallite entrano nel CHANGELOG nella fase 05, non qui.

## File esatti

- Nuovo: `tests/decision-search-holdout.test.cjs`.
- Invariati: `tools/ptc-local/decision-search.cjs`, `tests/decision-search.test.cjs`, `tests/decision-files.test.cjs`, `docs/decisioni/`.
- Test mirato: `node --test tests/decision-search-holdout.test.cjs`.

## Criteri di accettazione

1. Il verify riesegue le 6 richieste, calcola a e b e pretende che coincidano con la riga `Da parte:` dell'handoff; ogni richiesta fallita deve comparire alla lettera nell'handoff.
2. `tests/decision-search-holdout.test.cjs` contiene richieste, id attesi e `t.diagnostic`, e passa insieme ai test della 03.
3. La ricevuta di qualità della 03 resta valida: prova che il modulo è invariato.
4. Nessuna via per saltare le asserzioni: se tutte le richieste riescono (a=4 e b=2) il test non contiene `skip`, `todo` né `FALLITE`; sono ammessi solo con a<4 o b<2, per registrare gli esiti falliti.

## Casi limite

- Tutte riuscite: la riga è `Da parte: 4 su 4 trovate, 2 su 2 con uscita 1` e l'elenco dice «nessuna»; `t.diagnostic` resta per il riepilogo.
- Esito instabile fra due esecuzioni: BLOCCATO, la ricerca deve essere deterministica.

## Criterio di arresto

Ti fermi dopo l'unica esecuzione, il test verde e l'handoff scritto. Non proporre e non applicare tarature.
