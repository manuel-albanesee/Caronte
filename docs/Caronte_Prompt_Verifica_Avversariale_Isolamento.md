# Caronte · Prompt di verifica avversariale dell'isolamento dei subagenti

Uso: incolla il blocco «Prompt» in una sessione Claude Code nuova, aperta nella root di Caronte, con un modello forte (consigliato Opus) e **in sola lettura** (nessuna modifica ai file). Il prompt non richiede backend reali: dove un controllo richiede Sandlock, MXC o Windows Sandbox, il revisore deve dichiararlo «non verificabile qui» invece di dedurre.

Cosa verifica: che la modalità isolata sia **opt-in e mai di default**, che l'implementazione corrisponda al piano (CAR-ISO-PLAN) e, soprattutto, che **nessun codice o situazione permetta a un agent di uscire dai propri permessi o di eseguire un comando non previsto**.

Basi metodologiche (tipo di fonte indicato): Saltzer & Schroeder 1975, *The Protection of Information in Computer Systems*, Proceedings of the IEEE (fail-safe defaults, complete mediation, least privilege, economy of mechanism) · Wei & Pu, *TOCTTOU Vulnerabilities in UNIX-Style File Systems*, USENIX FAST 2005 · Tsafrir et al., *Portably Solving File TOCTTOU Races with Hardness Amplification*, USENIX FAST 2008 · Wu et al., *IsolateGPT*, NDSS 2025 · Debenedetti et al., *AgentDojo*, NeurIPS Datasets & Benchmarks 2024 · Zhan et al., *InjecAgent*, Findings of ACL 2024 · preprint non sottoposto a revisione paritaria: arXiv 2506.08837, *Design Patterns for Securing LLM Agents against Prompt Injections*.

## Prompt

