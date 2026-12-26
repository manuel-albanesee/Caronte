# Fase 04_modulo: modulo autopilot.cjs (logica pura e CLI)

Comandi dalla root. Percorsi in backtick relativi alla root.
- Piano: [../01_piano/output/autopilota-001/piano.json](../01_piano/output/autopilota-001/piano.json), voce `stages["04_modulo"]` e `decisions`.
- Disegno: [../input/disegno.md](../input/disegno.md), sezione 1 (comandi, doppia prova, impronta, stato, algoritmo Stop in 11 passi, elenco dei test) e sezione 4.

## Obiettivo
Implementare `.claude/routing/autopilot.cjs`, che contiene tutta la logica dell'autopilota. L'hook (05) resta un adattatore sottile.

## Input
- `.icm/autopilota/01_piano/output/autopilota-001/piano.json`
- `.icm/autopilota/input/disegno.md`
- `.claude/routing/quality-receipt.cjs` (02, sola lettura)
- `.claude/routing/icm.cjs` (sola lettura, per `status`/`next` e il formato del manifest)
- `.claude/routing/file-context.cjs` (sola lettura: lettura del transcript e criterio del record utente reale alla riga ~72)

## Output (uniche scritture ammesse)
Worker, `implementazione-sonnet`, Sonnet 5.5 medium, TDD:
- `.claude/routing/autopilot.cjs` (nuovo): funzioni esportate e CLI `status | fingerprint <manifest> | off`. `fingerprint` stampa anche la riga completa `autopilota approva <manifest> <impronta8>`, perché il coordinatore la mostri in chat a un utente senza terminale.
- `tests/autopilot.test.cjs` (nuovo)

Orchestratore:
- `.icm/autopilota/04_modulo/output/quality.json`, `review.json`
- `.icm/autopilota/04_modulo/output/autopilota-001/handoff.md`

05 non potrà modificare `autopilot.cjs`. Se servono cambi, si torna a questa fase, la cui ricevuta va rifatta. Esporta quindi tutto quello che serve all'hook.

## Evidenze da usare come fixture (inline nei test, senza leggere transcript reali)
Le forme sotto sono state osservate su transcript registrati con CLI 2.1.351.
- Prompt reale: `{type:"user", origin:{kind:"human"}, message:{role:"user", content:"<stringa>"}}`.
- Handback di un subagent: `origin.kind:"peer"`, `isMeta:true`.
- Notifica di task in background: `origin.kind:"task-notification"`, senza `isMeta` e senza `sourceToolAssistantUUID`. Il contenuto inizia con `<task-notification>` e contiene `<tool-use-id>toolu_…</tool-use-id>`.
- Riassunto di compattazione: `isCompactSummary:true`.
- Il tool_use `Agent` con `input.run_in_background:true` produce `waiting`. Lo stato torna attivo solo con la notifica dello stesso `tool-use-id`.
- Record di sistema `stop_hook_summary`: `preventedContinuation`, `stopReason`, `hookCount`, `hookErrors`.

L'approvazione vale solo se il prompt dell'evento combacia con la regex `^autopilota (approva \S+ [0-9a-f]{8}|stato|stop)$` su tutto il testo e se l'ultimo record utente reale del transcript ha lo stesso testo e `origin.kind === "human"` (quando `origin` è presente). Task-notification, handback e compattazione non approvano mai. `autopilota stop` e `off` funzionano da chiunque.

## Punti «non verificato» (primo stadio di codice utile: questo)
Nell'handoff, per ogni punto non verificato della sezione 4 del disegno, scrivi una riga in una tabella. Ogni riga dà l'esito («verificato su forma registrata» oppure «non verificabile senza sessione: rischio dichiarato»), la fixture o il test che lo copre e il comportamento sicuro scelto. I punti sono:
- limite di blocchi consecutivi;
- Esc;
- `session_id` alla ripresa;
- campo `prompt`;
- marcatori per prompt pianificati o cross-sessione;
- campo di background;
- formato della notifica.

Non avviare sessioni Claude. Il comportamento sicuro di default è non proseguire: `paused`, mai `done` se `status.next` non è nullo.

## Controllo statico del verify in approvazione
Vale per ogni fase di codice, cioè una fase con un output la cui estensione è in `SUPPORTED` di `tools/ub-quality/ub-quality.cjs`, oppure con `"code": true`.

