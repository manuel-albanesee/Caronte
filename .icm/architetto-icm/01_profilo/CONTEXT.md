# Fase 01_profilo: profilo architetto-icm (Opus) e sue regole di esecuzione

Comandi dalla root. Sviluppo test-first (ub-mode). Richiesta dell'utente (2026-12-17): "il subagent in Caronte che crea la catena ICM deve avere come modello OPUS, imposta anche questo come comportamento di default". Scelta dell'utente: nuovo profilo dedicato. Chiarimento dell'utente: `catena-icm` serve solo durante l'esecuzione della catena, per vedere i passi mancanti e avere una barra di avanzamento coerente nella sidebar. NON va modificato (resta Haiku, effort low, solo `icm.cjs status|gate|check`).

## Stato attuale (letto dal coordinatore)
- Oggi nessun subagent scrive la catena: la scrive il coordinatore (i file `.icm` sono file di controllo a lui riservati, vedi CLAUDE.md).
- `catena-icm` e' un profilo speciale: `CHAIN_PROFILE` e `enforceChain` in `.claude/routing/delivery.cjs` (righe ~14-17, ~351-365) e il ramo `profile === 'catena-icm'` in `.claude/hooks/validate-agent-brief.cjs` (~131). Classe `catena` in `.claude/routing/policy.json` (maxModel haiku). Usali come modello di struttura.
- In `policy.cjs` `checkRouting` (~207): `write` e' vero con `CAPABILITY: write` o `REVIEW_ID`, e una delega di scrittura richiede ICM_RUN e ICM_STAGE di un run esistente: impossibile per chi crea il run.

## Cosa realizzare
1. `.claude/agents/architetto-icm.md`: frontmatter come gli altri profili (`name`, `description` in italiano, `model: claude-opus-5-5`, `effort: high`, `tools: Glob, Grep, Read, Write, Edit, Bash, PowerShell`, `maxTurns` adeguato, `autoCompactWindow: 100000`). Corpo: usa il brief a sei sezioni; legge `.claude/skills/sviluppo-icm/SKILL.md`, `.claude/skills/icm-architect/SKILL.md` e `.claude/routing/ICM.md`; crea o aggiorna solo il manifest `run.json` e i contratti `CONTEXT.md` (piu' eventuali copie in `input/`) sotto la cartella del run indicato in ICM_RUN; fasi reali con input esatti, output, `profile`, `class` e `verify` deterministico e significativo; esegue `node .claude/routing/icm.cjs status|gate <manifest> [fase]` per validare; NON esegue `check`, non scrive ricevute ne' output delle fasi, non implementa le fasi; restituisce l'elenco delle fasi con profilo e verifica.
2. `.claude/routing/delivery.cjs`: costante `ARCHITECT_PROFILE = 'architetto-icm'`, inclusa in `isKitProfile`, esportata. In `enforceWorker` un ramo dedicato (come per la catena) che ammette: Read, Grep, Glob e `mcp__fsr__*`; Write, Edit, MultiEdit solo su percorsi il cui realpath (della cartella padre, per file nuovi) e' dentro `<root>/.icm/`, esclusi segmenti che iniziano con `.state-` e qualsiasi cartella `output`; Bash/PowerShell solo `node .claude/routing/icm.cjs status|gate <manifest> [fase]` in primo piano dalla root (niente `check`, concatenazioni, pipe, sostituzioni, `cd`, background). Tutto il resto negato, web compreso. Con isolamento strict attivo le scritture del profilo sono negate (il coordinatore resta il fallback): messaggio esplicito.
3. `.claude/hooks/validate-agent-brief.cjs`: per `architetto-icm` richiedi `ICM_RUN` con percorso relativo sotto `.icm/` che termina con `run.json` (il file puo' non esistere ancora), vieta `ICM_STAGE` e `REVIEW_ID`, richiedi in VINCOLI `CAPABILITY: icm` (nuovo valore, che non attiva il ramo `write`/piano di consegna). Gli altri profili non devono poter usare `CAPABILITY: icm`.
4. `.claude/routing/policy.json`: nuova classe `catena-architettura` (o nome equivalente motivato) con `maxModel: "opus"`, `preferred: ["architetto-icm"]`, parole chiave (es. "crea la catena icm", "scrivi la catena", "manifest icm", "contratti icm", "nuovo run icm") e `agentHints`. Non toccare la classe `catena`. Verifica che le parole chiave non rubino il routing della classe `catena` (es. "rifai la catena", "verifica la catena").
5. `tests/architect-profile.test.cjs` (`node:test`, stessa impostazione di `tests/chain-profile.test.cjs`): scritture ammesse in `.icm/<run>/run.json` e `.icm/<run>/<fase>/CONTEXT.md`; negate fuori da `.icm`, in `.state-*`, in `output/`, tramite symlink verso l'esterno, con `..`; `icm.cjs status|gate` ammessi, `check` e altri comandi negati; web negato; validazione del brief (ICM_RUN obbligatorio e sotto `.icm`, ICM_STAGE/REVIEW_ID vietati, CAPABILITY: icm obbligatoria, CAPABILITY: icm rifiutata per altri profili); routing: la classe nuova accetta il profilo Opus; isolamento strict nega la scrittura.

## Vincoli
- File modificabili: solo gli output della fase. Nessuna modifica a `catena-icm.md`, alla classe `catena` ne' ai test esistenti (devono restare verdi: `tests/chain-profile.test.cjs`, `tests/policy.test.cjs`, `tests/routing.test.cjs`).
- Nessuna dipendenza npm. Qualita' (orchestratore, dopo la revisione): CRAP < 10 sulle funzioni nuove o cambiate.

## Handoff
`.icm/architetto-icm/01_profilo/output/architetto-icm-001/handoff.md`: log azioni e motivi, test mirati con esito, decisioni su nomi e messaggi.

## Criterio di arresto
Test della verifica verdi e handoff scritto.
