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
- Il verdetto distingue due situazioni:
  - quella senza shell, dove il nativo fatica;
  - quella con Bash libero.
- Riporta anche gli eventuali arresti per budget.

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
