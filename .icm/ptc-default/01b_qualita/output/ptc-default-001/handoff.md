# Handoff 01b_qualita

## Modifiche
- `ptc-mcp-server.cjs`: `callTool` scomposta (`isKnownTool`, `argsOf`, `expectOf`); `startServer` scomposta in `createFramer` (feed, takeLine, guardOverflow, end) + wiring. `handleLine(line, run = dispatch)`: secondo parametro facoltativo per iniettare il dispatcher (test del -32603). Export, messaggi e codici invariati.
- CC stimata (non misurata, crapper e dell'orchestratore): prima startServer 11, callTool 10; dopo ogni funzione <= 6.
- `tests/ptc-mcp-server.test.cjs`: 6 test nuovi, con stream finti in-process (nessun file reale, nessun figlio).

## Mutanti ricevuti
- 60 `&&->||` (x2): test `expect` (validate ignora expect errato; '', 5, true, {} ignorati da ptc_run).
- 61 `useWorker true->false`: non osservabile dall'esterno (stesso output in-process e con worker): equivalente per comportamento, non testato.
- 95 `delete -` (-32603): test con dispatcher iniettato che lancia.
- 109 `>=->>` e `0->1`: test righe vuote/newline in prima posizione dopo scarto (discarding si azzera).
- 113 `>->>=`: riga di esattamente MAX accettata (-32700 dal parse) e MAX+1 scartata.
- 117 `>->>=`, `delete !`, `true->false`: MAX spezzato in chunk accettato; MAX+1 spezzato scartato una sola volta e ripresa.
- 119 `&&->||`: equivalente (con discarding buf e sempre vuoto e lineDone ignora le righe vuote); la condizione e stata rimossa (`end()` chiama `onLine(buf)`), il test copre end dopo scarto e end con soli spazi.

## Test
Eseguiti solo tramite il delivery check del piano (hook: nessun altro comando Bash consentito).

Esito check: ok se il check del piano ha exitCode 0
