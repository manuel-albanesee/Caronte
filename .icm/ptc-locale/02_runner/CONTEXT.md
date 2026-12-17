# Fase 02_runner: interprete del piano e tool in sola lettura (TDD, ub-mode)

Comandi dalla root. Input unico vincolante: `docs/Caronte_PTC_Locale_Contratto.md` (fase 01). Se il contratto e il presente testo divergono, vale il contratto; segnala la divergenza nell'handoff.

## Cosa fare
- Implementa `tools/ptc-local/ptc-local.cjs` (CommonJS, Node >= 22, nessuna dipendenza npm) secondo il contratto: validazione del piano (grammatica e riferimenti), interprete delle operazioni chiuse, tool in sola lettura, limiti, sicurezza dei percorsi (realpath e denylist), determinismo, log di esecuzione fuori dall'albero di lavoro, errori con codici ed exit code, CLI (`<piano.json|->`, `--validate`, `--expect`).
- Esporta le funzioni pure (validazione, interprete, canonicalizzazione, hash) per i test; l'accesso al filesystem e la root vanno iniettati, cosi' i test usano directory temporanee.
- Test in `tests/ptc-local.test.cjs` (`node:test`), scritti prima del codice (ub-mode: rosso, verde, rifattorizza). Copri almeno: piano valido e piani non validi (id duplicato, riferimento sconosciuto, campo ignoto); ogni operazione; ogni tool; ordinamento e output identico byte per byte su due esecuzioni; percorso fuori root, symlink verso l'esterno e file in denylist (`E_PATH_DENIED`); superamento di `maxCalls`, `deadlineMs`, `maxOutputBytes`; `--expect` con hash giusto e sbagliato; assenza di `eval`, `new Function`, `vm` e `child_process` nel sorgente.
- Aggancio al budget e alla telemetria: solo nella forma decisa dal contratto. Se richiede di toccare hook o file di routing, NON farlo in questa fase: scrivi il requisito nell'handoff (sara' una fase dedicata).

## Vincoli
- Nessun processo figlio, rete, scrittura nel repository o lettura di variabili d'ambiente da parte del codice dei tool.
- Qualita' (la esegue l'orchestratore dopo la revisione): CRAP < 10 per funzione con crapper; dryer non analizza `.cjs`.

## Handoff
`.icm/ptc-locale/02_runner/output/ptc-locale-001/handoff.md`: log azioni e motivi, esito dei test mirati, divergenze dal contratto, requisiti rimandati.

## Criterio di arresto
`node --test tests/ptc-local.test.cjs` verde e handoff scritto. Non modificare altri file.
