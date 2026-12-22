# Fase 01_adozione: PTC conveniente dove il nativo fatica

Run: `.icm/ptc-adoption/run.json` (runId `ptc-adoption-001`). Profilo ecc-tdd-guide, classe `sviluppo`, ub-mode (TDD, poi crapper e mutator lanciati dall'orchestratore). Il worker non ha shell: test e verify li esegue l'orchestratore.

## Evidenze (sessioni reali di `.icm/ptc-real-cases/`)

- `ptc_run` è differito dietro ToolSearch: costa un turno in più (circa 35k token). `_meta: {"anthropic/alwaysLoad": true}` nella voce di `tools/list` lo evita (provato con claude 2.1.355).
- La descrizione elenca `id(arg)` senza lo scopo. Su R1 il modello tenta fino a 8 comandi; con una riga di scopo per ricetta usa subito la ricetta.
- R4, 5 sessioni su 5: `file_headers` con `lines 20` dà `E_OUTPUT_TOO_LARGE` (16606 > 16384). Il modello passa poi a `multi_grep`, che restituisce solo conteggi, e rifà il lavoro con Grep.
- `icm_summary` con `run: "ptc-locale-v2"` (un id) risponde `missing`, e il modello abbandona la PTC.

## Modifiche richieste

- **(a) alwaysLoad.** In `tools/ptc-local/ptc-mcp-server.cjs`, solo la voce `ptc_run` di `TOOLS` ha `_meta: {"anthropic/alwaysLoad": true}`, sia in `TOOLS` sia nella risposta a `tools/list`. `ptc_validate` non lo ha.
- **(b) Campo `use` in `tools/ptc-local/recipes.cjs`.** Ogni ricetta ha un campo `use`:
  - una riga di scopo, al massimo 60 caratteri;
  - nessun a capo;
  - per `file_headers` indica `multi_grep` (per esempio: "intestazioni brevi; per cercare righe usa multi_grep text"). Dopo il run `ptc-headers-match` il `use` indica invece l'argomento `match`; il verify accetta l'una o l'altra parola.

  `runDescription(RECIPES)` genera la descrizione di `ptc_run` con una riga per ricetta: `id(arg): use`, più i vincoli attuali. La descrizione:
  - invita a usare **subito** la ricetta adatta, senza esplorare prima con altri strumenti;
  - conserva la frase esatta `Per un lookup singolo usa Read o Grep`;
  - riporta i vincoli `unit=lines|occurrences`, `limit=1-100`, `lines=1-20` e `output=counts|text`;
  - sta in 1500 caratteri al massimo.

  Alza il tetto in byte dello schema canonico (`BYTES_BEFORE` o equivalente in `tests/ptc-mcp-schema.test.cjs`) del minimo necessario, con un commento di motivazione: un turno ToolSearch evitato vale molto più di qualche centinaio di byte di descrizione.
- **(c) `multi_grep` con `output`.** `multi_grep` accetta `output: "counts"|"text"`, aggiornando `args` in `recipes.cjs`, `CONSTRAINTS` e `checkShape` in `compile-recipe.cjs`, e `text-recipes.cjs`. Qualsiasi altro valore dà `E_SCHEMA`.
  - `counts` è il default e resta identico byte per byte: `[[file,[n per pattern]]]`, con `meta.unit` uguale a `matchingLinesPerPattern`.
  - `text` restituisce `[[file,[[n,testo],...]]]`:
    - per ogni file, le righe (numerate da 1) che soddisfano almeno un pattern;
    - i file senza righe vengono omessi;
    - il testo è tagliato a 300 caratteri;
    - `meta.cutLines` conta le righe tagliate.
- **(d) Limite di output delle ricette.** Il limite di output di default passa a 32768 byte **solo per le ricette**.
  - I piani liberi restano a 16384 (`LIMITS.maxOutputBytes`, comportamento e messaggio invariati).
  - Per le ricette, `E_OUTPUT_TOO_LARGE` cita 32768 e aggiunge `Rimedio:` con un'azione concreta: restringere `glob`, ridurre `lines`, oppure usare `multi_grep` con `output: "text"`.
- **(e) `icm_summary` più tollerante.** `run` accetta:
  - un percorso a `run.json`;
  - una cartella (con o senza `/` finale), che si risolve in `<cartella>/run.json`;
  - un id senza `/`, che si risolve in `.icm/<id>/run.json`.

  Ogni forma passa dagli stessi controlli di percorso già in uso (`trySecure`): un percorso fuori dalla radice, come `../x`, non viene mai letto.
- **(f) Chiave della cache.** `cacheKeyOf` in `tools/ptc-local/ptc-local.cjs` oggi usa solo `planHash` del piano espanso, che per `multi_grep`, `file_headers`, `json_extract` e altre ricette non contiene gli argomenti. Con la cache attiva (`createSession({enabled:false,cache:true,root})` e `tools/call`), due richieste con lo stesso `glob` ma `patterns`, `lines` o `output` diversi restituiscono lo stesso dato (riprodotto). La chiave deve includere gli argomenti normalizzati della ricetta. La stessa richiesta ripetuta deve dare lo stesso testo. Il verify fa una sonda MCP con cache attiva: `multi_grep` ['alfa'] poi ['beta'], `counts` poi `text`, `file_headers` con `lines` 1 e 2.
- **Documenti.**
  - `docs/Caronte_PTC_Ricette.md` deve citare `alwaysLoad`, 32768 e il fatto che `icm_summary` accetta un percorso a `run.json` o un id del run.
  - `docs/Caronte_PTC_Locale_Contratto.md` deve citare 32768 (solo ricette), `counts|text` e `cutLines`.

## Uscite (solo queste)

- In `tools/ptc-local/`:
  - `ptc-mcp-server.cjs`
  - `recipes.cjs`
  - `compile-recipe.cjs`
  - `text-recipes.cjs`
  - `structured-recipes.cjs`
  - `ptc-local.cjs` (anche `cacheKeyOf`)
- Test:
  - nuovo `tests/ptc-adoption.test.cjs`
  - `tests/ptc-mcp-schema.test.cjs`, `tests/ptc-run-desc.test.cjs` e `tests/ptc-cache.test.cjs`, solo se serve
- Documenti: i due in `docs/` indicati sopra.
- `output/ptc-adoption-001/handoff.md`.

## Regole

- Test con fixture in `mkdtemp`. Se si copia una fixture, usare `cpSync` con `dereference: true`. Nessuna lettura di file reali del repository tramite il runner PTC, nessuna rete.
- Comando mirato:

  `node --test tests/ptc-adoption.test.cjs tests/ptc-mcp-schema.test.cjs tests/ptc-run-desc.test.cjs tests/ptc-mcp-server.test.cjs tests/ptc-recipes-text.test.cjs tests/ptc-recipes-structured.test.cjs tests/ptc-local.test.cjs tests/ptc-v3-doc.test.cjs tests/ptc-run-policy.test.cjs tests/ptc-cache.test.cjs`
- Dopo la consegna l'orchestratore esegue crapper e mutator sui file `.cjs` toccati, con il comando mirato e `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.
- Il verify controlla (a)-(f) con sonde su fixture temporanee e poi lancia il comando mirato.

## Handoff

`output/ptc-adoption-001/handoff.md` contiene:
- le modifiche per punto (a)-(f);
- il nuovo tetto in byte, con la motivazione;
- la lunghezza della descrizione;
- il log di azioni e motivi (Keep a Log).
