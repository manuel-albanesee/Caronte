# 01_start — aggiornamento di FSR e Headroom in `caronte start`

Comandi dalla root del repository.

## Richiesta e decisione dell'utente

L'utente vuole che FastSkillRetrieval (FSR) e Headroom si aggiornino da soli, come già fanno ECC e RTK. Ha scelto l'opzione "in caronte start": l'aggiornamento si fa in `caronte start` **prima** di avviare il proxy Headroom, compresa la CLI Headroom installata con `uv tool` quando è quella che `caronte start` lancia.

Motivi verificati per non usare l'hook SessionStart (`.claude/hooks/sync-dependencies.cjs`): timeout 125 s contro installazioni pip fino a 600 s; a sessione aperta il proxy Headroom è in esecuzione e su Windows blocca l'eseguibile.

## Già fatto dall'orchestratore (input della fase, non modificarli)

`.claude/routing/` e `.claude/hooks/` sono file di controllo riservati all'orchestratore. Sono già pronti:

- `.claude/routing/dependencies.cjs` esporta `startSync(root, executable, { get, exec, platform, env } = {})`, che restituisce `{ fsr, headroom, headroomCli }`. Ogni voce è protetta: un'eccezione diventa `{ changed: false, error }` e non interrompe le altre. Applica sempre: `fsr` = `updateFsr` (venv in `FSR_HOME`), `headroom` = runtime del progetto `.caronte/.headroom/.venv`, `headroomCli` = CLI uv. Non tocca ECC/RTK e non scrive `status.json`. `sessionApply` resta `['ecc', 'rtk']`.
- Logica di `headroomCli` (`updateUvHeadroom`), chiamate a `exec(command, args, cwd, timeout)`:
  1. `exec('uv', ['tool','list'])`: serve stato 0 e una riga `headroom-ai v<x.y.z>`, altrimenti `{version:null, changed:false}`.
  2. Gestita da uv solo se `executable` coincide con `<stdout di exec('uv',['tool','dir','--bin'])>/headroom(.exe su win32)`, oppure sta sotto `<stdout di exec('uv',['tool','dir'])>/headroom-ai/` (confronto `path.resolve`, minuscole su win32). Altrimenti `{version:null, changed:false}`.
  3. Candidata: `get('headroomlabs-ai/headroom', 'releases/latest')` → `{tag_name:'v0.45.0'}`. Non più recente → `{version, changed:false}`. Major diversa → errore `/cambia major/`, nessun upgrade.
  4. `exec('uv', ['tool','upgrade','headroom-ai'], root, 600000)`, poi rilettura con `uv tool list`. Successo → `{version:'0.45.0', changed:true}`. Fallimento (stato ≠ 0 o versione non avanzata o major cambiata) → `{version: installata o precedente, changed:false, pending:'0.45.0', error:/Aggiornamento di Headroom con uv non riuscito/}`.
- Verifica dal vivo dell'orchestratore, con upgrade bloccato: con la CLI reale `~/.local/bin/headroom.exe`, `headroomCli` = `{version:'0.44.0', changed:false, pending:'0.45.0', error:...}`.
- `.claude/hooks/sync-dependencies.cjs`: il messaggio `Disponibili …` ora dice "si installano al prossimo caronte start (oppure con caronte update a sessione chiusa)".

## Da fare (perimetro della fase)

1. `caronte.cjs` `start()`: dopo aver risolto `python` / `executable` (dopo il controllo `Headroom assente`) e **prima** di `showLogo()` e `spawn`, chiama `startSync(root, python ?? executable)` da `./.claude/routing/dependencies.cjs`. Per ogni esito con `version` non nulla e con `changed`, `error` o `pending`, stampa su stderr `'Caronte | ' + describe(name, status)`. Aggiungi `headroomCli: 'Headroom (uv)'` a `labels`. Un'eccezione di `startSync` va stampata su stderr e **non** impedisce l'avvio. Aggiorna `usage`: `start` aggiorna FastSkillRetrieval e Headroom (anche la CLI uv) prima di avviare il proxy. Mantieni la frase esistente `FastSkillRetrieval, and the project Headroom runtime` (la controlla un test).
2. `tests/dependencies.test.cjs`: importa anche `startSync` e aggiungi test con `get`/`exec` finti, senza rete né uv reali:
   - CLI uv riconosciuta (bin dir finta + `headroom.exe`/`headroom` secondo `platform`) e aggiornata: `uv tool upgrade headroom-ai` chiamato, `headroomCli` = `{version:'0.45.0', changed:true}`;
   - eseguibile fuori dalla bin dir e fuori dalla tools dir → `{version:null, changed:false}` e nessun upgrade;
   - interprete sotto `<tools dir>/headroom-ai/...` riconosciuto;
   - release `v1.0.0` → `error` con `/cambia major/` e nessun upgrade;
   - upgrade con stato 1 → `changed:false`, `error` presente, `version:'0.44.0'`;
   - `startSync` applica FSR (chiamata pip presente, riusa lo schema del test FSR esistente) e non chiama `rtk`.
   Il test esistente su `sessionApply` deve restare valido.
3. `DIPENDENZE.md`: aggiorna in italiano la riga 3 (introduzione) e le righe Headroom e FastSkillRetrieval della tabella. `caronte start`, prima di avviare il proxy, aggiorna FSR, il runtime Headroom del progetto e la CLI Headroom installata con uv (release stabile, stessa major). Una CLI installata in altro modo resta al suo gestore. L'hook SessionStart continua ad applicare solo ECC e RTK e segnala gli altri. Frasi brevi, stesso stile.

## Fuori perimetro

`.claude/**` (riservato all'orchestratore), `install.cjs`, `fsr-setup.cjs`, `headroom-setup.cjs`, `auto-update.cjs`, `README*.md`, `TECHNICAL.md`, `GUIDA.md`, la wiki in `.caronte/`, `previous-files.json`, impostazioni.

## Verifica

`node --test tests/dependencies.test.cjs`, eseguito solo tramite `node .claude/routing/delivery.cjs check <REVIEW_ID>`.

## Esito

Scrivi `.icm/deps-autoupdate/01_start/output/deps-autoupdate-001/handoff.md` appena il test mirato passa: file modificati, esito per criterio (soddisfatto / non soddisfatto / non verificato con prova), esito del test, ostacoli.
