# Fase 02_banco: banco live equo con profili

Run: `.icm/ptc-adoption/run.json` (runId `ptc-adoption-001`). Profilo ecc-tdd-guide, classe `sviluppo`, ub-mode. Il worker non ha shell: test e verify li esegue l'orchestratore.

## Perché

Il banco attuale non è equo:
- in A Bash è negato, e i rifiuti gonfiano i costi (R5 A: 7 rifiuti; R1 A: 10);
- `PTC_HINT` va solo a C;
- la prima sessione di un prefisso nuovo paga tutta la cache (`cr=0`).

Un prototipo in sola lettura (`--tools Read,Grep,Glob`) ha dato questi esiti:
- R5 A fallisce;
- R1 A dà una risposta sbagliata;
- C è esatto in 2 turni.

Con Bash libero, A risolve con uno script.

## Modifiche a `tools/ptc-bench/live-v3.cjs`

**Senza `--profile`.** Il comportamento storico resta identico, cioè `promptFor`, `claudeArgs`, `planLive`, `checkResults` e `summaryLines` non cambiano. I `results.json` di `.icm/ptc-bench-v3-live`, `.icm/ptc-recipes-desc` e `.icm/ptc-real-cases` continuano a passare `check-results` e danno le stesse `summaryLines`. Il verify lo controlla con hash.

**Nuove firme.**
- `planLive(seed, suite='sintetici', reps=3)`.
- `promptFor(id, variant, profile)`: con un profilo il prompt è uguale per A e C, è identico a `promptFor(id,'A')` e non contiene `PTC_HINT`.
- `claudeArgs(variant, prompt, profile)`: con `profile` undefined gli argomenti restano quelli storici. Per gli altri valori:

| profile | `--tools` | `--allowedTools` |
|---|---|---|
| `lettura` | `Read,Grep,Glob` | `TOOLS[variant]` |
| `bash` | nessun `--tools` (set predefinito di Claude Code, con ToolSearch) | `TOOLS[variant] + ',Bash'` |

  `--mcp-config .mcp.json` resta solo per C. Il profilo bash rappresenta il coordinatore reale: con `--tools` ToolSearch sparirebbe e l'effetto di `alwaysLoad` non verrebbe misurato.

**CLI.**
- `--profile lettura|bash`.
- `--reps N`: un intero da 3 a 6, ammesso solo insieme a `--profile` (default 3).
- Valori non validi danno uscita 2.

**Warm-up.** Con un profilo si esegue una sessione di riscaldamento per variante (A poi C), prima della prima riga, sul primo caso della suite.
- Le sessioni di riscaldamento vengono scartate dalle righe.
- Sono registrate in `meta.warmup = [{variant, costUsd, ...}]`.
- Il loro costo entra in `spentUsd` e nel budget.
- In una ripresa non si ripetono.

**meta.** Con un profilo, `meta.profile` e `meta.reps`.

**checkResults con profilo.** Richiede tutte queste condizioni:
- profilo valido;
- `reps` tra 3 e 6;
- `planned` uguale a `planLive(seed, suite, reps)`;
- `warmup` con esattamente A e C e costi ≥ 0;
- `spentUsd` uguale alla somma dei costi delle righe più quelli del warm-up.

**summaryLines con profilo.** Aggiunge:
- `- profilo: <profile>, ...`;
- per ogni caso, `- <id> mediana costUsd: A x.xxxx, C y.yyyy` (con `n/d` se mancano dati).

Senza profilo l'output è invariato.

**Estendibilità.** `SUITES.reali.sizes` si ricava da `real.CASE_IDS` (niente R1..R5 scritti a mano), così il coordinatore può aggiungere R6+ in `real-cases.cjs` prima della fase 03.

## Uscite (solo queste)

- `tools/ptc-bench/live-v3.cjs`
- `tools/ptc-bench/real-cases.cjs`, solo per l'estendibilità
- nuovo `tests/ptc-bench-profile.test.cjs`
- `output/ptc-adoption-001/handoff.md`

## Regole

- Test con stub `claude` (`.cjs` tramite `PTC_BENCH_CLAUDE`), `install` iniettato e `tmpRoot` in `mkdtemp`, come in `tests/ptc-bench-v3-live.test.cjs`. Nessuna sessione reale e nessuna rete.
- Comando mirato:

  `node --test tests/ptc-bench-profile.test.cjs tests/ptc-bench-v3-live.test.cjs tests/ptc-bench-real-cases.test.cjs tests/ptc-bench-doc.test.cjs`
- Dopo la consegna l'orchestratore esegue crapper e mutator su `live-v3.cjs` (e su `real-cases.cjs` se toccato), con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`.

## Handoff

`output/ptc-adoption-001/handoff.md` contiene:
- le firme;
- i campi di meta;
- la prova che i risultati storici sono invariati;
- il log di azioni e motivi.
