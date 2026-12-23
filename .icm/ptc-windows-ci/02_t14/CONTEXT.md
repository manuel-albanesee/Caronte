# 02_t14: nome file di T14 oltre il limite di Linux

## Obiettivo

Riportare al verde la CI Ubuntu, che era già rossa prima dei merge, correggendo solo il dato di T14 in `tests/ptc-matrix.test.cjs`.

Profilo: ecc-tdd-guide. Class: sviluppo. Dipende da 01_correzione, che non cambia.

## Fatti

- T14 ("output multibyte al limite esatto passa, un byte in meno E_OUTPUT_TOO_LARGE") crea un file chiamato `'è'.repeat(150) + '.txt'`.
- Quel nome occupa 304 byte UTF-8. Su Linux il massimo per un nome di file è 255 byte, quindi la creazione fallisce con ENAMETOOLONG.
- Con `'è'.repeat(120) + '.txt'` il nome occupa 244 byte. L'output di `stat` resta oltre 257 byte, perché contiene il nome e gli altri campi.

## Input

- `tests/ptc-matrix.test.cjs`

## Correzione

1. In T14 sostituisci `'è'.repeat(150)` con `'è'.repeat(120)`. Non cambiare altro.
2. Le asserzioni restano invariate:
   - `assert.ok(bytes >= 257)`;
   - con `maxOutputBytes: bytes`, il limite esatto passa con exitCode 0 e lo stesso stdout;
   - con `maxOutputBytes: bytes - 1` si ottiene exitCode 4 con `E_OUTPUT_TOO_LARGE`.
3. Se con 120 l'asserzione `bytes >= 257` non regge, fermati e segnala BLOCCATO con il valore misurato. Non indebolire le asserzioni.
4. Nessun file di prodotto cambia. Restano fuori perimetro anche gli altri test, la fase 01_correzione e la sua ricevuta, gli altri run e le cartelle `.state-*`.

Test mirato: `node --test tests/ptc-matrix.test.cjs`

Qualità: crapper e mutator sono esenti, perché cambia solo un dato del test e nessun codice di prodotto.

## Output

- `tests/ptc-matrix.test.cjs`
- `.icm/ptc-windows-ci/02_t14/output/ptc-windows-ci-001/handoff.md`, in formato Keep a Log, con:
  - la causa (ENAMETOOLONG, 304 byte contro il limite di 255);
  - la correzione (120 ripetizioni, 244 byte);
  - l'esito del test mirato;
  - la nota sul mutator, esente perché cambia solo un dato del test.

## Verify

Lo script fallisce se una di queste condizioni non vale:

- T14 è presente e non è marcato come skip o todo;
- il nome `'è'.repeat(n) + '.txt'` occupa al massimo 255 byte;
- nel sorgente di T14 restano le asserzioni: `bytes >= 257`, il limite esatto con exitCode 0, il limite meno uno con exitCode 4 ed `E_OUTPUT_TOO_LARGE`;
- `node --test --test-reporter=tap tests/ptc-matrix.test.cjs` esce con 0 e riporta `ok N - T14:` senza SKIP o TODO;
- l'handoff esiste e cita causa, correzione, ENAMETOOLONG, 255, mutator ed esente.
