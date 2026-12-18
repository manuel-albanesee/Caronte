# Handoff 06_distribuzione (ptc-locale-001)

## Log (Keep a Log)
- Added: `tests/ptc-local-install.test.cjs` (4 test: kitAsset, installazione + validate + matcher Bash + idempotenza, conflitto runner personalizzato, aggiornamento da revisione Git su copia temporanea del kit).
- Changed: `install.cjs`: `kitAsset` accetta il prefisso `tools/ptc-local/`; l'installazione da checkout percorre anche `tools/ptc-local` (saltato se la cartella manca nel kit, per le copie finte di routing.test).
- Changed: `auto-update.cjs`: il pathspec di `snapshotAt` include `tools/ptc-local`.
- Changed: `GUIDA.md`: sezione "PTC locale" (versione invariata).
- Fixed: `GUIDA.md`: `--expect <hash>` confronta l'hash dell'output (E_EXPECT se differisce), non l'hash del piano. Test non rilanciati (solo documentazione).

## Rosso -> verde
- Rosso: `node --test tests/ptc-local-install.test.cjs` 4 fail su 4 prima dell'implementazione.
- Verde: test di install 4/4. Comando mirato completo (5 file): 111 tests, 106 pass, 0 fail.
- Un rosso intermedio in routing.test.cjs (walk su `tools/ptc-local` assente in un kit finto) corretto con il controllo di esistenza.

## Divergenze
- Il matcher e gli hook finiscono in `.claude/settings.local.json`, non in `settings.json`; il test lo legge da lì.
- Nessun export nuovo: il test di aggiornamento usa `installFromCheckout` su una copia git del kit.

## Limiti
- Una cartella `tools/` già presente nel progetto utente può collidere: se `tools/ptc-local/ptc-local.cjs` esiste ed è diverso c'è un conflitto, non una migrazione.

## Orchestratore
- Diff letto su install.cjs (prefisso `tools/ptc-local/` in kitAsset, walk condizionato), auto-update.cjs (pathspec di snapshotAt), GUIDA.md (sezione PTC locale; corretta in revisione la frase su `--expect`, che riguarda l'hash dell'output) e test nuovo.
- Suite completa `node --test tests/*.test.cjs`: 497 pass, 0 fail, 10 skipped.
- crapper prima e dopo:

  | Funzione | Prima | Dopo |
  |---|---|---|
  | kitAsset | 6,0 | 7,0 |
  | install | 307,9 | 303,3 |
  | snapshotAt | 19,6 | 19,6 |

  install e snapshotAt erano già sopra soglia prima della fase e non peggiorano; il refactoring resta fuori perimetro.
- Mutator non eseguito.

## Correzione per il mutator
- Azione: in `tests/ptc-local-install.test.cjs` la copia del kit usa `dereference: true` in `fs.cpSync`; filtro su `.git`, `node_modules`, `target` invariato.
- Motivo: nelle copie di lavoro del mutator la root e `tests/` sono symlink; senza dereferenziazione il commit li registrava come link e `snapshotAt` falliva («File Caronte non regolare»), rendendo rosso il baseline.
