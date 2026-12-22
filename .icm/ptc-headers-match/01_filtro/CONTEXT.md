# 01_filtro — file_headers con match, --cases nel banco, PTC solo dove risparmia

Run: `.icm/ptc-headers-match/run.json` (runId `ptc-headers-match-001`). Profilo: ecc-tdd-guide, classe sviluppo, metodo ub-mode (TDD: prima il test rosso).

## Obiettivo

1. La ricetta `file_headers` accetta un filtro `match` che riduce l'output ai soli campi utili. Il caso R4 (name e model da molti agent) deve poter costare meno in PTC che con gli strumenti nativi.
2. `live-v3.cjs` permette di rimisurare solo alcuni casi (`--cases`).
3. La descrizione di `ptc_run` e la skill `ptc-locale` smettono di spingere la PTC in generale. La indicano solo per le operazioni in cui fa risparmiare token:
   - `icm_summary` (stato run ICM);
   - `file_stats` (byte e righe di più file);
   - `multi_grep` (conteggio di più stringhe o regex su più file);
   - `file_headers` con `match` (pochi campi iniziali da molti file).

   Le altre ricette restano disponibili.

## Input

- `tools/ptc-local/recipes.cjs`, `tools/ptc-local/compile-recipe.cjs`, `tools/ptc-local/text-recipes.cjs`, `tools/ptc-local/ptc-local.cjs`; `tools/ptc-local/ptc-mcp-server.cjs`, `tests/ptc-adoption.test.cjs` e `tests/ptc-headers-match.test.cjs` sono letti e modificati qui ma tracciati da 03_rimozione (vedi Ordine)
- `tools/ptc-bench/live-v3.cjs`, `tools/ptc-bench/real-cases.cjs`
- `tests/ptc-recipes-text.test.cjs`, `tests/ptc-bench-real-cases.test.cjs`, `tests/ptc-bench-profile.test.cjs`, `tests/ptc-local-skill.test.cjs`
- `docs/Caronte_PTC_Ricette.md`, `docs/Caronte_PTC_Locale_Contratto.md`
- `.claude/skills/ptc-locale/SKILL.md`

## Lavoro richiesto

### A. Ricetta `file_headers` con `match`

- Aggiungi l'argomento opzionale `match`:
  - è una regex compilata con `h.compileRegex`, come i pattern di `multi_grep`;
  - un `match` non valido (per esempio `"("`) dà lo stesso exit code di `multi_grep` con lo stesso pattern.
- Un `match` che non è una stringa, o una stringa vuota, dà `E_SCHEMA`.
- Con `match` restano solo le righe corrispondenti tra le prime `lines` righe. Il default di `lines` e il trattamento di BOM e CRLF restano invariati.
- Un file senza righe corrispondenti compare con `[]`.
- Senza `match`, `data` e `meta` restano identici byte per byte a oggi.
- Gli `args` dello schema contengono `match` solo quando è passato. Niente default che cambi l'hash o la cache dei piani esistenti.
- `RECIPES.file_headers.use` diventa esattamente `prime righe; per campi (name, model) filtra con match`.
- Aggiorna anche i compilatori e i testi (`compile-recipe.cjs`, `text-recipes.cjs`) se elencano gli argomenti delle ricette.

### B. Descrizione di `ptc_run` (`ptc-mcp-server.cjs`)

- Nel preambolo, prima di `Ricette:`, sostituisci la frase `Se una ricetta copre il compito usala subito, senza leggere prima i file: sostituisce piu Read/Grep o uno script.`. La nuova frase nomina le quattro operazioni: `icm_summary`, `file_stats`, `multi_grep`, `file_headers` con `match`.
- Mantieni `Per un lookup singolo usa Read o Grep` e il resto della descrizione.
- Il margine sui limiti è stretto:
  - descrizione sotto 1500 caratteri;
  - schema canonico `{tools}` sotto 2200 byte (oggi 2122, la frase attuale è di 113 caratteri).

  La nuova frase deve essere breve, al massimo circa 185 caratteri.
