# Fase 01_piano: piano di consegna dell'autopilota (decisione-opus)

Comandi dalla root del repository. I percorsi in backtick sono relativi alla root; i link sono relativi a questa cartella.
Il disegno approvato è [../input/disegno.md](../input/disegno.md). Fanno base le sezioni 1, 3 e 4; la 2 è contesto.

## Obiettivo
Scrivi il piano di consegna delle fasi 02-07 di questa catena: file esatti, test mirati, comando di test e criteri di accettazione, più le decisioni tecniche lasciate aperte dal disegno. Il piano è la sola fonte di contenuto tecnico per i worker. I worker non reinterpretano il disegno: dove il piano tace, si fermano con BLOCCATO.

## Ruolo e scrittura
- Profilo `decisione-opus`, classe `decisione`. Il profilo ha soltanto strumenti di lettura.
- La risposta di Opus contiene il JSON completo di `piano.json` e il testo dell'handoff.
- Il coordinatore li registra senza modificarli. È ammesso perché «il coordinatore registra i risultati dei worker in sola lettura». Scrive:
  - `.icm/autopilota/01_piano/output/autopilota-001/piano.json`
  - `.icm/autopilota/01_piano/output/autopilota-001/handoff.md`
- Se il JSON non passa il verify, si torna a decisione-opus con l'errore stampato. Il coordinatore non corregge a mano.

## Input del manifest
- `.icm/autopilota/input/disegno.md`
- `.claude/routing/icm.cjs`: formato manifest, `status`/`gate`/`check`, ricevute.
- `.claude/routing/file-context.cjs`: alla riga ~72 c'è il criterio del record utente reale nel transcript.

Le letture di riferimento qui sotto non sono input del manifest. Ogni file ha una sola fase scrivente, e una fase successiva che li modifica farebbe decadere la ricevuta di 01. Leggile comunque, mirate:
- `.claude/hooks/coordinator-stop.cjs`, `.claude/routing/policy.cjs` (`stopCheck`, `markBaseline`, uso di `event.prompt` intorno alla riga 437)
- `tools/ub-quality/ub-quality.cjs`, `install.cjs` (kitAsset, righe 85-95 con gli hash precedenti), `previous-files.json`
- `tests/coordinator-stop.test.cjs`, `tests/ub-quality.test.cjs`, `tests/ptc-v3-install.test.cjs`, `tests/routing.test.cjs`
- `CLAUDE.md`, `.claude/skills/sviluppo-icm/SKILL.md`, `.claude/skills/ub-mode/SKILL.md`

## Fatti accertati (dall'architetto, letture del repository e dei transcript registrati, CLI 2.1.351)
1. Prompt utente reale nel transcript: record `type:"user"` con `origin.kind:"human"` e contenuto stringa. Il campo `event.prompt` di UserPromptSubmit è già usato in `policy.cjs` e `suggest-skills.cjs`, quindi è VERIFICATO.
2. Record che non sono dell'utente:
   - handback dei subagent: `origin.kind:"peer"`, `isMeta:true`;
   - notifiche di task in background: `origin.kind:"task-notification"`, non isMeta, senza `sourceToolAssistantUUID`, con contenuto che inizia con `<task-notification>` e contiene `<tool-use-id>toolu_…</tool-use-id>`;
   - riassunti di compattazione: `isCompactSummary:true`.

   Il criterio di `file-context.cjs:72` da solo NON esclude le task-notification. Per approvare serve `origin.kind === "human"` quando il campo `origin` è presente.
3. L'input del tool Agent contiene `run_in_background` (VERIFICATO). Una delega in background va abbinata alla sua notifica tramite `tool-use-id`.
4. Esistono record di sistema `stop_hook_summary` con `preventedContinuation`, `stopReason`, `hookCount`, `hookErrors`.
5. Non risultano verificati:
   - un limite di blocchi Stop consecutivi;
   - il comportamento di Esc;
   - la stabilità di `session_id` alla ripresa;
   - marcatori per prompt pianificati o cross-sessione.
6. `stopCheck` in `.claude/routing/policy.cjs` esce subito con `if (event.agent_id || event.stop_hook_active) return null;`. Il disegno toglie `|| event.stop_hook_active` (fase 03).
7. `tests/ptc-v3-install.test.cjs` confronta `git diff --name-only c6d3983` con il working tree, filtrato per kitAsset. `coordinator-stop.cjs`, `policy.cjs` e le skill non sono cambiati da c6d3983. Toccarli (fasi 03, 05, 06) rende rosso quel test fino a 07_kit, che lo fissa all'intervallo `c6d3983..9b69fd9`.
8. `install.cjs` distribuisce `.claude/**` (escluse le impostazioni) e `tools/ptc-local/`. `tools/ub-quality` NON è distribuito. `CLAUDE.md` del kit è un blocco a marcatori sostituito all'aggiornamento e non richiede chiavi di hash.
9. In questo ambiente i tool ub (`~/.caronte/ub-tools`) non sono installati. L'orchestratore li installa in `UB_TOOLS_DIR` prima dei check delle fasi di codice (`node tools/ub-quality/ub-quality.cjs --check` stampa i comandi).

