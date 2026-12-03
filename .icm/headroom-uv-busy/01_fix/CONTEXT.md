# 01_fix — niente `uv tool upgrade` di Headroom mentre è in uso

## Problema osservato

`caronte start --headroom-python` su Windows, con altre sessioni Headroom aperte (proxy sulla porta 8787, `wrap claude`, `mcp serve`, tutti processi `python.exe` sotto `%APPDATA%\uv\tools\headroom-ai\`). `updateUvHeadroom` in `.claude/routing/dependencies.cjs` (righe 249-266) ha eseguito `uv tool upgrade headroom-ai`. uv ha iniziato a disinstallare i pacchetti, poi si è fermato con `failed to remove file ...\cryptography\hazmat\bindings\_rust.pyd: Accesso negato (os error 5)`. L'ambiente è rimasto a metà: `uv pip check` trovava 24 dipendenze mancanti (opentelemetry-api, certifi, packaging, uvicorn...) e `cryptography` senza METADATA. L'avvio successivo è fallito con `ImportError: cannot import name 'metrics' from 'opentelemetry'`. Su Windows i file caricati da un processo non si possono cancellare, quindi un upgrade con processi attivi danneggia l'ambiente invece di fallire in modo pulito. L'orchestratore ha già riparato l'ambiente dell'utente a mano. Questa fase corregge solo il codice.

## Decisioni

1. In `updateUvHeadroom`, solo quando `platform === 'win32'`, dopo il controllo di major e di `apply` e **prima** di `uv tool upgrade`, verifica se ci sono processi in esecuzione dalla cartella del tool. La cartella è `path.join(<stdout di uv tool dir>, 'headroom-ai')`, ottenuta con lo stesso `exec('uv', ['tool', 'dir'], root, 15000)` che usa già `uvManaged`. Il controllo passa da `exec`, così i test lo simulano. Comando: `exec('powershell', ['-NoProfile', '-NonInteractive', '-Command', script], root, 15000)`. Lo script stampa soltanto il numero di processi `Win32_Process` il cui `ExecutablePath` inizia (senza distinzione tra maiuscole e minuscole) con quella cartella seguita da `\`. Usa `Get-CimInstance Win32_Process`. Il percorso entra nello script come stringa PowerShell tra apici singoli, raddoppiando eventuali apici. Il processo `node` di caronte start non è sotto quella cartella, quindi non viene contato.
2. Se il conteggio è > 0, non eseguire l'upgrade. Restituisci `{ version: current, changed: false, pending: candidate.version, error: 'Headroom è in uso da N processi: aggiornamento a X rimandato per non danneggiare l’installazione uv. Chiudi le sessioni Headroom aperte e rilancia caronte start.' }`, con N e X reali.
3. Se il controllo non riesce (stato diverso da 0, stdout non numerico o `uv tool dir` fallito), non eseguire l'upgrade: è la scelta sicura. Restituisci lo stesso oggetto con un errore che dica che non è stato possibile verificare se Headroom è in uso e che l'aggiornamento a X è rimandato.
4. Su piattaforme diverse da win32 il comportamento non cambia: nessuna chiamata a powershell.
5. Se l'upgrade parte e fallisce, aggiungi al messaggio d'errore attuale (che resta compatibile con `/Aggiornamento di Headroom con uv non riuscito/`) l'indicazione di ripristino: `Se Headroom non si avvia più, chiudi le sessioni Headroom ed esegui: uv tool upgrade --reinstall headroom-ai`. Questo comando conserva gli extra del receipt uv; `uv tool install headroom-ai --reinstall` invece li perderebbe.
6. `updateHeadroom` (runtime del progetto), `startSync`, `sync` e `caronte.cjs` non cambiano. Il testo mostrato all'utente nasce già da `describe()` in caronte.cjs usando `error`.

## Fuori perimetro

caronte.cjs, headroom-setup.cjs, DIPENDENZE.md, GUIDA.md, `updateHeadroom`, altri updater.

## Verifica

`node .claude/routing/delivery.cjs check <REVIEW_ID>` (runner node su `tests/dependencies.test.cjs`). In `uvFake` aggiungi l'opzione `running` (default 0) e un'opzione per far fallire la query. Il fake risponde alla chiamata `powershell` con `String(running)`, oppure con stato 1 quando la query deve fallire. I test esistenti devono continuare a passare su Windows e altrove. Nuovi casi, eseguiti solo con `platform: 'win32'` passato esplicitamente in modo che girino su ogni OS:
- con `running: 2` non viene chiamato `uv tool upgrade`; `version` è 0.44.0, `pending` è 0.45.0 e `error` contiene `in uso da 2 processi`;
- con la query fallita non c'è upgrade e l'errore dice che la verifica non è riuscita;
- con `running: 0` l'upgrade avviene e il risultato è `{ version: '0.45.0', changed: true }`;
- lo script powershell inviato contiene la cartella `<tools>\headroom-ai` del fake;
- con `platform: 'linux'` non c'è nessuna chiamata a powershell e l'upgrade avviene;
- se l'upgrade fallisce, l'errore contiene `uv tool upgrade --reinstall headroom-ai`.

## Esito

Da compilare nell'handoff `.icm/headroom-uv-busy/01_fix/output/headroom-uv-busy-001/handoff.md`: file modificati, esito per criterio con prova, risultato del check.
