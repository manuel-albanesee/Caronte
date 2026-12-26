# Fase 01_docs: coerenza della documentazione tecnica con il codice

Comandi dalla root del progetto. Run `doc-coerenza-001`, base Git `8a6ec4d`, branch `claude/project-thread-8vk9qd`. Manifest: `../run.json`.

## Obiettivo

Correggere in `TECHNICAL.md`, `GUIDA.md` e `INSTALL_PROMPT.md` le frasi che contraddicono il codice e la policy: l'orchestratore non tiene i compiti piccoli (delega sempre), il percorso leggero esiste accanto alla catena ICM, FastSkillRetrieval richiede Python 3.13, i dati FSR stanno in `.caronte/.fsr`.

## Input

Riferimento (fatti che giustificano le modifiche, non si modificano):

- `../../../fsr-setup.cjs`: `pythonCheck` accetta solo `(3, 13)`; con `root`, `paths` usa `caronteHome.fsrHome(root, env)`.
- `../../../install.cjs`: chiama `planFsr({ root })`, quindi l'installazione usa `.caronte/.fsr`.
- `../../../.claude/routing/caronte-home.cjs`: `fsrHome(root)` vale `<root>/.caronte/.fsr` senza `FSR_HOME`.
- `../../../.claude/routing/policy.json`: `coordinator.balanced` e `coordinator.strict` hanno `maxEditLines` e `maxEditFiles` a 0.
- `../../../tests/regole-sviluppo.test.cjs`: test mirato della fase (legge anche `GUIDA.md`).

Lavoro (output della fase, si modificano): `../../../TECHNICAL.md`, `../../../GUIDA.md`, `../../../INSTALL_PROMPT.md`.

Fuori perimetro: `CLAUDE.md` e i README (già corretti o modificabili in seguito), ogni altro file, l'opzione `--changed` di `tools/ub-quality/ub-quality.cjs`.

## Processo

Modifiche decise da decisione-opus, da applicare alla lettera (testo attuale -> testo nuovo). Ogni sostituzione tocca una sola occorrenza.

M1, `TECHNICAL.md` riga 39:

```text
ATTUALE: and small or deterministic tasks stay with the orchestrator instead of being delegated for nothing.
NUOVO: and every task is delegated, even a small one: the orchestrator never edits files itself, and small work takes the light path (`LAVORO_LEGGERO` with a delivery plan) instead of a full ICM chain.
```

M2, `TECHNICAL.md`, sezione «How it works»: l'intero contenuto del blocco mermaid (tra la riga di apertura del blocco mermaid e la riga di chiusura) diventa esattamente:

```text
flowchart TD
    A["Orchestrator scopes the request"] --> B{"Plan size?"}
    B -->|Within light-path thresholds| C["Light delivery plan (LAVORO_LEGGERO)"]
    B -->|Larger, or chain chosen| D["ICM stage (ICM_RUN / ICM_STAGE)"]
    C --> E["Worker edits and tests"]
    D --> E
    E --> F["Git diff and test receipt"]
    F --> G["Verification and user summary"]
```

M3, `TECHNICAL.md` riga 88: `Python 3.11+` -> `Python 3.13 (required by FastSkillRetrieval)`

M4, `TECHNICAL.md` riga 126, tre sostituzioni:

```text
write delegations need `ICM_RUN`/`ICM_STAGE`, -> write delegations need an ICM stage (`ICM_RUN`/`ICM_STAGE`) or, within the light-path thresholds, `LAVORO_LEGGERO` with a delivery plan (`REVIEW_ID`),
into `~/.fsr/venv` -> into `.caronte/.fsr/venv`
so `~/.fsr/index/claude` -> so `.caronte/.fsr/index/claude`
```

M5, `GUIDA.md` riga 7: `Python 3.11+` -> `Python 3.13 (richiesto da FastSkillRetrieval)`

M6, `INSTALL_PROMPT.md` riga 11: `Python 3.11+` -> `Python 3.13 (required by FastSkillRetrieval)`

Motivi: `fsr-setup.cjs` accetta soltanto Python 3.13 e FSR è obbligatorio (Headroom accetta 3.11+, quindi 3.13 soddisfa entrambi); `policy.json` ha `maxEditLines` e `maxEditFiles` a 0, quindi il coordinatore non modifica file; `install.cjs` chiama `planFsr({ root })`, che usa `.caronte/.fsr`.

Ruoli: il worker (`implementazione-sonnet`, classe `sviluppo`) modifica solo i tre file ed esegue solo il test mirato `node --test tests/regole-sviluppo.test.cjs`. Il coordinatore rivede il diff Git dei tre file, scrive l'handoff ed esegue `check`.

Qualità: esenzione da crapper, dryer e mutator. Motivo: sola documentazione, nessun file di codice tra gli output.

## Output

- `../../../TECHNICAL.md`, `../../../GUIDA.md`, `../../../INSTALL_PROMPT.md` con M1-M6 applicate.
- `output/doc-coerenza-001/handoff.md`, scritto dal coordinatore: esito, file cambiati dal diff, esito del test mirato, log di azioni e motivi.

## Criteri di accettazione

- C1: nessun testo dice che l'orchestratore implementa o tiene i compiti piccoli.
- C2: i tre file chiedono Python 3.13.
- C3: `TECHNICAL.md` riga 126 cita `ICM_RUN`/`ICM_STAGE`, `LAVORO_LEGGERO` e `REVIEW_ID` e i percorsi `.caronte/.fsr`.
- C4: nessun altro file cambia (controllo del coordinatore sul diff) e `tests/regole-sviluppo.test.cjs` passa.

## Check

`node .claude/routing/icm.cjs check .icm/doc-coerenza/run.json 01_docs` esegue il `verify` del manifest: un solo comando `node -e` senza shell che fallisce se in `TECHNICAL.md` manca una frase nuova di M1, M3, M4 o il blocco mermaid non coincide con M2; se restano «stay with the orchestrator», «Orchestrator implements», «|Small task|», «Python 3.11+» o «~/.fsr/» in `TECHNICAL.md`, o «Python 3.11+» in `GUIDA.md` e `INSTALL_PROMPT.md`; se mancano le frasi di M5 e M6; se `fsr-setup.cjs` non richiede più `(3, 13)`, `install.cjs` non chiama più `planFsr({ root })` o `fsrHome` non usa `.caronte/.fsr`; se `maxEditLines`/`maxEditFiles` non sono 0; se l'handoff manca o è vuoto; se `tests/regole-sviluppo.test.cjs` (eseguito con `spawnSync`) fallisce. Sui file della base `8a6ec4d` il verify fallisce.