- `tests/ptc-adoption.test.cjs`:
  - la riga che oggi richiede `/multi_grep/` nell'uso di `file_headers` richiede `/match/`;
  - la riga che richiede `/usala subito/` va sostituita da un controllo che la descrizione nomini le quattro operazioni e non contenga più `usala subito`.

### C. `live-v3.cjs --cases`

- Il flag `--cases R1,R3,...` richiede `--profile`. Gli id devono:
  - appartenere alla suite;
  - essere distinti;
  - essere nell'ordine della suite.

  Altrimenti `runLive` restituisce 2 senza chiamare `claude` né installare nulla.
- Con il flag:
  - `meta.cases` è l'array dei casi scelti;
  - piano, `planned`, warm-up (primo caso scelto), `checkResults`, `summaryLines` e `--resume` sono limitati ai casi scelti.
- Senza il flag niente cambia: nessun `meta.cases`, piano e righe invariati.

### D. Documentazione e skill

- `docs/Caronte_PTC_Ricette.md` e `docs/Caronte_PTC_Locale_Contratto.md` documentano `match`:
  - semantica;
  - errore `E_SCHEMA`;
  - `[]` per i file senza righe corrispondenti;
  - un esempio `{"recipe":"file_headers","glob":".claude/agents/*.md","lines":6,"match":"^(name|model):"}`.
- `.claude/skills/ptc-locale/SKILL.md`, sezione «Quando usarla»:
  - elenca solo le quattro operazioni (`icm_summary`, `file_stats`, `multi_grep`, `file_headers` con `match`);
  - per il resto rimanda agli strumenti nativi: ricerche singole, lettura e comprensione del codice, agent con Bash che risolvono con uno script.
  - Restano i requisiti di `tests/ptc-local-skill.test.cjs`: `aggregazion`, `lookup singolo`, `--expect`, `mcp__ptc__ptc_run`, `CARONTE_PTC_MCP=off`, nessun `opt-in`, nessun `solo coordinatore`, blocchi json validi.
- Agent (`.claude/agents/Explore.md`, `ricerca-haiku.md`, `decisione-opus.md`, `implementazione-*.md`, `ecc-*.md`):
  - oggi citano `ptc_run` solo nella riga `tools:` del frontmatter, che resta invariata;
  - modificali solo se il corpo contiene testo che spinge la PTC in generale; in quel caso allinealo alla regola delle quattro operazioni;
  - riporta nell'handoff l'esito della ricerca, anche se nulla è cambiato.
- `CLAUDE.md` NON si tocca qui (è della fase 02).

## Output

- `tools/ptc-local/recipes.cjs`, `tools/ptc-local/compile-recipe.cjs`, `tools/ptc-local/text-recipes.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`
- `tools/ptc-bench/live-v3.cjs`, `tools/ptc-bench/real-cases.cjs` (la copia fissa esclude `.claude/skills/ptc-locale`, altrimenti install.cjs la rifiuta), `tests/ptc-bench-real-cases.test.cjs`
- `tests/ptc-headers-match.test.cjs` (nuovo), `tests/ptc-adoption.test.cjs`, `tools/ptc-local/ptc-mcp-server.cjs`: modificati qui, non elencati nelle uscite del manifest perché la fase 03_rimozione li riscrive e ne porta la ricevuta
- `docs/Caronte_PTC_Ricette.md`, `docs/Caronte_PTC_Locale_Contratto.md`
- `.claude/skills/ptc-locale/SKILL.md`
- eventuali `.claude/agents/*.md` (vedi D)
- `.icm/ptc-headers-match/01_filtro/output/ptc-headers-match-001/handoff.md`

Fuori perimetro:

- `CLAUDE.md`, `docs/Caronte_PTC_Benchmark.md`, `docs/Caronte_PTC_Default.md`;
- altri run `.icm`;
- cartelle `.state-*`.

## Test

### Nuovo test `tests/ptc-headers-match.test.cjs`

