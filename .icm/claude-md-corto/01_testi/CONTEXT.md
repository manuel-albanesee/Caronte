# Fase 01_testi: CLAUDE.md corto, dettaglio spostato e test di tracciabilità

Comandi dalla root del progetto. Run `claude-md-corto-001`, base Git `6ed33f2`, branch `claude/project-thread-pmjyhj`. Manifest: `../run.json`. Unica fase del run (`dependsOn: []`).

## Obiettivo

`CLAUDE.md` passa da 17567 a 10978 byte con il testo integrale deciso da decisione-opus. Le regole che escono da `CLAUDE.md` e non hanno ancora una sede trovano posto in `.claude/routing/CONSEGNA.md` e nella skill sviluppo-icm (aggiunte A, B, C). `previous-files.json` riceve gli hash delle due versioni sostituite (aggiunta D), così l'aggiornamento dei progetti già installati le riconosce. Un nuovo test, `tests/claude-md-corto.test.cjs`, controlla che `CLAUDE.md` resti sotto il tetto e che ogni regola spostata sia presente nella sua sede.

## Input

Lavoro (testi decisi, da applicare alla lettera; non si modificano):

- `../input/claude-nuovo.md`: nuovo `CLAUDE.md` integrale, copia byte per byte del testo di decisione-opus.
- `../input/aggiunte.md`: aggiunte A, B, C (tre blocchi `text`, in quest'ordine) e regola D.
- `../input/test-spec.md`: specifica del nuovo test.

Riferimento (letti dal nuovo test o dal verify, non si modificano):

- `../../../.claude/routing/ICM.md`, `../../../.claude/skills/ub-mode/SKILL.md`, `../../../.claude/skills/ptc-locale/SKILL.md`: sedi di regole già spostate, che il test controlla.
- Test esistenti, da far passare senza modificarli: `../../../tests/protocol-opus-rule.test.cjs`, `../../../tests/regole-sviluppo.test.cjs`, `../../../tests/ptc-local-skill.test.cjs`, `../../../tests/ptc-run-policy.test.cjs`, `../../../tests/ub-quality.test.cjs`, `../../../tests/routing.test.cjs`, `../../../tests/kit-extra-assets.test.cjs`, `../../../tests/autopilot-install.test.cjs`.

Lavoro (output, si modificano): `../../../CLAUDE.md`, `../../../.claude/routing/CONSEGNA.md`, `../../../.claude/skills/sviluppo-icm/SKILL.md`, `../../../previous-files.json`; nuovo `../../../tests/claude-md-corto.test.cjs`.

Fuori perimetro: ogni test esistente sotto `tests/`, i file di riferimento sopra, `.claude/routing/ICM.md`, le skill ub-mode e ptc-locale, i run ICM chiusi, ogni altro file.

## Processo

1. `CLAUDE.md`: sostituisci tutto il contenuto con `../input/claude-nuovo.md` (copia, es. `cp .icm/claude-md-corto/input/claude-nuovo.md CLAUDE.md`).
2. A, in `CONSEGNA.md`: inserisci il primo blocco `text` di `aggiunte.md` (sezione `## Metadati del brief e routing`, due punti elenco e la riga vuota finale) subito prima della riga `## Percorso leggero e debito di qualità`, che resta preceduta da una riga vuota.
3. B, in `CONSEGNA.md`: dopo la riga che termina con `I percorsi sensibili sono esclusi.` lascia una riga vuota, scrivi il secondo blocco come paragrafo su una sola riga, poi la riga vuota già esistente.
4. C, in `.claude/skills/sviluppo-icm/SKILL.md`: in coda alla riga del punto 6, dopo `Verifica la ripresa a freddo leggendo solo catalogo, contratto, manifest e stato.`, aggiungi uno spazio e il terzo blocco, sulla stessa riga.
5. D, in `previous-files.json`: in coda a `sidebarHashes[".claude/routing/CONSEGNA.md"]` e a `sidebarHashes[".claude/skills/sviluppo-icm/SKILL.md"]` aggiungi lo sha256 dei byte di quel file alla base (`git show 6ed33f2:<file>`), se non è già l'ultimo elemento. Alla base nessuno dei due è in coda, quindi si aggiungono entrambi. Nient'altro cambia: stessa formattazione JSON del file.
6. Scrivi `tests/claude-md-corto.test.cjs` secondo `../input/test-spec.md`: `node:test` e `node:assert`, solo `fs` e `path`, percorsi da `path.join(__dirname, '..', ...)`. Il test legge soltanto `CLAUDE.md`, `.claude/routing/CONSEGNA.md`, `.claude/routing/ICM.md` e le skill `sviluppo-icm`, `ub-mode` e `ptc-locale` (`SKILL.md`): il verify lo esegue in una copia temporanea che contiene solo quei file e il test stesso.

Ruoli: il worker (`implementazione-sonnet`, classe `sviluppo`) modifica solo i cinque file di lavoro ed esegue solo il test mirato:

```text
node --test tests/claude-md-corto.test.cjs tests/protocol-opus-rule.test.cjs tests/regole-sviluppo.test.cjs tests/ptc-local-skill.test.cjs tests/ptc-run-policy.test.cjs tests/ub-quality.test.cjs tests/routing.test.cjs tests/kit-extra-assets.test.cjs tests/autopilot-install.test.cjs
```

Se un test esistente fallisce per il nuovo `CLAUDE.md`, il worker si ferma e segnala BLOCCATO con il test e l'asserzione: il testo deciso non si ritocca e i test esistenti non si modificano. Il coordinatore rivede il diff Git, scrive l'handoff ed esegue `check`.

Qualità: esenzione da crapper, dryer e mutator, senza quality-receipt. Motivo: gli output sono documentazione, un elenco di hash in JSON e un file di test; nessun file di codice tra gli output. La significatività del nuovo test la controlla il verify (punto 5 del Check).

## Output

- `../../../CLAUDE.md`, `../../../.claude/routing/CONSEGNA.md`, `../../../.claude/skills/sviluppo-icm/SKILL.md`, `../../../previous-files.json`, `../../../tests/claude-md-corto.test.cjs`.
- `output/claude-md-corto-001/handoff.md`, scritto dal coordinatore: esito, file cambiati dal diff, esito dei test mirati, log di azioni e motivi.

## Criteri di accettazione

- C1: `CLAUDE.md`, con `\r\n` normalizzato in `\n`, è identico a `../input/claude-nuovo.md`.
- C2: `CONSEGNA.md` è la base `6ed33f2` più A e B nei punti indicati, una volta ciascuna, e nient'altro.
- C3: `sviluppo-icm/SKILL.md` è la base più C in coda al punto 6, una volta, e nient'altro.
- C4: `previous-files.json` è la base più i due hash in coda, in quell'ordine di elenco; JSON valido.
- C5: nessun test esistente sotto `tests/` è modificato rispetto alla base.
- C6: il nuovo test passa sui file correnti e fallisce se `CLAUDE.md`, `CONSEGNA.md` o `sviluppo-icm/SKILL.md` tornano alla versione della base.
- C7: passano i nove test elencati nel comando mirato.

## Check

`node .claude/routing/icm.cjs check .icm/claude-md-corto/run.json 01_testi` esegue il `verify` del manifest: un solo comando `node -e`, senza shell, timeout 600000 ms. Fallisce se:

1. `CLAUDE.md` normalizzato differisce da `input/claude-nuovo.md`;
2. `aggiunte.md` non contiene esattamente tre blocchi `text`, oppure `CONSEGNA.md` differisce dalla base (`git show 6ed33f2:<file>`) con A inserita prima di `## Percorso leggero e debito di qualità` e B dopo il primo paragrafo, oppure `sviluppo-icm/SKILL.md` differisce dalla base con C in coda al punto 6; il messaggio indica quante volte compaiono A, B o C e se sono fuori posto;
3. `previous-files.json` non è JSON valido o differisce dalla base con in coda gli sha256 delle due versioni alla base;
4. `git diff --name-only 6ed33f2 -- tests` elenca un file (test esistente modificato o eliminato), o l'handoff manca o è vuoto;
5. il nuovo test manca, non passa in una copia temporanea che contiene solo i file citati al punto 6 del Processo, oppure passa anche quando in quella copia `CLAUDE.md`, `CONSEGNA.md` o `sviluppo-icm/SKILL.md` è la versione della base;
6. fallisce `node --test` sui nove test del comando mirato (timeout 540 s), con le prime righe `not ok` nel messaggio.

Sui file della base `6ed33f2` il verify fallisce al punto 1.
