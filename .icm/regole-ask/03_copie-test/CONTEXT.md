# 03_copie-test - copie parziali del kit nei test con l'hook gateguard-rtk

Run: `.icm/regole-ask/run.json`, base Git `e992ff9`. Precondizione: check di `02_documenti` con
ricevuta valida. Comandi dalla root del progetto.

## Obiettivo
Applicare l'emendamento D9 di [decisione.md](../input/decisione.md): dopo la fase 01
[rtk-setup.cjs](../../../rtk-setup.cjs) richiede
[.claude/hooks/gateguard-rtk.cjs](../../../.claude/hooks/gateguard-rtk.cjs). In un clone vero il
file c'è sempre, ma due copie parziali del kit costruite dai test non lo contengono, e la CI della
PR 65 fallisce. Si aggiunge il file a quelle due copie, come già fatto per i moduli richiesti in
precedenza (per esempio `.claude/routing/caronte-home.cjs`).

## Scelte confermate
- `tests/auto-update.test.cjs`: aggiungere `.claude/hooks/gateguard-rtk.cjs` all'elenco
  `updaterFiles` di `enable()`, con un commento breve come quello di `caronte-home.cjs`. Il ciclo
  esistente crea già le cartelle e il commit di `remote`.
- `tests/formal-doctor.test.cjs`: in `copyKit` copiare anche `.claude/hooks/gateguard-rtk.cjs`
  nella stessa posizione relativa della copia (crea la cartella `.claude/hooks`); aggiornare il
  commento sopra `copyKit`. Basta quel file: `gateguard-rtk.cjs` richiede solo moduli di Node.
- Nessuna asserzione, nessuno `skip` e nessun nome di test cambia; nessun codice di produzione
  cambia. In locale i test di auto-update erano saltati perché al clone mancava la storia Git:
  ora la storia c'è e i 4 test devono girare davvero.

## Chi scrive cosa
Worker implementazione-haiku: solo i file sotto. Cambia solo la preparazione dei test, nessun
codice di produzione: crapper e mutator non si applicano (motivo: nessun file di codice di
produzione tra gli output).

## File esatti
- `tests/auto-update.test.cjs`: `.claude/hooks/gateguard-rtk.cjs` in `updaterFiles`.
- `tests/formal-doctor.test.cjs`: `.claude/hooks/gateguard-rtk.cjs` copiato da `copyKit`.
- `output/regole-ask-001/handoff.md`: file toccati, motivi ed esito dei due test mirati.

Test mirati: `node --test tests/auto-update.test.cjs tests/formal-doctor.test.cjs`.

## Criteri di accettazione
Il verify (in `run.json`) fallisce se, rispetto a `e992ff9`, nel diff di uno dei due test una riga
tolta (o cambiata) contiene `assert` o `skip`, o una riga aggiunta contiene `skip` o `todo`; se il
diff di uno dei due test non aggiunge una riga con `gateguard-rtk.cjs`; se
`node --test --test-reporter=tap` su uno dei due file ha test falliti; se l'uscita TAP di
auto-update contiene `SKIP The legacy revision is unavailable` o meno di 4 test di primo livello
non saltati; se l'handoff manca o è vuoto.

## Casi limite
Se i test falliscono per un motivo diverso dal file mancante (per esempio un altro modulo
richiesto), aggiungi alla copia solo quel modulo e nominalo nell'handoff; se serve toccare codice
di produzione o un'asserzione, restituisci BLOCCATO con l'errore esatto.

## Criterio di arresto
Fermati quando i due test mirati passano con i 4 test di auto-update eseguiti. Se la storia Git
manca e i test di auto-update risultano saltati, restituisci BLOCCATO: non si aggira con modifiche
ai test.
