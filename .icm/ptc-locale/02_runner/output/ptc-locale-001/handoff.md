# Handoff fase 02_runner

## Log azioni e motivi
- Rosso: scritto `tests/ptc-local.test.cjs` (16 test) prima del codice.
- Verde: scritto `tools/ptc-local/ptc-local.cjs`; due fallimenti iniziali corretti: `opts.seed` accettato da validatePlan/executePlan (hook di test), listDir omette anche i symlink che puntano a percorsi negati o fuori root.
- Refactor: funzioni piccole per tool, op, validazione; pulizia di righe inutili nei test.

## Test
`node --test tests/ptc-local.test.cjs`: 16 pass, 0 fail. `delivery.cjs check` risponde "Nessun test mirato autorizzato", quindi eseguito il comando diretto.

## Divergenze dal contratto
- Risultati di glob/grep/listDir: `each` e le op li spacchettano via `matches`/`entries`.
- `from` accetta un percorso puntato la cui radice e' un id precedente (serve per `lines` su `r.text`).
- limits alzabili fino ai cap (maxCalls 200, deadlineMs 30000, maxOutputBytes 65536).
- `count` in E_LIMIT_CALLS conta le chiamate tentate; `calls` solo quelle riuscite.
- grep: righe tagliate a 500 caratteri, file oltre 262144 byte o con NUL saltati.
- Le liste delle op sono troncate a 1000 senza marcatore.
- Errori di validazione/parsing: nessun log. Root = cwd.
- Il runner non chiama mai icm `check`, solo `loadRun` e `status`.

## Per la fase 05
- git-dir: `.git` directory, oppure file `gitdir: <path>` (relativo alla root). Log in `<git-dir>/claude-routing-work/ptc-local/`.
- `calls.jsonl`: una riga `{"at":<epoch ms>,"calls":<n tentate>,"planHash":"<sha256 di canonical(piano)>"}`, in append anche su fallimento per limiti.
- `runs.jsonl`: `{v,planHash,head,calls[{step,tool,argsHash,resultHash,bytes}],outputHash,outputBytes,status,durationMs}`.

## Requisiti differiti
- Deadline su regex bloccata: coperto dal worker_thread terminato (test con `(a+)+$`, exit 4), usato dal CLI; l'esecuzione inline in-process controlla solo l'orologio tra le chiamate.
- crapper, dryer, mutator e suite completa: dell'orchestratore.

## Orchestratore
- Revisione del diff del runner: piano interpretato senza eval/vm/child_process, percorsi con realpath e denylist, output canonico, calls.jsonl in append; worker thread per la scadenza solo nel CLI (inline: orologio tra le chiamate).
- Seconda consegna (ub-mode «farlo bene»): 10 funzioni sopra CRAP 10 spezzate o coperte; rimisura crapper: massimo 9.9 (renderOutput). Test del file 19/19; suite completa 469 passati, 0 falliti. Mutator non eseguito.
- Limite noto: `delivery.cjs check` risponde "Nessun test mirato autorizzato"; test eseguiti dall'orchestratore.
