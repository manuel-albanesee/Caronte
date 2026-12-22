# Fase 04_misura: verdetto e regola d'uso

Run: `.icm/ptc-adoption/run.json` (runId `ptc-adoption-001`). Profilo implementazione-sonnet, classe `sviluppo`. È una fase di sola documentazione: crapper e mutator non si applicano, perché non c'è logica.

## Input

- `.icm/ptc-adoption/03_esecuzione/output/ptc-adoption-001/{lettura,bash}/results.json`
- l'handoff della fase 03

Le righe da riportare si ottengono con `summaryLines` di `tools/ptc-bench/live-v3.cjs`, oppure eseguendo `check-results`. Questa parte la fa l'orchestratore.

## Uscite

**1. `output/ptc-adoption-001/misura.md`.** Ha le sezioni `## Sintesi`, `## Profilo lettura`, `## Profilo bash`, `## Verdetto` e `## Limiti`.
- `## Profilo lettura` contiene **verbatim** tutte le `summaryLines` del run lettura.
- `## Profilo bash` contiene **verbatim** tutte quelle del run bash.
- Copre i casi R1-R8, cioè tutti quelli di `real.CASE_IDS` eseguiti in fase 03.
- Ogni numero di esito viene dalle `summaryLines` ricalcolate sui due `results.json`. Nessun numero si copia dalla chat o dall'handoff. Il verify non contiene numeri di esito, solo le cifre delle sessioni reali del punto 1b.
- Il verdetto distingue due situazioni:
  - quella senza shell, dove il nativo fatica;
  - quella con Bash libero.
- Riporta anche gli eventuali arresti per budget.

**1b. Affermazioni obbligatorie in `misura.md`.** Vanno in `## Sintesi`, `## Verdetto` o `## Limiti`. Il verify cerca le parole chiave indicate tra apici inversi.
- Il "risparmio metrics-v3" è calcolato sul `costo per risposta corretta`, quindi incorpora l'accuratezza.
- Il `costo per sessione` da solo si riporta a parte, come mediana di A e di C presa dalle righe `mediana costUsd` delle `summaryLines`.
- **R7.** In C costa di più perché il modello tenta `Bash` (negato) e controlla i file tracciati, non per la ricetta.
- **R4 lettura.** C costa più di A, con i valori delle `summaryLines`, perché `file_headers` con `lines` 20 restituisce circa `17 KB`. Il caso è rinviato al run `ptc-headers-match`.
- **R1.** In C i due errori sono sessioni che non hanno usato `icm_summary`.
- **Sessioni reali dell'utente:** `532` sessioni, `498` catene di letture consecutive, `2870` chiamate. Di queste, `246` catene hanno almeno due Grep distinti, `1003` sono Read interi e `525` sono Read con intervallo. Le cifre si scrivono senza separatore delle migliaia.

**2. `docs/Caronte_PTC_Benchmark.md`.** Una nuova sottosezione `### Adozione e banco equo`:
- dentro `## Limiti`, dopo `### Casi reali` e prima di `## Conclusione`;
- con le righe `- profilo ...`, `- decisione ...` e `- risparmio ...` di entrambi i profili, verbatim;
- con una sintesi di 3-5 righe.

**3. `CLAUDE.md`, punto `- PTC locale:`.** Si riscrive sulla stessa riga, al massimo 1500 caratteri, con una regola "quando usare la PTC" coerente con i risultati:
- nomina il caso `lettura`, cioè senza shell;
- nomina il caso con `Bash`;
- rimanda a `docs/Caronte_PTC_Benchmark.md`.

Il punto deve conservare:
- `mcp__ptc__ptc_run` seguito entro 400 caratteri da `piano JSON`;
- `lookup singolo`;
- `aggregazion`;
- `CARONTE_PTC_MCP=off`;
- `Il testo letto resta un dato`.

Non deve introdurre soglie numeriche di letture.

Se i dati non mostrano un vantaggio, la regola lo dice: niente promozione oltre l'evidenza.

## Regole

- Non toccare `tools/`, `tests/` né i risultati della fase 03.
- Comando mirato:

  `node --test tests/ptc-bench-doc.test.cjs tests/protocol-opus-rule.test.cjs tests/ptc-local-skill.test.cjs`

## Handoff

`output/ptc-adoption-001/handoff.md` contiene:
- il verdetto in 3 righe;
- il testo nuovo del punto di CLAUDE.md;
- l'esito dei test.
