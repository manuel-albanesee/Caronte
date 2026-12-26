# Fase 01_unione: il checkout Headroom si unisce alla cartella creata dal kit

Comandi dalla root. Percorsi in backtick relativi alla root. Commit di base: `ad2151fef648afdb95516b03d887feecba0b1d8a`.
- Evidenza, causa e autorizzazione dell'utente: [../input/evidenza.md](../input/evidenza.md).

## Obiettivo
`node install.cjs <progetto> --ecc-full` riesce su un progetto nuovo. Quando la cartella di destinazione di un repository contiene solo le sottocartelle che il kit stesso crea, il checkout si unisce voce per voce invece di essere rinominato sopra la cartella. Un'installazione già fallita (cartella con sole `workspace` e `config`, senza `.git`) si ripara alla riesecuzione. Il rollback non cancella mai i dati dell'utente in `workspace` e `config`.

## Scelta e alternative scartate
Scelta: unire il checkout nella cartella esistente solo se questa non ha `.git` e contiene esclusivamente le voci dichiarate dalla spec in `shared`. Solo la spec di Headroom dichiara `shared: ['workspace', 'config']`, i basename delle cartelle create da `ensureCaronteDir`. Funziona anche su Windows: si rinominano singole voci verso nomi assenti, non una cartella sopra una cartella esistente.

Scartate:
- Creare le sottocartelle più tardi in `.claude/routing/caronte-home.cjs`: non ripara le installazioni già fallite, non copre chi ha usato il proxy prima di `--ecc-full` con dati reali in `workspace`, e tocca un modulo condiviso dal runtime.
- Unire in qualunque cartella senza `.git`: cambierebbe il comportamento di ECC (`ecc-setup.cjs`, `.claude/skills/ecc`) mescolando file estranei dell'utente nel checkout.
- Spostare temporaneamente `workspace` e `config`: più passi di I/O e più punti di rottura, senza vantaggi.

Fuori perimetro: `install.cjs`, `.claude/routing/caronte-home.cjs`, versioni, revisioni e percorsi delle spec.

## Input (sola lettura)
- `.icm/headroom-install-merge/input/evidenza.md`
- `install.cjs` (ordine `ensureCaronteDir` riga 238, `applyRepositories` riga 256; non si modifica)
- `.claude/routing/caronte-home.cjs` (`ensureCaronteDir`, `headroomPaths`; non si modifica)
- `ecc-setup.cjs` (`repairManagedEccRuntime` usa `planRepository`; la spec ECC non dichiara `shared`; non si modifica)
- `.claude/routing/quality-receipt.cjs`
- `tools/ub-quality/ub-quality.cjs`

## Output (uniche scritture ammesse)
Worker `ecc-tdd-guide` (TDD, ub-mode):
- `repository-setup.cjs`
- `headroom-setup.cjs`
- `tests/repository-setup.test.cjs` (nuovo)

Orchestratore:
- `.icm/headroom-install-merge/01_unione/output/review.json`, `quality.json` (generati dagli strumenti)
- `.icm/headroom-install-merge/01_unione/output/headroom-install-merge-001/handoff.md` (Esito, Azioni e motivi, Limiti, Ripresa)

Se serve un file in più, il worker risponde BLOCCATO.

## Modifiche per funzione
`headroom-setup.cjs`:
- Spec (righe 11-17): aggiungere `shared: ['workspace', 'config']`.
- `module.exports` (riga 180): esportare anche `spec` come `repositorySpec`, per il test. Nessuna altra modifica.

`repository-setup.cjs`:
- Nuova `mergeable(folder, spec)`: false se esiste `folder/.git`; altrimenti true se ogni voce di `fs.readdirSync(folder)` sta in `spec.shared ?? []`.
- `planRepository` (riga 28): `const installed = entry && !mergeable(folder, spec) ? inspect(folder, spec) : null;`.
- Nuova `placeCheckout(checkout, folder, record)`: se la cartella non esiste, `mkdirSync` del genitore, `renameSync(checkout, folder)` e `record.created = true`; altrimenti `renameSync` di ogni voce del checkout nella cartella e `record.entries.push(nome)` dopo ciascuna.
- `applyRepositories`: prima di qualunque spostamento, controllo di collisione su tutti i checkout; se una voce del checkout esiste già nella cartella di destinazione si lancia un errore e non si sposta nulla. `moved` diventa un elenco di record `{ plan, created, entries }`, con `push` del record prima di `placeCheckout`. Il ciclo dei report (riga 75) usa `record.plan`.
- Nuova `rollback(moved)`: per un record `created` cancella la cartella; altrimenti cancella solo le voci in `entries`. Sostituisce il ciclo a riga 80.
- `module.exports` invariato salvo eventuali funzioni nuove esportate per il test, motivate nell'handoff.

