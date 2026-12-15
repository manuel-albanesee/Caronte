# Handoff 18_node_in_sandlock

## isolation.cjs
- Aggiunte `SANDLOCK_SYSTEM_RO_EXTRA = ['/etc/ssl']` e `SANDLOCK_EXTRA_REAL_OK = ['/etc/ssl', '/usr/share/ca-certificates']`.
- `buildSandlockArgv`: per ogni voce extra fa `fs.realpathSync`; aggiunge `-r <realpath>` solo se esiste e il risultato sta sotto una base consentita, altrimenti omette.
- `sandlockPathProblem` invariato: /etc resta rifiutato per le voci della spec.

## tests/isolation.test.cjs
- Nuovo unit con binario finto: nessun `-r /etc`, nessun altro `-r` sotto /etc oltre /etc/ssl; `-r <realpath /etc/ssl>` se esiste; `visibleRoots: ['/etc']` => BLOCCATO spec-non-valida.
- Test reale: PRIMA `node -e console.log('NODE-OK')` deve essere OK; lettura di /etc/passwd e /etc/hostname da Node => `NEGATO EACCES|EPERM`; rete: assert su `NEGATO EACCES|EPERM` (non piu solo status != OK) e controllo positivo fuori sandbox `CONNESSO`.

## Verifica
Windows: 119 test, 113 pass, 0 fail, 6 skipped (integrazione reale). L'integrazione reale va eseguita in WSL dal coordinatore.

## Delta (coordinatore)
- Test reale: /etc/hostname non e' piu asserito NEGATO (Sandlock lo virtualizza, come /etc/hosts). Ora NEGATO EACCES|EPERM per /etc/shadow e /etc/resolv.conf; /etc/hostname, se leggibile, non deve contenere `os.hostname()` reale. isolation.cjs non toccato.
- Windows: stessi 4 file, 0 fail (integrazione reale skipped; da rieseguire in WSL).
