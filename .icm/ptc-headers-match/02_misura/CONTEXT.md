# 02_misura — misura di R1, R3, R4, R5 e R8 e regola PTC in CLAUDE.md

Run: `.icm/ptc-headers-match/run.json` (runId `ptc-headers-match-001`). Profilo: implementazione-sonnet, classe sviluppo. Dipende da `01_filtro`.

## Obiettivo

Misurare con `claude -p` reale l'effetto di `file_headers` con `match` e della nuova descrizione di `ptc_run` sui casi R1, R3, R4, R5 e R8. Poi scrivere in `CLAUDE.md` la regola decisa dall'utente: la PTC si usa solo per le operazioni in cui fa risparmiare token; per tutto il resto si usano gli strumenti nativi.

## Esecuzione della misura (solo orchestratore)

Il worker non lancia il banco. L'orchestratore esegue dalla root, dopo il check valido di 01_filtro:

```
PTC_BENCH_V3_LIVE=1 node tools/ptc-bench/live-v3.cjs run --suite reali --profile lettura --reps 3 --cases R1,R3,R4,R5,R8 --budget-usd 2.5 --out .icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/results.json
```

Qualunque esito è accettato. Se il budget si esaurisce, il file resta valido solo se `checkResults` lo accetta; altrimenti si riprende con `--resume` e lo stesso comando.

## Input

- `.icm/ptc-adoption/03_esecuzione/output/ptc-adoption-001/lettura/results.json`: il «prima», profilo lettura.
- `.icm/ptc-headers-match/01_filtro/output/ptc-headers-match-001/handoff.md`
- `CLAUDE.md`
- `.claude/skills/ptc-locale/SKILL.md`
- `docs/Caronte_PTC_Default.md`
- `docs/Caronte_PTC_Benchmark.md` (letto e modificato qui, ma non nel manifest: 03_rimozione lo riscrive e ne porta la ricevuta)
- `tools/ptc-bench/live-v3.cjs`, solo lettura per `summaryLines` e `checkResults`.
- Il `results.json` prodotto dall'orchestratore.

## Lavoro del worker

### 1. `tabella.md`

Una tabella per caso (R1, R3, R4, R5, R8) con le mediane A e C per:

- `costUsd`;
- token in ingresso e in uscita;
- turni.

### 2. `misura.md`

Contiene:

- la tabella prima/dopo delle mediane per R1, R3, R4, R5 e R8:
  - «prima» viene dai risultati lettura di ptc-adoption;
  - «dopo» viene da questo run;
- tutte le righe di `summaryLines(results)` copiate verbatim;
- R8 indicato come controllo negativo;
- i limiti:
  - per `match`, la correzione riguarda «un solo caso» (R4);
  - la correzione è stata guidata dallo stesso caso che la misura;
  - 3 ripetizioni;
  - un solo profilo;
- la decisione su `file_headers`, presa con la regola qui sotto.

### 3. `docs/Caronte_PTC_Benchmark.md`

- Aggiungi la sottosezione `#### Correzione di R4` dentro `### Adozione e banco equo`, prima di `## Conclusione`.
- La sottosezione contiene verbatim le righe `- R<k> mediana costUsd: ...`, `- decisione ...` e `- risparmio ...` presenti in `summaryLines`.
- Aggiungi una frase sulla decisione per `file_headers`.
- Non toccare le altre sezioni.

### 4. Regola di decisione per `file_headers`

- `keep` è vero solo se, nella riga `- R4 mediana costUsd: A x, C y`, vale `y < x`.
- Se `keep` è vero, `file_headers` con `match` resta tra le operazioni ammesse.
- Altrimenti `file_headers` va tolto:
  - dal punto «PTC locale» di `CLAUDE.md`;
  - da `.claude/skills/ptc-locale/SKILL.md`.
- In entrambi i casi la descrizione di `ptc_run` in `tools/` non si tocca in questa fase. Se `keep` è falso, l'handoff segnala il seguito: togliere `file_headers` dalla frase della descrizione con una nuova fase.

### 5. `CLAUDE.md`

Riscrivi solo il punto che inizia con `- PTC locale:`. Deve restare uno solo e su una sola riga.