## Vincoli che il piano deve rispettare
- Ogni file ha una sola fase scrivente. I file di ogni fase sono esattamente gli output non `.icm/` del manifest:
  - 02 `.claude/routing/quality-receipt.cjs`, `tests/quality-receipt.test.cjs`, `tools/ub-quality/ub-quality.cjs`, `tests/ub-quality.test.cjs`
  - 03 `.claude/routing/policy.cjs`, `tests/coordinator-stop.test.cjs`
  - 04 `.claude/routing/autopilot.cjs`, `tests/autopilot.test.cjs`
  - 05 `.claude/hooks/coordinator-stop.cjs`, `tests/autopilot-hook.test.cjs`
  - 06 `CLAUDE.md`, `docs/Caronte_Autopilota.md`, `.claude/skills/sviluppo-icm/SKILL.md`, `.claude/skills/ub-mode/SKILL.md`
  - 07 `install.cjs`, `previous-files.json`, `tests/ptc-v3-install.test.cjs`, `tests/autopilot-install.test.cjs`

  Se una decisione richiede un file in più, rispondi BLOCCATO indicando il file: serve una revisione della catena, non un'aggiunta nel piano.
- Una fase non modifica input né output di una fase prerequisito. In particolare 05 non tocca `autopilot.cjs` né `policy.cjs`, e 07 non tocca file di 02-06.
- CRAP: ogni funzione toccata (nuova o con righe cambiate nel diff della fase rispetto al commit base registrato in `review.json`) ha CRAP<10. Le funzioni preesistenti non toccate non bloccano anche se superano la soglia. Il check confronta il diff con il punto di partenza; non applica soglie globali.
- Il check di `quality-receipt.cjs` ha la forma `check <dir-fase> --tests <file...>`. Esegue `node --test` sui file indicati, verifica che il comando di test registrato in `quality.json` li copra e deriva gli output di codice della fase da `<dir-fase>/../run.json`. Ogni output di codice della fase deve comparire nella ricevuta con sha256 uguale al file corrente (CRLF normalizzato) e nel diff di `review.json`.
- L'approvazione arriva solo da un prompt dell'utente (`autopilota approva <manifest> <impronta8>` su tutto il prompt, doppia prova `event.prompt` più ultimo record utente reale con `origin.kind:"human"`). `autopilota stop` e lo spegnimento valgono da chiunque.
- Quando Claude Code interrompe i blocchi Stop consecutivi, l'autopilota passa a `paused` con un messaggio esplicito («Claude Code ha interrotto la continuazione automatica…»). È `done` solo quando `icm.cjs status` dà `next` nullo.
- L'utente spesso non ha un terminale. La CLI `fingerprint <manifest>` stampa anche la riga completa `autopilota approva <manifest> <impronta>`, pronta perché il coordinatore la mostri in chat.
- Verify e test multipiattaforma (Windows e Linux, Node 22 e 24): niente shell, pipe o `&&`, solo `process.execPath`/`execFileSync`, fixture in directory temporanee (`fs.mkdtempSync`, `cpSync` con `dereference:true`). I test non leggono transcript reali né avviano sessioni Claude: le fixture sono inline e modellate sui fatti 1-4.
- Il mutator gira con `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main"`. I test usati come test command devono funzionare con una root che contiene symlink.
- Worker di sviluppo: Sonnet 5.5 medium (02, 04, 05, 07 `implementazione-sonnet`; 03 `ecc-tdd-guide`). 06 `implementazione-haiku`, solo documentazione, esente dai tool di qualità.

## Regola vincolante: controllo statico del verify in approvazione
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

