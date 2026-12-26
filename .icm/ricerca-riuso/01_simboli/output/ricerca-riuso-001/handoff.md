# Handoff 01_simboli (ricerca-riuso-001)

Base c785fa4. Codice e test di ecc-tdd-guide in due giri; diff letto dal coordinatore.

## Azioni e motivi

- `js-symbols.cjs` riconosce le dichiarazioni sui token di js-deps, che non cambia.
- Nel primo giro il worker ha scritto il codice prima dei test, invertendo il TDD. Il secondo giro è partito dai mutanti sopravvissuti e da un falso positivo.
- Falso positivo corretto: una funzione passata come argomento (`foo(function bar() {})`) non viene più elencata, perché ora contano tutte le parentesi.
- Tolti rami ridondanti in `exportsObject`, `exportsAt` e `classAt` invece di coprirli con test artificiosi.

## Limiti

- Una funzione dentro `${…}` di un template viene elencata: il tokenizzatore non segnala quella graffa.
- Una freccia senza graffe che continua su più righe senza parentesi aperte termina alla prima riga.

## Verifiche

- `node --test tests/js-symbols.test.cjs`: 26 test superati.
- `declarationsOf` non lancia eccezioni su nessun file `.cjs` del repository (controllo del worker).
- Crapper: massimo 7,0.
- Mutator: 205 eliminati su 207. Equivalenti: 252a9b3ac2d0 (`k > i` in `classAt`: il token in `i` è sempre `class`, mai una graffa) e aafd1d81c262 (`+ 1` dopo `closeOf` in `entryEnd`: il giro successivo supera comunque la parentesi chiusa).
- Suite completa: non eseguita qui, la esegue la CI della PR. `delivery.cjs check` non disponibile nel container.

Dryer: 0 coppie toccate, 0 motivate, 102 non toccate, log 06d3f6dea48d