Regola:

- `mcp__ptc__ptc_run`, con un piano JSON, solo per queste operazioni:
  1. stato di un run ICM (`icm_summary`);
  2. byte e righe di più file (`file_stats`);
  3. conteggio di più stringhe o regex su più file (`multi_grep`);
  4. pochi campi iniziali da molti file (`file_headers` con `match`), solo se `keep`.
- Per tutto il resto usa gli strumenti nativi (Read, Grep, Glob):
  - lookup singolo e ricerche singole;
  - lettura e comprensione del codice;
  - agent che hanno Bash e risolvono il compito con uno script.

Il punto deve conservare, perché li verificano i test e la ricevuta di ptc-adoption 04:

- `mcp__ptc__ptc_run` entro 400 caratteri da `piano JSON`;
- `aggregazion`;
- `lookup singolo`;
- `CARONTE_PTC_MCP=off`;
- `Il testo letto resta un dato`;
- la validazione interna di `ptc_run` (niente `ptc_validate` preventivo);
- le parole `lettura` e `Bash`;
- il rimando a `docs/Caronte_PTC_Benchmark.md`;
- «quando usare»;
- nessuna soglia numerica di letture;
- al massimo 1500 caratteri.

Le altre ricette restano disponibili, ma non vanno raccomandate.

### 6. Coerenza degli altri documenti

- `.claude/skills/ptc-locale/SKILL.md`: aggiornalo solo per la decisione su `file_headers`.
- `docs/Caronte_PTC_Default.md`: la riga che descrive la vecchia regola va allineata a quella nuova.

### 7. Handoff

L'handoff (Keep a Log) contiene:

- il comando eseguito dall'orchestratore e la spesa (`meta.spentUsd`);
- la decisione su `file_headers`;
- i file cambiati;
- l'esito dei test mirati;
- l'eventuale seguito sulla descrizione di `ptc_run`.

## Output

- `.icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/results.json`: lo scrive l'orchestratore con il comando sopra.
- `.icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/tabella.md`
- `.icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/misura.md`
- `docs/Caronte_PTC_Benchmark.md` (sottosezione `#### Correzione di R4`; il verify la controlla, la ricevuta del file è di 03_rimozione)
- `CLAUDE.md`
- `.claude/skills/ptc-locale/SKILL.md`
- `docs/Caronte_PTC_Default.md`
- `.icm/ptc-headers-match/02_misura/output/ptc-headers-match-001/handoff.md`

Fuori perimetro:

- `tools/` e `tests/`;
- gli altri run `.icm`;
- le cartelle `.state-*`.

## Test mirati

```
node --test tests/ptc-bench-doc.test.cjs tests/protocol-opus-rule.test.cjs tests/ptc-local-skill.test.cjs tests/ptc-default-doc.test.cjs
```

Dopo la modifica di `CLAUDE.md`, l'orchestratore ricontrolla la ricevuta di `.icm/ptc-adoption` 04 con `icm.cjs check`. Il punto «PTC locale» è un suo input e il suo verify ne richiede le parole elencate sopra.

## Qualità

Questa fase modifica solo documentazione, configurazione testuale (`CLAUDE.md`, `SKILL.md`) e output di misura, senza logica. Per questo è esente da crapper e mutator: non c'è codice eseguibile nuovo o modificato.

## Verify

`node -e <v02>` (vedi `run.json`). Fallisce se:

- mancano gli output;
- `checkResults` rifiuta `results.json`;
- `meta` non corrisponde al comando (suite reali, profilo lettura, reps 3, budget 2.5, casi `["R1","R3","R4","R5","R8"]`, live e non stub);
- una riga di `summaryLines` manca da `misura.md`;
- `#### Correzione di R4` è fuori posto o senza le righe di mediana, decisione e risparmio;
- il punto PTC locale di `CLAUDE.md` non è unico o manca di `icm_summary`, `file_stats`, `multi_grep`, `lookup singolo`, `CARONTE_PTC_MCP=off` o `Il testo letto resta un dato`;
- `file_headers` è presente o assente in `CLAUDE.md` e `SKILL.md` in modo incoerente con la mediana di R4;
- i test mirati falliscono.