## Output: schema di piano.json (verificato dal verify)
```json
{
  "runId": "autopilota-001",
  "stages": {
    "02_ricevuta": {
      "files": ["..."],
      "tests": ["tests/....test.cjs"],
      "testCommand": "node --test tests/....test.cjs",
      "criteria": [{ "id": "C1", "text": "criterio verificabile, almeno 20 caratteri" }],
      "steps": ["sequenza TDD consigliata"],
      "noQualityReason": null
    }
  },
  "decisions": {
    "crapBaseline": "come check individua commit base e funzioni toccate, e come tratta un crapper con exit non zero dovuto a funzioni preesistenti non toccate",
    "stopLimit": "come si rileva che Claude Code ha interrotto i blocchi Stop e cosa scrive lo stato paused",
    "ubQualityDistribution": "se tools/ub-quality va distribuito dal kit (07 tocca solo install.cjs) oppure resta nel repository",
    "logLocation": "dove ub-quality --receipt salva i log di crapper e mutator e come ne registra lo sha256",
    "humanPromptWhileOn": "effetto di un prompt umano che non è un comando mentre l'autopilota è on (pausa o prosecuzione) e perché",
    "approvalCli": "forma esatta dell'output di fingerprint e della riga di approvazione da mostrare in chat",
    "eventEvidence": "per ogni punto non verificato del disegno, sezione 4: come 04 lo verifica su eventi registrati, oppure rischio dichiarato in docs"
  }
}
```
- `stages` contiene esattamente 02_ricevuta, 03_stopcheck, 04_modulo, 05_hook, 06_doc e 07_kit.
- `files` coincide con gli output non `.icm/` del manifest.
- `tests` contiene percorsi `tests/*.test.cjs` esistenti o prodotti dalla catena, tutti citati in `testCommand`, che inizia con `node --test `.
- Ogni fase ha almeno 3 criteri con id `C<n>` univoci.
- `noQualityReason` è una stringa di almeno 20 caratteri solo in 06_doc; nelle altre fasi vale null.
- Ogni decisione è una stringa di almeno 30 caratteri.

Contenuti minimi dei criteri:
- 02: i casi CRAP del check:
  - una funzione non toccata con CRAP 15 passa;
  - una funzione nuova con CRAP 12 fallisce;
  - una funzione toccata con CRAP 9 passa;
  - una funzione toccata con CRAP 10 fallisce.

  Poi i casi di rifiuto:
  - sha di un file cambiato dopo la ricevuta;
  - un output di codice della fase assente dalla ricevuta;
  - un test di `--tests` non coperto da `testCommand`;
  - un log con sha diverso;
  - mutanti sopravvissuti non motivati;
  - una directory senza ricevute.

  Infine: `ub-quality --run --receipt` registra file e sha256, test command, exit code, sha dei log, CRAP per funzione e sopravvissuti. `tests/ub-quality.test.cjs` copre `--receipt` senza eseguire i tool reali.
- 03: `stopCheck` gira anche con `stop_hook_active:true` e resta disattivo con `agent_id`. I test esistenti di `tests/coordinator-stop.test.cjs` vengono adeguati, non rimossi.
- 04: gli 11 passi dell'algoritmo Stop del disegno, con:
  - limite di continuazioni 2×fasi+2, `maxTokens` 3000000 e stalli;
  - impronta (sha256 di manifest e contratti in ordine, Git pulito, scadenza 24 h);
  - controllo statico delle fasi di codice secondo la sezione «Regola vincolante: controllo statico del verify in approvazione». I criteri di 04 coprono almeno quattro casi:
    - forma diretta accettata;
    - wrapper `node -e` accettato, anche con directory composta da costanti come `O+STAGE`;
    - fase di codice senza richiamo a `quality-receipt.cjs` rifiutata;
    - wrapper che cita la directory di un'altra fase rifiutato;
  - stampa della riga `verify wrapper (forma b): …` in `fingerprint` e nella conferma di approvazione;
  - attesa di una delega in background (`waiting`) con abbinamento tramite `tool-use-id`;
  - rifiuto dell'approvazione da task-notification, handback, compattazione e prompt non esatto;
  - `off`/`stop` da chiunque.
- 05: l'hook legge i comandi su UserPromptSubmit e chiama l'autopilota su Stop solo se `stopCheck` non ha bloccato. Fail-open sugli errori. Stato `paused` con messaggio quando un blocco non produce continuazione. Mai `done` con `next` non nullo.
- 06: i rischi dichiarati (sezione `## Rischi`) e le stringhe controllate dal verify di 06.
- 07:
  - `previous.autopilotHashes?.[rel]` tra gli hash noti in `install.cjs`;
  - `autopilotHashes` in `previous-files.json` con gli hash a 9b69fd9 dei file kit modificati dalla catena;
  - test ptc-v3 fissato a `c6d3983..9b69fd9`;
  - nuovo `tests/autopilot-install.test.cjs` con ORIGIN 9b69fd9 contro il working tree.

## Handoff
`handoff.md` (almeno 200 caratteri) riassume le decisioni e i motivi, le ipotesi distinte dai fatti, i rischi residui e, per fase, il punto di ripresa.

## Verifica
`node -e` dalla root: valida `piano.json` rispetto al manifest e allo schema sopra, e controlla che `handoff.md` esista. Fallisce se un campo manca, se i file differiscono dal manifest o se una decisione è vuota.

## Criterio di arresto
`piano.json` e `handoff.md` registrati e verify verde. Nessuna modifica a codice, test o documentazione.
