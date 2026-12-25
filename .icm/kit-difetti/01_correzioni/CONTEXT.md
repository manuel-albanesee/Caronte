# 01_correzioni - quattro difetti del kit

Un solo compito: correggere D1-D4 e l'aggiornamento senza falsi conflitti, con test mirati e documentazione breve. Run `kit-difetti-001`, profilo `implementazione-sonnet`, classe `sviluppo`. Metodo ub-mode: test prima (TDD), poi codice piccolo e puro dove possibile. Percorsi fuori dalla sezione Inputs relativi alla root del repository; comandi dalla root.

## Chi scrive cosa
`delivery.cjs plan` rifiuta i file `.claude/routing/*` nel piano del worker. Quindi `.claude/routing/delivery.cjs` (D1) e `.claude/routing/CONSEGNA.md` (riga di documentazione) li modifica il coordinatore prima della delega, secondo le sezioni D1 e Process 4 di questo contratto. Il worker scrive tutto il resto, compreso `tests/delivery-node-ts.test.cjs`; non tocca i due file di `.claude/routing/`, li legge soltanto, e se A1-A5 o A13 falliscono per il codice di `delivery.cjs` si ferma e lo riporta nell'handoff.

## Inputs
- Riferimento (sola lettura): `../../../rtk-setup.cjs` (configureRtk/prepareRtk, removeStandaloneRtk)
- Riferimento (sola lettura): `../../../tools/ub-quality/ub-quality.cjs` (richiede `.claude/routing/quality-receipt.cjs`)
- Riferimento (sola lettura): `../../../docs/Caronte_Autopilota.md`
- Riferimento (sola lettura): `../../../.claude/routing/quality-receipt.cjs`
- Riferimento (sola lettura): `../../../tests/ptc-v3-install.test.cjs` (deve restare verde senza modifiche)
- Riferimento (sola lettura): `../../../tests/autopilot-install.test.cjs` (C1 impone gli hash precedenti in `sidebarHashes`; deve restare verde senza modifiche)

Da modificare dal worker (output della fase, leggili per intervalli mirati): `install.cjs` (`kitAsset` righe 15-28, `known` righe 89-92, ramo `configureRtk`/`automatic` righe 220-227; `updateProject` in `auto-update.cjs:143` chiama sempre `applyCheckout` con `configureRtk` null e `automatic` true), `auto-update.cjs` (`snapshotAt`, riga 35 circa), `previous-files.json`, `tests/ptc-local-install.test.cjs` (righe 25-29).

Non caricare: `tools/caronte-bench/`, `.icm/bench-kit/`, altre catene `.icm/*`, cartelle `output/` o `.state-*` di altri run.

## Decisioni (gia' prese e verificate, non ridiscuterle)

### D1 - test node TypeScript in delivery
- In `.claude/routing/delivery.cjs`, runner `node`: il suffisso ammesso diventa `/\.[cm]?[jt]s$/i` (accetta `.js .cjs .mjs .ts .cts .mts`; rifiuta `.tsx` e `.jsx`).
- Helper puro esportato `nodeTypeScriptFlags(file, features = process.features, version = process.versions.node)`:
  - `[]` per file js, oppure se `features.typescript` e' attivo (truthy);
  - `['--experimental-strip-types']` per Node da 22.6 a 22.17 compresi;
  - altrimenti `throw` con messaggio che contiene `22.18`.
- I flag vanno inseriti negli argomenti del runner node prima di `--test`. Per i file js gli argomenti restano identici byte per byte a oggi.

### D2 - permessi rtk (modulo nuovo `rtk-permissions.cjs`)
Scelta: modulo nuovo e piccolo alla radice, `rtk-permissions.cjs`, non dentro `rtk-setup.cjs`. Motivo: `rtk-setup.cjs` (267 righe) mescola rete, eseguibili e hook; funzioni pure isolate tengono basso il CRAP, limitano il mutator a un file piccolo e si testano senza fixture. Costo accettato: `install.cjs` lo richiede staticamente, quindi va aggiunto alle liste di file copiati nelle fixture di `tests/auto-update.test.cjs` (righe 56-58, `updaterFiles`) e `tests/routing.test.cjs` (righe 375-378, `copyKitFiles`); solo quella riga, nessun'altra modifica a questi due test.

