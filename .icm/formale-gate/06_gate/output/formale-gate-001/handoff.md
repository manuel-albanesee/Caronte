# Handoff 06_gate (formale-gate-001)

## Esito
formal/gate.cjs e tests/formal-gate.test.cjs completati. 29 test verdi. Gate reale ripetuto 3 volte: exit 0 ogni volta (non strict; 0/11 verificate per test mancanti e difetti aperti, non fatali senza --strict).

## Log azioni e motivi
- runTlc: `-Djava.io.tmpdir=<metadir>` anteposto agli argomenti di tlcArgs (invariata). Motivo: JVM in parallelo estraggono i moduli standard nella stessa tmpdir e a volte escono con 150.
- entry: con ok false aggiunge `coda` (ultime 400 battute dell'output). Motivo: diagnosi nel JSON.
- execute/failures: una riga `  <proprietà> <id>: <reason>` su stdout per ogni caso o query non ok, dopo le righe di proprietà e prima del riepilogo.
- exec: gestore `error` su child.stdin per evitare il crash da EPIPE.
- Test: fakeChild con stdin EventEmitter; nuovi test per coda e riga di diagnosi, tmpdir, EPIPE.
- I test falliti restano fatali; se node --test esce prima di scrivere i risultati, i test citati risultano assenti (già coperto, fatale).

## Criteri coperti
tmpdir per caso (test "TLC: -Djava.io.tmpdir..."), coda e diagnosi (test "caso fallito..."), EPIPE (test "EPIPE su stdin..."), test assenti fatali (test "senza file di risultati...").
Ogni funzione nuova ha complessità bassa (sotto 8). Niente commit, check ICM o ub-quality eseguiti.

## Mutanti sopravvissuti (12): azioni
- applyArg: i casi d'errore non restituiscono più `next` (parseArgs esce subito sull'errore); i mutanti sulle righe 30-31 non esistono più.
- Test nuovi o rafforzati: timeout Z3 = z3*1000+5000 e TLC = tlc*1000 (setTimeout intercettato e accorciato, reason `timeout`), reason `timeout` per TLC, `ms` nel JSON tra 0 e 5000, windowsHide, rimozione di metadir e directory dei test con file dentro o già sparite (recursive e force), a capo dell'uscita predefinita (stdout intercettato), `version` 1 nel report.
- Test: 32 verdi in circa 0,4 s (prima 5,3 s: il test del timeout Z3 attendeva 5001 ms reali).
- Provati a mano i mutanti su ms, timedOut, windowsHide, recursive/force di entrambi gli rmSync, timeout Z3, version e a capo: tutti uccisi.

## Equivalente
- `s.done = true -> false` in exec.finish.end: la Promise si risolve una sola volta, quindi una seconda chiamata a end (error poi close) non cambia l'esito; clearTimeout ripetuto è innocuo. Il test "errore e chiusura sullo stesso processo" documenta il caso ma non può distinguere il mutante.

## Qualità (orchestratore)
Dryer: 0 coppie toccate, 0 motivate, 104 non toccate, log 6a46ca7efb44
- Mutante f3a0014f5f0a equivalente: una Promise si risolve una sola volta e il secondo clearTimeout non ha effetto.
- Crapper sotto 10.