Nomi usati sotto:
- `dir` è `path.posix.dirname(contract)` dopo aver sostituito `\` con `/` (es. `.icm/bench-kit/02_lavori`).
- `runDir` è `path.posix.dirname(dir)` (es. `.icm/bench-kit`).
- `id` è `path.posix.basename(dir)` (es. `02_lavori`).
- «Normalizzare» un percorso vuol dire sostituire `\` con `/` e togliere le `/` finali. Ogni confronto sotto avviene tra valori normalizzati.

La fase deve avere tra gli output `<dir>/output/quality.json` e `<dir>/output/review.json`. Il suo verify deve avere `command === "node"` e rispettare una di queste due forme.

- **(a) Forma diretta.** Tutte e tre le condizioni:
  - `args[0]` vale `.claude/routing/quality-receipt.cjs`;
  - `args[1] === "check"`;
  - `args[2]` vale `dir`.

  Gli argomenti successivi sono liberi (es. `--tests …`).
- **(b) Wrapper `node -e`.** `args.length === 2`, `args[0]` è `-e` oppure `--eval`, e il testo `S = args[1]` soddisfa tutte le quattro condizioni:
  1. `S` contiene la sottostringa `quality-receipt.cjs`;
  2. tra i letterali di `S` c'è `check`;
  3. tra i letterali c'è `dir`, oppure ci sono sia `id` sia `runDir`. Questo copre la directory composta da costanti, come `O+STAGE`;
  4. nessun letterale è uguale alla `dir` o all'`id` di un'altra fase dello stesso manifest.

  I letterali di `S` si estraggono con questa espressione regolare. Il letterale è il primo gruppo catturato definito, anche se vuoto: stringhe tra apici singoli o doppi su una riga, e template literal senza `${`. Poi si normalizzano come percorsi.

  ```
  /'((?:[^'\\\n]|\\.)*)'|"((?:[^"\\\n]|\\.)*)"|`([^`$\\]*)`/g
  ```

  Un letterale più lungo che contiene il percorso di un'altra fase (es. `01_protocollo/output/bench-kit-001/protocol.json`, letto come input) non cita quella fase. Conta solo l'uguaglianza esatta.

Esempi:
- In bench-kit, 02_lavori ha questi letterali:
  - `const O='.icm/bench-kit/'`;
  - `const STAGE='02_lavori'`;
  - `const QR='.claude/routing/quality-receipt.cjs'`;
  - `execFileSync(process.execPath,[R(QR),'check',O+STAGE])`.

  È forma (b) valida, perché `id` e `runDir` sono entrambi tra i letterali.
- In questa catena, 04_modulo è in forma (a); 02, 03, 05 e 07 sono in forma (b).
- Una fase di codice il cui verify non cita `quality-receipt.cjs` viene rifiutata.
- Un wrapper che cita `.icm/autopilota/05_hook` dentro la fase 03 viene rifiutato. Non soddisfa la condizione 3 e viola la 4.

Una fase di codice che non rispetta né (a) né (b) fa rifiutare l'approvazione. Il messaggio elenca le fasi e il motivo: output mancanti, nessuna forma valida oppure la condizione di (b) violata.

In forma (b) il controllo sul testo non prova che il check venga davvero eseguito. La garanzia viene da due fatti:
- L'elenco delle fasi in forma (b) viene mostrato all'utente in due punti:
  - la CLI `fingerprint <manifest>` stampa, subito prima della riga `autopilota approva …`, la riga `verify wrapper (forma b): <id1>,<id2>,…`, oppure `verify wrapper (forma b): nessuno`;
  - il messaggio che conferma l'approvazione ripete la stessa riga.
- L'impronta congela manifest e contratti, quindi un verify cambiato dopo l'approvazione porta a `off`.

Se il controllo statico fallisce, `fingerprint` esce con codice diverso da 0, stampa le fasi rifiutate con il motivo e non stampa la riga di approvazione.

## Test mirati
Casi obbligatori del controllo statico in `tests/autopilot.test.cjs`, con manifest inline:
- forma (a) accettata;
- forma (b) accettata, sia con la `dir` letterale sia con `runDir` e `id` in costanti separate (`O='.icm/bench-kit/'`, `STAGE='02_lavori'`, `O+STAGE`);
- fase di codice con verify senza `quality-receipt.cjs` rifiutata;
- wrapper che cita la directory di un'altra fase rifiutato;
- `fingerprint` che stampa `verify wrapper (forma b): …` e, se il controllo fallisce, esce con codice diverso da 0 senza la riga di approvazione.

`node --test tests/autopilot.test.cjs`. Fixture in `fs.mkdtempSync(os.tmpdir())`, con un repository Git temporaneo per l'impronta che richiede Git pulito (`git diff --quiet HEAD --`). Niente rete. Il test funziona con una root che contiene symlink.

## Procedura di qualità (orchestratore, dopo la revisione del diff; comandi dalla root)
Le forme esatte delle CLI e dei campi sono quelle fissate da `piano.json`. Dove differiscono da quanto scritto qui, vale il piano.
1. Prerequisito: crapper e mutator installati in `UB_TOOLS_DIR` (default `~/.caronte/ub-tools`). `node tools/ub-quality/ub-quality.cjs --check` dice cosa manca. Se mancano i tool, il controllo di qualità resta aperto e la fase non si chiude.
2. Revisione: il coordinatore legge il diff dei file della fase, test compresi, poi registra `node .claude/routing/quality-receipt.cjs review .icm/autopilota/04_modulo <file della fase>`. Il comando produce `output/review.json` con commit base, diff e sha256 dei file.
3. Ricevuta: in Bash `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/autopilota/04_modulo/output/quality.json --test-command "<testCommand del piano>" <file di codice della fase>`. In PowerShell imposta prima `$env:NODE_OPTIONS`. Il mutator è limitato ai file di codice della fase.
4. Ogni mutante sopravvissuto nel codice toccato si elimina con un test (si torna al worker) oppure si motiva come equivalente in `review.json`, nel formato del piano. Una funzione toccata con CRAP>=10 si rifattorizza: si torna al worker, la soglia non si abbassa.
5. `node .claude/routing/icm.cjs check .icm/autopilota/run.json 04_modulo`.

Il worker esegue solo i test mirati del piano. Non lancia la suite completa né i tool di qualità, e non scrive `quality.json`/`review.json`.

## Verifica (manifest)
`node .claude/routing/quality-receipt.cjs check .icm/autopilota/04_modulo --tests tests/autopilot.test.cjs`

## Criterio di arresto
Test mirato verde e solo i due file creati. Se serve un file in più, rispondi BLOCCATO.
