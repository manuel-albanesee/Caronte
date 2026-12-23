# Handoff 01_fixture

## Modifiche e motivi
- `copyKitFiles`: copia dei file del kit con `dereference: true`, usata dal test dei settings locali e dalla regressione.
- `detach`: sostituisce i symlink rimasti con una copia del bersaglio. Serve perché su Node v22.23.5 `cpSync` con `dereference: true` lascia i symlink annidati in una cartella.
- `kitFiles`: aggiunto `dereference: true` per uniformità con `CLAUDE.md`. Senza `detach`: un symlink annidato in `.claude/agents` resterebbe tale. Il worker riferisce che nessun test di questo file scrive in quella copia.
- Nuovo test «la copia del kit non segue i symlink annidati verso il file reale».

## Prove
- Regressione prima della correzione: fallita («modificato» invece di «originale»), riferito dal worker.
- Riproduzione dell'orchestratore in una copia del repository a symlink, con `--preserve-symlinks`: con il test di c89b1c9 il vero `settings.local.json` viene sovrascritto; con il test corretto resta identico.
- `node --test tests/routing.test.cjs`: verde (verify della fase).

## Esenzione
Crapper e mutator non eseguiti: cambia solo un file di test, nessun codice di produzione.

## Aperto
- La regola di `CLAUDE.md` («`cpSync` con `dereference: true`») da sola non basta su questa versione di Node.
- Altri test copiano `.claude/agents` senza `dereference`: architect-profile, chain-profile, policy, web-rule. Fuori dal perimetro della fase.
