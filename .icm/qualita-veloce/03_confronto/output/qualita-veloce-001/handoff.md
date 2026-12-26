# Handoff 03_confronto

Eseguito dall'orchestratore come ciclo di misura dedicato (ammesso dal contratto). Nessun codice modificato.

## Aggiunto
- `output/A.json`, `B.json`, `C.json`: ricevute del terzo tentativo, copiate senza modifiche.
- `output/review-preparata.json`: `ranges: [[36,36]]`, identico byte per byte (`cmp`) ai tre `$R/<X>/output/review.json`.

## Modificato
- Nessun file fuori da `output/` di questa fase.

## Corretto (primo e secondo tentativo)
- Primo tentativo (A 265 s, B 155 s, C 160 s): `--compare` uscito con 1, motivi «atteso mode incremental» ed «executed 26 diverso dai sopravvissuti di B (2)». Causa: le cartelle di ricevuta non contenevano `review.json`. Correzione: preparazione aggiunta al contratto.
- Secondo tentativo (A 280 s, B 150 s, C 96 s; C `incremental`, riuso `same`; 24/2/0): `--compare` uscito con 1, motivo unico «executed 26 diverso dai sopravvissuti di B (2)». Causa: `executed` contava le righe del log, che comprendono gli esiti riportati dallo storico. Correzione: R1-R5 nella fase 02 (avvii reali), poi R6 (registro non ereditato dai test annidati).
- Commit di chiusura della fase 02 dopo la riapertura: 105f907.

## Motivi
- File: `.claude/routing/isolation-guard.cjs`, 26 siti (meno di 60), nessun ciclo con condizione mutabile, tre test selezionati e uno escluso. Scelto prima del primo tentativo e mai cambiato.
- Rieseguite tutte e tre le corse per avere la stessa precondizione e C subito dopo B.

## Comandi ed esiti
- Preparazione: `P=/tmp/claude-0/s/270953986217/scratchpad/cfr3/tmp.nwmDJ3znzN`, `R=/tmp/claude-0/s/270953986217/scratchpad/cfr3/tmp.Zegbyntz6t`; controllo intervalli e sha256 `ok: true`.
- Comando canonico: `node --test tests/isolation-candidate.test.cjs tests/isolation-wiring.test.cjs tests/isolation-enforce.test.cjs tests/caronte-home.test.cjs`.
- Selezionati in B e C: `isolation-enforce`, `isolation-wiring`, `isolation-candidate`; escluso: `caronte-home`. A li esegue tutti e quattro.

| Corsa | Durata | loadavg prima (1/5/15 min) | workers | mode | executed | siti coperti | timeouts |
|---|---|---|---|---|---|---|---|
| A sequenziale | 216 s | 2.19 3.75 3.68 | 1 | full | 26 | 26 | non misurati (canonico) |
| B parallela | 123 s | 2.39 3.12 3.44 | 3 | full | 26 | 26 | 0 |
| C riuso | 74 s | 2.98 2.99 3.34 | 3 | incremental (`same`) | 2 | 26 | 0 |

- B/A: 0,57 (1,76 volte piu' veloce). C/B: 0,60. C/A: 0,34 (2,93 volte piu' veloce).
- `--compare`: «confronto riuscito», exit 0.

## Mutanti
- A, B e C: 24 killed, 2 survived, 0 uncovered, stessi id ed esiti.
- Sopravvissuti di B, rieseguiti in C: `273376efa342`, `b0d0a507eb20` (`localEnv`, codice non toccato).
- Le tre ricevute del primo tentativo e le tre del secondo hanno gli stessi 26 id ed esiti: nessuna divergenza.

## Limiti e voci da verificare
- Corse singole: i tempi sono indicativi e valgono per questo file.
- La macchina non era del tutto scarica nella media: A e' partita poco piu' di un minuto dopo la fine del mutator della fase 02. Nessun altro mutator o suite era in corso.
- C misura il riuso senza alcuna modifica ai file, cioe' il caso migliore.
- Su Windows `loadavg` vale 0: serve un'altra annotazione del carico.
- Suite completa: non eseguita, spetta a percorso-leggero 06.