Esporta `RTK_ALLOW` (14), `RTK_ASK` (6), `applyRtkPermissions(settings)`, `removeRtkPermissions(settings)` e `rtkConfigured(settings)`:
- Unione idempotente in `settings.permissions.allow` e `settings.permissions.ask`: conserva ordine e regole dell'utente, nessun duplicato, seconda chiamata senza modifiche. Liste non array: errore come fa oggi `install.cjs` per `permissions.ask`.
- Rimozione: toglie solo le regole esatte delle due liste; non crea mai `permissions`, `allow` o `ask` se assenti; lascia intatte le altre regole.
- Funzione pura esportata `rtkConfigured(settings)`: vera solo se in `settings.hooks.PreToolUse` esiste l'hook coordinatore con `args[0] === '${CLAUDE_PROJECT_DIR}/.claude/hooks/gateguard-rtk.cjs'` e `args[2]` stringa non vuota, e `settings.env.CARONTE_RTK_EXECUTABLE === args[2]`. Motivo: hook ed env sono scritti insieme solo quando configureRtk riesce; il solo hook puo' restare da un'installazione precedente fallita, la sola env puo' essere stantia. Nessuna lettura del disco.
- Regola in `install.cjs`, valutata dopo il blocco `configureRtk`/`automatic` (righe 220-227):
  - `configureRtk` presente con `status.executable && !status.error`: applica;
  - `configureRtk` presente con `status.error` o senza `status.executable`: rimuove (scelta conservativa: senza RTK funzionante nessuna regola `rtk ...` resta consentita senza conferma; la prossima installazione riuscita le riaggiunge);
  - ramo `automatic` senza `configureRtk` (aggiornamento automatico di `updateProject`): applica se `rtkConfigured(settings)`, altrimenti rimuove. Cosi' un aggiornamento automatico non cancella i permessi di un progetto con RTK configurato;
  - nessuno dei casi sopra (installazione manuale senza RTK): nessuna modifica ai permessi.

`RTK_ALLOW` (esatte, 14):
```text
Bash(rtk git status:*)
Bash(rtk git log:*)
Bash(rtk git show:*)
Bash(rtk git ls-files:*)
Bash(rtk git diff:*)
Bash(node .claude/routing/delivery.cjs plan:*)
Bash(node .claude/routing/delivery.cjs review:*)
Bash(node .claude/routing/delivery.cjs handoff:*)
Bash(rtk node .claude/routing/delivery.cjs plan:*)
Bash(rtk node .claude/routing/delivery.cjs review:*)
Bash(rtk node .claude/routing/delivery.cjs handoff:*)
Bash(rtk proxy node .claude/routing/delivery.cjs plan:*)
Bash(rtk proxy node .claude/routing/delivery.cjs review:*)
Bash(rtk proxy node .claude/routing/delivery.cjs handoff:*)
```

`RTK_ASK` (esatte, 6):
```text
Bash(rtk git *--ou*)
Bash(git *--ou*)
Bash(rtk node .claude/routing/delivery.cjs apply:*)
Bash(rtk node *delivery.cjs apply:*)
Bash(rtk proxy node .claude/routing/delivery.cjs apply:*)
Bash(rtk proxy node *delivery.cjs apply:*)
```
Prova gia' fatta con Claude Code reale: plan e letture passano; `--output`/`--outpu`, apply, check, discard, git push, `rtk proxy node -e` e comandi concatenati chiedono conferma. `review` esegue solo git con `--no-ext-diff`. Non aggiungere altre regole.

