# Handoff 01_filtro (ptc-headers-match-001)

REVIEW_ID: a50b73e7-676a-4e95-8d42-9a8f2eb9cf8d

## Keep a Log

### Added
- `file_headers` accetta `match` (regex, stringa non vuota): filtra le prime `lines` righe; `[]` se nessuna corrisponde. `args` del piano contengono `match` solo se passato (hash e cache invariati senza).
- `--cases B01,B03` in `tools/ptc-bench/live-v3.cjs`: richiede `--profile`, id della suite, distinti, in ordine di suite (altrimenti exit 2 prima di claude/install). `meta.cases` solo con il flag; `planned` ridotto; warm-up sul primo caso scelto; `summaryLines`/`profileLines` limitati ai casi; `checkResults` rifiuta `meta.cases` non valido; `--resume` lo conserva.
- `tests/ptc-headers-match.test.cjs` (nuovo): confini `lines`/`lines+1`, BOM+CRLF, `[]`, E_SCHEMA (5, "", null), regex `(` con exit uguale a multi_grep, args senza match, rifiuti --cases, caso singolo, primo caso diverso dalla suite, resume, checkResults con casi estranei/duplicati/fuori ordine.

### Changed
- `recipes.cjs` (use e args di file_headers), `compile-recipe.cjs` (checkMatch, args), `text-recipes.cjs` (filtro), `ptc-mcp-server.cjs` (descrizione `ptc_run`), `tests/ptc-adoption.test.cjs` (use /match/; descrizione cita le quattro operazioni e non contiene `usala subito`), `docs/Caronte_PTC_Ricette.md`, `docs/Caronte_PTC_Locale_Contratto.md`, `.claude/skills/ptc-locale/SKILL.md` (solo "Quando usarla").
- Nuova frase della descrizione: "Usala per: stato run ICM (icm_summary), byte e righe (file_stats), piu regex su piu file (multi_grep), pochi campi da molti file (file_headers con match). Per un lookup singolo usa Read o Grep."
- Dimensioni: STIMATE, non misurate (nessuna shell): descrizione circa 1430 caratteri (limite 1500, prima 1385), schema canonico circa 2160 byte (limite 2200, prima 2122). L'orchestratore le verifica con ptc-run-desc / ptc-mcp-schema.

### Test mirati
NON eseguiti: il worker non ha shell. Da eseguire a cura dell'orchestratore con il comando mirato del piano, poi crapper e mutator.

### Ricerca agent
`.claude/agents/*.md`: PTC compare solo nella riga `tools:` (mcp__ptc__ptc_run/validate); nessun corpo spinge la PTC in generale. Nessun agent modificato.

### Esempio R4
Richiesta: `{"recipe":"file_headers","glob":".claude/agents/*.md","lines":6,"match":"^(name|model):"}`
Uscita attesa (forma): `data: [[".claude/agents/Explore.md", ["name: Explore", "model: ..."]], ...]`, un elemento per agent con solo le righe name/model tra le prime 6. Non eseguito qui.

### Note
- Non toccati CLAUDE.md (fase 02), Benchmark.md, Default.md.

### Correzione (REVIEW_ID c038f417-95fe-4e76-80d5-0e07cf6efe68)
- install.cjs rifiutava `.claude/skills/ptc-locale/SKILL.md` come file personalizzato (la copia fissa ha la versione vecchia): aggiunto `.claude/skills/ptc-locale` a EXCLUDES in tools/ptc-bench/real-cases.cjs. Test in tests/ptc-bench-real-cases.test.cjs: fixture con SKILL.md di ptc-locale (escluso) e di un'altra skill (presente). Non eseguito (nessuna shell).

### Mutator e misure
- Mutator: 38 mutanti uccisi, più `meta.suite || 'sintetici'` -> `&&` in metaCasesReasons (live-v3.cjs riga 433), ucciso dal test checkResults con suite 'reali', profilo lettura, reps 3, cases ['R4'].
- Equivalente residuo: `block: 0` -> 1 in runWarmup (la riga di warm-up è scartata).
- Misure: descrizione e schema di `ptc_run` passano i limiti (1500 caratteri, 2200 byte) nei test.