Le fixture stanno in una directory temporanea (`fs.mkdtempSync` + `realpathSync`), senza leggere file reali del repo tramite runner. Copre:

- `match` con BOM e CRLF;
- `[]` per i file senza righe corrispondenti;
- `E_SCHEMA` per `5`, `""`, `null`;
- regex invalida;
- identità byte per byte senza `match`;
- `args` senza `match` quando assente;
- `--cases`:
  - rifiuti (exit 2);
  - `meta.cases`;
  - `planned` ridotto;
  - warm-up sul primo caso scelto;
  - `summaryLines` limitate.

  Per `--cases` usa l'iniezione di `ctx` (`env`, `install`, `tmpRoot`, `log`) e uno stub di `claude`.

### Comando mirato per worker e mutator

```
node --test tests/ptc-headers-match.test.cjs tests/ptc-adoption.test.cjs tests/ptc-recipes-text.test.cjs tests/ptc-run-desc.test.cjs tests/ptc-mcp-schema.test.cjs tests/ptc-cache.test.cjs tests/ptc-bench-profile.test.cjs tests/ptc-bench-v3-live.test.cjs tests/ptc-bench-real-cases.test.cjs tests/ptc-v3-doc.test.cjs tests/ptc-local-skill.test.cjs
```

### Qualità (ub-mode)

Dopo la revisione del diff, l'orchestratore esegue `crapper` (CRAP<10) e `mutator` sui soli `recipes.cjs`, `compile-recipe.cjs`, `text-recipes.cjs`, `ptc-mcp-server.cjs`, `live-v3.cjs` e `real-cases.cjs`, con il comando mirato sopra. Usa `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`. I mutanti sopravvissuti nel codice toccato si uccidono con test o si motivano come equivalenti nell'handoff.

## Handoff

L'handoff `.icm/ptc-headers-match/01_filtro/output/ptc-headers-match-001/handoff.md` (Keep a Log) contiene:

- i file cambiati;
- la frase nuova della descrizione, con lunghezza della descrizione e byte dello schema;
- l'esito dei test mirati;
- l'esito della ricerca sugli agent;
- l'output di esempio di R4 con `match` su `.claude/agents/*.md`.

## Ordine tra run

Prima di questa fase l'orchestratore chiude i check di `.icm/ptc-adoption` 03 e 04. Dopo questa fase:

- le ricevute di `ptc-adoption` 01 e 02 possono risultare obsolete, perché cambiano `recipes.cjs`, `live-v3.cjs` e `ptc-mcp-server.cjs`;
- l'orchestratore le riverifica con `icm.cjs check` (il verify di ptc-adoption 01 accetta `match` nell'uso di `file_headers`).

## Esito della misura 02 e verify aggiornato

La misura 02 non ha confermato R4 (mediana A 0.0552, C 0.0731: in 2 sessioni C su 3 il modello chiama file_headers con lines 20 senza match). Il verify accetta quindi il preambolo di `ptc_run` e `SKILL.md` con o senza `file_headers`; `icm_summary`, `file_stats` e `multi_grep` restano obbligatori. La rimozione dal preambolo la fa 03_rimozione.

## Verify

`node -e <v01>` (vedi `run.json`). Fallisce se:

- `file_headers` senza `match` cambia output;
- con `match` i dati non sono quelli attesi;
- `E_SCHEMA` o la regex invalida non sono trattati come previsto;
- `use` è diverso;
- la descrizione contiene ancora `usala subito` o il preambolo non nomina `icm_summary`, `file_stats`, `multi_grep` e `Per un lookup singolo usa Read o Grep`;
- i limiti sono superati;
- `SKILL.md` non nomina `icm_summary`, `file_stats` e `multi_grep`;
- `real-cases.cjs` non esclude `.claude/skills/ptc-locale` dalla copia fissa;
- `runLive` non rifiuta `--cases` senza profilo, con id sconosciuti, duplicati o fuori ordine;
- manca l'handoff;
- i test mirati falliscono.
