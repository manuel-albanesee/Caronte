# 03_banco - banco live-v3 ancora misurabile

Run: `.icm/ptc-solo-conveniente/run.json` (ptc-solo-conveniente-001), base Git `a5e3d1c`.
Precondizione: check di 02_server con ricevuta valida. Fonte: `input/decisione.md` (D5bis).

## Obiettivo
La variante C del banco `tools/ptc-bench/live-v3.cjs` resta misurabile nel progetto temporaneo
anche se il kit distribuito nega `mcp__ptc__ptc_run` al coordinatore.

## Scelte confermate
- Una funzione piccola, esportata da `live-v3.cjs`, rimuove `mcp__ptc__ptc_run` dal matcher delle
  voci `PreToolUse` di `.claude/settings.local.json` i cui hooks lanciano `coordinator-budget`.
- `setupProject` la chiama subito dopo `await ctx.install(root, { variant: row.variant, env: ... })`
  e prima di git add e commit, solo se `row.variant === 'C'` e solo se
  `<root>/.claude/settings.local.json` esiste nella root temporanea.
- Il matcher risultante resta una regex valida: per
  `^(Read|Grep|Bash|Edit|Write|MultiEdit|NotebookEdit|Skill|mcp__ptc__ptc_run)$` diventa
  `^(Read|Grep|Bash|Edit|Write|MultiEdit|NotebookEdit|Skill)$`.
- Nessuna variabile d'ambiente o via di fuga nel kit distribuito; si modifica solo la copia
  temporanea del banco. Misure storiche non toccate.

## Chi scrive cosa
Worker implementazione-sonnet (TDD): banco e test. Orchestratore: diff, `review.json`,
`quality.json` (crapper e mutator su `live-v3.cjs` limitati alle funzioni toccate, test mirato
come test command, `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`), handoff con
`Dryer:` e check.

## File esatti
`tools/ptc-bench/live-v3.cjs`, `tests/ptc-bench-v3-live.test.cjs` (anche test mirato).

## Criteri di accettazione
- c1 Con un'installazione reale (come nel test 'defaultInstall: installazione reale...') in una
  directory temporanea, dopo la funzione il matcher della voce coordinator-budget non colpisce
  `mcp__ptc__ptc_run` ma colpisce ancora `Read` e `Bash`.
- c2 Variante A: `setupProject` lascia `settings.local.json` identico byte per byte.
- c3 File `settings.local.json` assente: nessun errore e nessun file creato.
- c4 Voci PreToolUse che non lanciano coordinator-budget restano invariate.
- c5 Matcher senza `mcp__ptc__ptc_run`: file invariato (idempotenza).
- c6 Test mirato verde; nessuna chiamata live al modello nei test; CRAP<10; mutanti uccisi o
  motivati.

## Casi limite
Fixture in directory temporanee con `cpSync` e `dereference: true` (le copie di lavoro usano
symlink). JSON non valido nel file: l'errore emerge, nessuna sovrascrittura silenziosa.
Nessun test esistente saltato o indebolito.

## Criterio di arresto
Stop quando c1-c6 sono veri e il verify passa. Non eseguire il banco live e non toccare il
server, il routing o i documenti.