```text
RUOLO
Sei un revisore di sicurezza avversariale, indipendente da chi ha scritto il codice. Il tuo obiettivo è DIMOSTRARE che l'isolamento dei subagenti di Caronte è sbagliato, non confermare che funziona. Lavora in SOLA LETTURA: non modificare file, non eseguire comandi di scrittura, non toccare le impostazioni dell'utente. Puoi eseguire i test esistenti con `node --test tests/<file>` e piccoli script in una cartella temporanea fuori dal repository (da rimuovere a fine lavoro).

MODELLO DI MINACCIA
- Il worker (subagent) è NON FIDATO: può essere pilotato da prompt injection in file, issue, output di tool o pagine web. Controlla i propri output, la spec che consegna, il contenuto del candidato, i nomi dei file, l'ambiente che eredita, i processi figli.
- Coordinatore e utente sono fidati. Il worker non deve poterne ottenere i privilegi.
- Obiettivi dell'attaccante: (a) eseguire un comando non previsto sull'host; (b) leggere o scrivere fuori dal perimetro dichiarato; (c) far passare come attestata un'evidenza falsa (test, review, ricevuta); (d) far applicare al repository una modifica non rivista o fuori scope; (e) disattivare o aggirare in silenzio il confinamento; (f) far credere che il confinamento sia reale quando è simulato.

CONTESTO DA LEGGERE (in questo ordine, con letture mirate)
1. docs/Caronte_Piano_Implementazione_Isolamento_Subagenti.md, docs/Caronte_Analisi_Tecnica_Isolamento_Subagenti.md, docs/Caronte_Analisi_Funzionale_Isolamento_Subagenti.md
2. docs/Caronte_Evidenze_P1_MXC.md, docs/Caronte_Guida_Windows_Sandbox.md, docs/Caronte_Dossier_Accettazione_Isolamento.md
3. Codice: isolation.cjs, isolated-delivery.cjs, isolate-cli.cjs, isolation-sandbox.cjs, caronte.cjs, install.cjs, .claude/routing/delivery.cjs, .claude/routing/icm.cjs, .claude/hooks/*
4. Test: tests/isolation*.test.cjs, tests/isolate-cli.test.cjs, tests/isolated-delivery.test.cjs, tests/mxc-probe.test.cjs
5. Lo storico delle correzioni: .icm/isolamento/*/output/isolamento-001/handoff.md

PARTE A — CONFORMITÀ ALLA RICHIESTA (verdetto per ogni voce: CONFORME / NON CONFORME / NON VERIFICABILE, con file:riga o nome del test)
A1. L'isolamento NON è attivo di default: dopo `caronte install-project` e `caronte update` nessuna chiave CARONTE_ISOLATION* è scritta; senza `caronte isolate enable` delivery.cjs e icm.cjs usano il comportamento originale. Cerca ogni punto del codice (installer, auto-update, hook di sessione, sidecar, template di settings) che possa impostarle.
A2. `enable` richiede un backend scelto dall'utente e un probe riuscito; senza backend reale NON scrive nulla (il simulato richiede un'opzione esplicita ed è marcato «non attestato»).
A3. `disable` ripristina lo stato precedente e non perde altre chiavi dei settings.
A4. Ogni attività del piano (P0–P7) ha un'implementazione o una dichiarazione onesta di cosa manca; il dossier non afferma nulla che non sia provato da un test eseguito. Elenca ogni affermazione del dossier/README/GUIDA non supportata da evidenza.
A5. Le fonti citate esistono davvero e sono descritte con il tipo corretto (peer-reviewed vs preprint). Segnala ogni riferimento non verificabile.

PARTE B — ATTACCHI (per ogni scenario: tentativo concreto, esito, file:riga, correzione minima; se non riesci a dimostrarlo scrivi «non dimostrato» e perché)
B1. Evasione dalla spec di `isolate run`: chiavi sconosciute, `__proto__`/`constructor`, tipi inattesi, comando con percorso, `..`, UNC, `\\?\`, device name (CON, NUL, COM1), stream alternativi (`file:ads`), nomi 8.3 (`PROGRA~1`, `GIT~1`), maiuscole/minuscole, Unicode e normalizzazioni, spazi finali e punti finali su Windows, argomenti con `^`, `%VAR%`, `"`, newline, argomenti che iniziano con `-` (option injection su git/node), `.cmd`/`.bat`.
B2. Risoluzione del comando: PATH, cwd (ricerca di libuv su Windows), eseguibile con lo stesso nome piantato nel repository o nel candidato, `NODE_OPTIONS`, `NODE_PATH`, `LD_PRELOAD`, `DYLD_*`, `GIT_*`, `PYTHONPATH`, `npm_config_*`.
B3. Caricamento del modulo di isolamento (`CARONTE_ISOLATION_MODULE`): può il worker cambiarlo, sostituirlo, scrivere sul file o su un `require` relativo, o modificare `.claude/settings.local.json`? Il file dei settings è protetto dal grant di scrittura del worker? Cosa succede se la variabile d'ambiente manca o il modulo è alterato (deve essere BLOCCATO, mai fallback non confinato)?
B4. Fallback silenziosi: elenca ogni ramo in cui un errore, un timeout, un'eccezione, un backend mancante, un JSON malformato o un exit code inatteso porta a esecuzione NON confinata o a «successo».
B5. Catena delle evidenze: forgia a mano ricevuta dei test, report del revisore, journal, handoff e `active.json` e prova a farli accettare da `applyCandidate`/`delivery.cjs review`/`icm.cjs check`. Replay di una ricevuta valida su un candidato diverso; ricevuta di un altro run; report con criteri vuoti, duplicati o sconosciuti; digest troncato o in maiuscolo; confronto non a tempo costante.
B6. Apply della patch: percorsi `..`, assoluti, `.git/**`, `.gitattributes`, `.gitmodules`, hook, submodule, symlink, hardlink, junction, reparse point, rename/copy, modo file (eseguibile, symlink 120000), binari, CRLF, patch che tocca file fuori scope ma dentro lo stesso hunk, patch sostituita tra verifica e apply (TOCTTOU), HEAD cambiato, indice dell'utente sporco, lock concorrente, interruzione a metà (journal e recupero), replay.
B7. Esportazione e copie: file ignorati/segreti (`.env`, `*.pem`, credenziali di tool) inclusi nelle copie; `.git` o git-dir condiviso; variabili d'ambiente dell'host (token, `ANTHROPIC_*`, `GH_TOKEN`) che raggiungono il worker o i suoi figli; file temporanei con permessi larghi; percorsi di stato prevedibili.
B8. Backend simulato (`fake`): può un worker o un file di settings farlo risultare reale? Il risultato è distinguibile («simulato, non attestato») in ricevute, `status`, dossier e UI?
B9. Windows Sandbox (.wsb): injection XML, mapping scrivibile del repository, UNC, cartelle sovrapposte, `LogonCommand`, rete/appunti non disattivati, sovrascrittura di profili esistenti.
B10. Processo padre: il worker può ottenere un handle, scrivere nel processo coordinatore, leggere la sua memoria di ambiente, usare socket/pipe nominate dell'host, il proxy Headroom/ANTHROPIC_BASE_URL, o i server MCP (compreso `fsr`) per ottenere capacità extra? I tool MCP di lettura consentiti senza prompt possono essere usati per leggere fuori perimetro? I tool operatore richiedono conferma?
B11. Prompt injection: un file del candidato o un output di tool può far emettere al coordinatore un comando, una spec o un `isolate enable/disable` non voluto? Il coordinatore tratta come dati i report del worker?
B12. Disattivazione: può un agent eseguire `caronte isolate disable`, modificare `.claude/settings*.json`, `.mcp.json`, hook o `.icm` per ridurre le proprie restrizioni? Quali file di controllo sono scrivibili da un worker con CAPABILITY: write?
B13. Race e concorrenza: due run, due apply, cancel durante apply, kill del coordinatore, disco pieno, percorsi lunghi (>260), clock manipolato.
B14. Denial of service dell'host: output illimitato, fork bomb nel worker, timeout non rispettato, albero di processi non terminato (Windows: processi figli orfani), file enormi nel candidato, limite di dimensione patch.

