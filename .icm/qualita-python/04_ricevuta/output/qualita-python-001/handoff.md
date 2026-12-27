# Handoff 04_ricevuta (qualita-python-001)

Dryer: 1 coppie toccate, 1 motivate, 142 non toccate, log 853362ea2b8b

## Criteri di accettazione
1. Una ricevuta pytest si produce e si controlla con copertura, crapper, dryer e mutator come per node (`tools/ub-quality/ub-quality.cjs`, `.claude/routing/quality-receipt.cjs`; test in `tests/ub-quality-python.test.cjs` e `tests/quality-receipt-python.test.cjs`).
2. Prerequisiti mancanti ed exit 5 danno i messaggi esatti della decisione (interprete, pytest, coverage, nessun test raccolto).
3. Una ricevuta incompleta è rifiutata (`ricevuta Python incompleta: ...`). Il percorso leggero ammette pytest e `.py` (`policy.json`, `policy.cjs`).
4. Questo handoff con la riga Dryer. La ricevuta e crapper/mutator restano all'orchestratore.

## Prova reale (orchestratore, 27/12)
Python 3.13.18, pytest 9.2.0, coverage 7.18.1 su un progetto temporaneo, tre disposizioni: pacchetto nella radice, `src/` con `pythonpath` di pytest, `src/` installato con `pip install -e`. Risultato: 8 mutanti su 8 uccisi, ricevuta accettata, circa 16 secondi. Uscita 5, problema Ruff nuovo (B006) e moduli mancanti fermati prima dei passi lenti. Il messaggio per coverage mancante era sbagliato ed è stato corretto (vedi log).

## Limite noto
Se un test aggiunge a `sys.path` un percorso ottenuto con `Path(__file__).resolve()`, il mutator prova il codice originale e segnala mutanti sopravvissuti falsi (mai promozioni false). Usare `python -m pytest` dalla radice o `pythonpath`.

## Verifica
`node --test tests/ub-quality-python.test.cjs`: senza fallimenti.

## Log di azioni e motivi
- ub-quality.cjs `probeFailure`: il modulo mancante si riconosce da `No module named 'pytest'` o `'coverage'` (anche `pytest.qualcosa`, apici facoltativi), non cercando la parola nello stderr. Motivo: con Python 3.13 lo stderr contiene anche la riga del programma `import sys,pytest,coverage;...`, quindi con il solo coverage assente usciva il messaggio di pytest.
- Se il testo nomina un altro modulo, si restituisce l'ULTIMA riga non vuota, non la prima. Motivo: nei traceback Python l'ultima riga è il motivo. `probeFailure` è esportata per il test.
- tests/ub-quality-python.test.cjs: test con il traceback vero (coverage, pytest, `pytest.config`, `coverage.x`, altro modulo, interprete assente, stderr vuoto).
- ub-quality.cjs: estratta `withNewline` in `writeCopy`, perché ESLint ha segnalato due problemi nuovi (condizione e testo annidati) sulla stessa riga. Comportamento invariato.
- tests/ub-quality.test.cjs: DR4 e DR10 dicevano che `.py` non è leggibile dal dryer, cosa non più vera. La protezione resta provata con `.java`; aggiunto il caso `.py` con canarino letto.

## Mutanti equivalenti
- d749e9dd92d0 (pytestCoverageRun, force di rmSync): la cartella temporanea esiste sempre quando si cancella, il risultato non cambia.
- 77739290e543 (pytestCoverageSteps, ritorno con uscita 5): il file lcov vecchio viene tolto prima e il passo lcov non parte, quindi la copertura risulta comunque assente.

## Duplicazioni motivate
- f8daeb56208a (lint-receipt / ub-quality): stesso testo di errore nella ricevuta e nella riga di comando; la ricevuta non deve caricare ub-quality.

## Problemi ESLint vecchi, non toccati
Tutti in righe che questa fase non cambia; vanno corretti con /correggi-lint.
- f6cfcf644a42d996 sonarjs/super-linear-regex in .claude/routing/quality-receipt.cjs: codice preesistente fuori dalle funzioni modificate.
- eaf6b2c9b4b89c07 sonarjs/no-nested-conditional in .claude/routing/quality-receipt.cjs: codice preesistente fuori dalle funzioni modificate.
- 2d4e6c971233a09d sonarjs/no-nested-conditional in .claude/routing/quality-receipt.cjs: codice preesistente fuori dalle funzioni modificate.
- 1f1b46716f076c85 sonarjs/no-nested-template-literals in .claude/routing/quality-receipt.cjs: codice preesistente fuori dalle funzioni modificate.
- 1175dd27fc20bf03 no-unused-vars in tests/light-path.test.cjs: codice preesistente fuori dalle funzioni modificate.
- 6ad2bb4e64e5c07f no-unused-vars in tests/light-path.test.cjs: codice preesistente fuori dalle funzioni modificate.
- 84bdd16ea884163e no-unused-vars in tests/light-path.test.cjs: codice preesistente fuori dalle funzioni modificate.
- 94663b1d55e96367 no-unused-vars in tests/light-path.test.cjs: codice preesistente fuori dalle funzioni modificate.
- 95985775b64e8a9e no-unused-vars in tests/light-path.test.cjs: codice preesistente fuori dalle funzioni modificate.
- ad394eeb0113714e no-unused-vars in tests/light-path.test.cjs: codice preesistente fuori dalle funzioni modificate.
- bba772c767d44231 no-unused-vars in tests/light-path.test.cjs: codice preesistente fuori dalle funzioni modificate.
- c26cfa9ef9cd26c5 sonarjs/super-linear-regex in tools/ub-quality/ub-quality.cjs: codice preesistente fuori dalle funzioni modificate.
- 5af7dec330db4c14 sonarjs/no-nested-conditional in tools/ub-quality/ub-quality.cjs: codice preesistente fuori dalle funzioni modificate.
- f2e0b874af2219d7 sonarjs/concise-regex in tools/ub-quality/ub-quality.cjs: codice preesistente fuori dalle funzioni modificate.