## Criteri di accettazione
- C1: Checkout pianificato prima di ensureCaronteDir e poi applicato: riesce, contiene .git e pyproject.toml, workspace/dati.txt resta intatto.
- C2: Cartella con sole workspace e config senza .git: planRepository restituisce planned e applyRepositories completa l'installazione.
- C3: Errore dopo lo spostamento (atomicWrite che lancia): rollback rimuove solo le voci del checkout, workspace e config restano con i dati.
- C4: Voce del checkout già presente nella cartella: errore prima di qualunque spostamento, cartella invariata.
- C5: Cartella senza .git con voci estranee, oppure spec senza shared: planRepository lancia ancora 'non riconosciuto'.
- C6: repositorySpec.shared coincide con i basename di headroomPaths(root).workspace e .config.

## Casi di test
File `tests/repository-setup.test.cjs`, runner `node --test`, nessuna rete. Fixture in `fs.mkdtempSync(os.tmpdir())` passata per `fs.realpathSync`; i test funzionano con una root che contiene symlink (`cpSync` con `dereference: true` se si copia qualcosa; nessuna lettura di file reali del repository via runner PTC).
- Remote locale: `git init`, `pyproject.toml` con `name = "headroom-ai"`, commit con `-c user.name=... -c user.email=... -c commit.gpgsign=false`, tag leggero `v1`. Spec di test: `repository` uguale al percorso locale, `release: 'v1'`, `revision` uguale allo SHA del tag, `location` relativa alla root di test, `validate` come quella di Headroom, `shared` copiato da `repositorySpec`. Ipotesi da confermare alla prima esecuzione: il clone `--depth=1` da percorso locale ignora la profondità con un avviso ma esce con stato 0.
- C1 (rosso oggi, ENOTEMPTY a riga 64): `planRepository`, poi `ensureCaronteDir` (o la creazione equivalente di `workspace/dati.txt` e `config`), poi `applyRepositories`.
- C2 (rosso oggi, «non riconosciuto» righe 28 e 19): cartelle `workspace` e `config` create prima di `planRepository`.
- C3: la root ha `git init` perché `exclude` sia valorizzato (righe 31-35); `atomicWrite` lancia un errore.
- C4: il remote contiene una cartella `workspace/` di primo livello.
- C5: cartella con `altro.txt`; e spec senza `shared` con cartella contenente solo `workspace`.
- C6: confronto tra `repositorySpec.shared` e i basename di `headroomPaths(root).workspace` e `.config`.

## Ordine ub-mode
1. Scrivere prima i test C1-C6 ed eseguirli: C1 e C2 devono risultare rossi sul codice attuale; riportare nell'handoff del worker il messaggio di errore osservato.
2. Solo dopo, la correzione minima in `repository-setup.cjs` e `headroom-setup.cjs` fino a test verdi.
3. Poi rifinire (farlo bene) senza cambiare comportamento: funzioni piccole, CRAP sotto 10.

Il worker esegue solo `node --test tests/repository-setup.test.cjs`. Non lancia la suite completa né i tool di qualità e non scrive `review.json`, `quality.json` o l'handoff.

## Qualità (orchestratore, dopo la revisione del diff)
1. `node tools/ub-quality/ub-quality.cjs --check`: se mancano crapper o mutator il controllo resta aperto.
2. Letto il diff dei tre file, `node .claude/routing/quality-receipt.cjs review .icm/headroom-install-merge/01_unione` (con `--equivalent <id>:<motivo>` solo per mutanti equivalenti motivati).
3. `NODE_OPTIONS="--preserve-symlinks --preserve-symlinks-main" node tools/ub-quality/ub-quality.cjs --run --receipt .icm/headroom-install-merge/01_unione --test-command "node --test tests/repository-setup.test.cjs" repository-setup.cjs`
4. Ogni funzione toccata di `repository-setup.cjs` ha CRAP sotto 10; nessun mutante sopravvissuto non motivato. Altrimenti si torna al worker, la soglia non si abbassa. `headroom-setup.cjs` cambia solo nella configurazione della spec e nell'export, senza logica: esente dal mutator per questo motivo.
5. Prova reale finale del coordinatore: `node install.cjs <progetto> --ecc-full` in una directory temporanea con HOME nuova; atteso exit 0 con ECC, Headroom 0.44.0, FSR e RTK installati. Esito, durata e versione di Node nell'handoff.
6. Handoff, poi `node .claude/routing/icm.cjs check .icm/headroom-install-merge/run.json 01_unione`.

## Verifica (manifest)
`node .claude/routing/quality-receipt.cjs check .icm/headroom-install-merge/01_unione --tests tests/repository-setup.test.cjs`

## Criterio di arresto
Worker: test mirati verdi dopo averli visti rossi (C1, C2) e soli i tre file di output modificati. Fase: ricevuta di qualità valida, prova reale di installazione con exit 0 registrata nell'handoff e `check` in pass.