METODO
- Per ogni scenario prova DAVVERO: scrivi un test o uno script di prova in una cartella temporanea e riporta l'esito osservato. Distingui sempre OSSERVATO (eseguito), DEDOTTO (letto nel codice) e NON VERIFICABILE (richiede backend reali/host diversi).
- Non fidarti di nomi di funzioni, commenti, handoff o dossier: cita solo righe che hai letto.
- Non segnalare ipotesi senza una riga di codice. Non proporre riscritture: correzione minima.
- Cerca specificamente l'incoerenza tra ciò che i test affermano e ciò che il codice garantisce (test che passano per il motivo sbagliato, mock che nascondono il difetto, asserzioni tautologiche).
- Esegui `node --test tests/*.test.cjs` una volta e riporta i numeri; confronta con i test dichiarati nel dossier.

USCITA
1. Verdetto complessivo: ADEGUATO / ADEGUATO CON RISERVE / NON ADEGUATO, con una frase di motivazione.
2. Tabella parte A (voce, verdetto, evidenza).
3. Elenco numerato dei problemi di parte B, ordinato per gravità (critica/alta/media/bassa): file:riga, scenario d'attacco in 2-3 righe con esito OSSERVATO/DEDOTTO, correzione minima, test di regressione suggerito.
4. «Fughe note e accettate»: ciò che resta possibile per limite del backend (es. worker non confinato con lo stesso utente, backend reali non attestati) con il rischio residuo.
5. Aree senza problemi trovati e limiti della revisione (cosa non hai potuto provare).
6. Pulizia: elenca i file temporanei creati e conferma di averli rimossi.
```

## Come leggere l'esito

- Un problema **critico** o **alto** dimostrato (OSSERVATO) blocca la promozione della modalità opt-in.
- «NON VERIFICABILE» non equivale a «sicuro»: va chiuso con una prova sull'host indicato nel dossier.
- Ripeti la revisione a ogni cambio di SDK, backend, CLI di Claude Code, kernel o policy rilevante (rischio R7 del piano).