### D3/D4 - asset extra del kit
- `kitAsset` (in `install.cjs`) ammette in piu' i soli file esatti `tools/ub-quality/ub-quality.cjs` e `docs/Caronte_Autopilota.md`, tramite un `Set` esportato (o equivalente esportato). Niente prefissi.
- `install` li pianifica con `planAsset` se esistono nel kit (stesso trattamento di conflitti e backup degli altri asset).
- `auto-update.cjs` `snapshotAt`: aggiunge i due percorsi all'elenco di `git ls-tree` (oggi `.claude`, `tools/ptc-local`, `CLAUDE.md`, `previous-files.json`), cosi' lo snapshot li include.
- `tests/ptc-local-install.test.cjs` righe 25-29: `tools/ub-quality/ub-quality.cjs` esce dalla lista dei rifiutati (ora e' ammesso); restano rifiutati `tools/ptc-poc/ptc-runner.cjs`, `tests/ptc-local.test.cjs`, `tools/ptc-localx/a.cjs`. Aggiorna il titolo del test di conseguenza.

### Aggiornamento senza falsi conflitti
- `previous-files.json`: nessun gruppo nuovo. I due sha256 si aggiungono agli elenchi esistenti di `sidebarHashes` (lo impone `tests/autopilot-install.test.cjs` C1, che cerca gli hash precedenti in `sidebarHashes`):
  - `sidebarHashes[".claude/routing/delivery.cjs"]` include `c7f3bf47291162c83f4dc4be542677d2edd0d5a9be83aea87bbb0c6f8a949407` (sha256 della versione in HEAD, verificato);
  - `sidebarHashes[".claude/routing/CONSEGNA.md"]` include `2989af55f89205d68eb014a7a43951c936906e70680f2b32b202ed86cf79d2a8` (sha256 in HEAD, verificato; serve perche' la fase lo modifica).
  Gli hash gia' presenti negli elenchi restano; nessuna chiave `benchKitHashes`.
- `install.cjs`: il comportamento di `known` resta invariato (legge gia' gli elenchi di `sidebarHashes` tramite i gruppi esistenti); nessun gruppo aggiunto all'elenco dei gruppi.

## Process
1. Se un input manca, fermati e dillo.
2. Scrivi prima i test (falliscono), poi il codice. Per D1 il codice e' gia' scritto dal coordinatore: i test lo verificano.
   - `tests/delivery-node-ts.test.cjs`: A1-A5 su `nodeTypeScriptFlags` e sul comando del runner node; A13 in progetto temporaneo.
   - `tests/rtk-allow.test.cjs`: A6-A8b e `rtkConfigured` su `rtk-permissions.cjs`; A9a-A9d su `install()`.
   - `tests/kit-extra-assets.test.cjs`: A10-A12.
   - aggiorna `tests/ptc-local-install.test.cjs` (D3/D4) e le due liste fixture (D2).
3. Fixture sempre in directory temporanee (`fs.mkdtempSync(os.tmpdir())`), copie con `fs.cpSync(..., { recursive: true, dereference: true })`, `t.after` per pulire. I test devono funzionare con root che contiene symlink (il mutator li usa con `--preserve-symlinks`): nessuna lettura di file reali via runner PTC, nessun percorso assoluto fisso.
4. Documentazione, solo queste righe:
   - `.claude/routing/CONSEGNA.md` (la scrive il coordinatore prima della delega): una riga: i test node `.ts/.mts/.cts` sono ammessi; richiedono Node 22.18+ (su 22.6-22.17 il runner aggiunge `--experimental-strip-types`); `.tsx/.jsx` restano a vitest/jest.
   - `CHANGELOG.md`: una voce in testa con D1-D4.
   - `README.it.md` e `README.md`: nota breve sui permessi rtk aggiunti (letture git e plan/review/handoff di delivery senza conferma; `--output`, apply e scritture chiedono conferma).
5. Esegui solo i test mirati del verify (sotto). Non eseguire la suite completa ne' i tool di qualita': li lancia l'orchestratore.
6. Scrivi l'handoff (Keep a Log: azioni e motivi).

## Criteri di accettazione
- A1 `.test.ts`, `.test.mts`, `.test.cts` accettati; nessun flag se `features.typescript` e' attivo.
- A2 Node `22.10.0` con `typescript: false` -> `['--experimental-strip-types']`, posto prima di `--test`.
- A3 Node `22.5.0` (e qualsiasi versione < 22.6 o >= 22.18 senza supporto attivo) -> errore che contiene `22.18`.
- A4 `.test.tsx` (e `.jsx`) rifiutato dal runner node con l'errore esistente `File test/progetto inadatto a node`.
- A5 file `.js/.cjs/.mjs`: argomenti identici a oggi (`--test`, `--test-reporter=tap`, selettore opzionale, file).
- A6 unione idempotente: regole dell'utente conservate in ordine, nessun duplicato, seconda applicazione senza cambi.
- A7 rimozione delle sole regole esatte; settings senza `permissions`/`allow`/`ask` restano senza quelle chiavi.
- A8 nessuna regola di `RTK_ALLOW` contiene `apply`, `check`, `discard`, `remove`, `--ou`, ne' un `*` fuori dal suffisso finale `:*`; `RTK_ALLOW` ha esattamente 14 voci uniche.
- A8b dopo l'applicazione `ask` contiene le 6 regole di `RTK_ASK` e tutte le regole preesistenti.
- A9 `install()` su progetto temporaneo, tre casi piu' l'idempotenza:
  - A9a `configureRtk` finto che restituisce `{ executable: <percorso>, error: null }`: regole presenti in `.claude/settings.local.json`; seconda installazione uguale senza modifiche (`summary.changed` non include `settings.local.json`).
  - A9b `automatic: true` senza `configureRtk`, su un progetto gia' installato come in A9a (hook coordinatore ed env coerenti): le 20 regole restano.
  - A9c `automatic: true` senza `configureRtk`, su un progetto senza hook coordinatore (o con env diversa da `args[2]`): le 20 regole vengono rimosse, le regole dell'utente restano.
  - A9d `configureRtk` finto che restituisce `{ executable: <percorso>, error: '...' }` (e il caso senza `executable`): le 20 regole vengono rimosse, le regole dell'utente restano.
- A10 dopo l'installazione `tools/ub-quality/ub-quality.cjs` e `docs/Caronte_Autopilota.md` nel progetto sono identici al kit; `node tools/ub-quality/ub-quality.cjs --check` nel progetto parte senza `Cannot find module` (l'esito dei tool esterni non conta).
- A11 lo snapshot di `auto-update.cjs` (`snapshotAt` su un repository git temporaneo) include i due file.
- A12 `previous-files.json` non ha la chiave `benchKitHashes` e i due sha256 sopra stanno negli elenchi `sidebarHashes` dei rispettivi file; un progetto con il `delivery.cjs` di HEAD (hash sopra) si aggiorna senza conflitto; lo stesso file con un byte alterato da' ancora `Conflitto, file personalizzato`. `tests/autopilot-install.test.cjs` resta verde senza modifiche.
- A13 in un progetto temporaneo un piano reale con un test `.test.ts` (runner `node`) supera `delivery.cjs plan` e `check` sul Node corrente; se il Node corrente non supporta TypeScript il test si salta con motivo esplicito, non passa a vuoto.

## Casi negativi da coprire
Hook coordinatore presente ma `CARONTE_RTK_EXECUTABLE` assente o diversa (A9c); `configureRtk` in errore con regole gia' presenti (A9d); `.tsx`/`.jsx` col runner node; Node 22.5; Node 22.18+ con `typescript` disattivato; `permissions.allow` non array; rimozione su settings vuoti; regola dell'utente identica a una di `RTK_ALLOW` (non duplicata, rimossa solo se esatta); `tools/ub-quality/x.log`, `docs/altro.md`, `tools/ptc-poc/ptc-runner.cjs` rifiutati da `kitAsset`; `delivery.cjs` alterato -> conflitto.

## Esclusioni
- Fuori perimetro: `tools/caronte-bench/`, `.icm/bench-kit/` (misura congelata), `.claude/routing/policy.json` e ogni policy, branch `main`, release, `package.json`.
- Il worker non modifica `.claude/routing/delivery.cjs` ne' `.claude/routing/CONSEGNA.md` (li scrive il coordinatore, vedi Chi scrive cosa). Nessun file oltre agli output del manifest. In `tests/auto-update.test.cjs` e `tests/routing.test.cjs` solo l'aggiunta di `rtk-permissions.cjs` alle liste fixture.
- Nessuna altra regola di permesso oltre alle 20 elencate; nessun prefisso in `kitAsset`.

## Outputs
- Codice: `.claude/routing/delivery.cjs` (coordinatore, prima della delega), `rtk-permissions.cjs` (nuovo), `install.cjs`, `auto-update.cjs`, `previous-files.json`.
- Test: `tests/delivery-node-ts.test.cjs`, `tests/rtk-allow.test.cjs`, `tests/kit-extra-assets.test.cjs` (nuovi), `tests/ptc-local-install.test.cjs`, `tests/auto-update.test.cjs`, `tests/routing.test.cjs`.
- Documentazione: `.claude/routing/CONSEGNA.md` (coordinatore, prima della delega), `CHANGELOG.md`, `README.it.md`, `README.md`.
- Handoff: `output/kit-difetti-001/handoff.md` con file toccati, azioni e motivi, esito dei test mirati, criteri A1-A13 con il test che li copre, mutanti attesi o equivalenti noti.

## Check
L'orchestratore, dopo la revisione del diff, esegue `node .claude/routing/icm.cjs check .icm/kit-difetti/run.json 01_correzioni`, che lancia dalla root:

```text
node --test tests/delivery-node-ts.test.cjs tests/rtk-allow.test.cjs tests/kit-extra-assets.test.cjs tests/ptc-local-install.test.cjs tests/ptc-v3-install.test.cjs tests/autopilot-install.test.cjs tests/auto-update.test.cjs tests/routing.test.cjs
```
(timeout 300000 ms). Fallisce finche' i tre test nuovi mancano o un criterio non e' soddisfatto. Poi crapper e mutator sui soli file di codice del piano, con questi test come test command.
