# Modifiche esatte per la fase 01_documenti

Fonte dei numeri: `ci-main-51918598501.txt` (questa cartella). Applica ogni punto alla lettera. Non cambiare altre righe.

Regole di scrittura:

- In `VERIFICA.md` usa le lettere accentate come nel testo qui sotto.
- In `docs/Caronte_Dossier_Accettazione_Isolamento.md` scrivi senza accenti, come nel testo qui sotto.
- Non usare il trattino lungo.
- Ogni testo sostitutivo e il contenuto del blocco di codice che segue la parola "Nuovo". Non copiare le righe di apertura e chiusura del blocco.

## Parte A: VERIFICA.md

### A1. Stato attuale in cima

Dove: subito dopo la riga 1 (`# Verifica Caronte 2.4.0`) e prima della riga che inizia con `18 novembre 2026.`.
Azione: inserisci il blocco qui sotto, con una riga vuota prima e una dopo. La riga 1 e la riga `18 novembre 2026. ...` restano identiche.

Nuovo:

```markdown
## Stato attuale (26 dicembre 2026)

Questa sezione riporta lo stato al 26 dicembre 2026. Le sezioni successive sono le prove storiche della versione 2.4.0, iniziate il 18 novembre 2026, e restano come erano.

### CI su main

Run GitHub Actions 51918598501 del workflow `tests`, push su main, commit 8a6ec4d, 26 dicembre 2026, esito success. Comando eseguito: `node --test tests/*.test.cjs`.

| Sistema | Node | Test | Superati | Falliti | Saltati |
|---|---|---|---|---|---|
| ubuntu-latest | 22.24.0 | 2085 | 2079 | 0 | 6 |
| ubuntu-latest | 24.24.0 | 2085 | 2079 | 0 | 6 |
| windows-latest | 22.24.0 | 2085 | 2052 | 0 | 33 |
| windows-latest | 24.24.0 | 2085 | 2052 | 0 | 33 |

I test saltati non contano come superati. Su ubuntu sono saltati i test che richiedono Sandlock reale (non presente sul runner) e quelli solo Windows. Su windows sono saltati i test solo POSIX, quelli che richiedono Sandlock reale e la sonda MXC. La CI quindi non attesta il confinamento reale: né Sandlock reale né MXC sono stati eseguiti nella CI.

### MXC su Windows

La prova di MXC su Windows con PSEC non è stata eseguita. Richiede una macchina Windows con PSEC abilitato; il rinvio è tracciato nella issue 18. Nella CI la sonda MXC (`tests/mxc-probe.test.cjs`) è saltata con il motivo: su ubuntu "solo Windows (MXC ProcessContainer)", su windows "Windows ProcessContainer non disponibile: PSEC non abilitato". Il workflow `.github/workflows/mxc-windows-psec.yml`, pensato per un runner con PSEC, non ha esecuzioni. La fase 04 su un host Windows build 26200 è una prova storica e parziale; la fase 05 (varianti UI granulari) non è stata eseguita. Dettagli in `docs/Caronte_Esito_Test_MXC.md` e `docs/Caronte_Evidenze_P1_MXC.md`.

## Prove storiche della versione 2.4.0
```

### A2. Sezione "Conteggi dei test nel tempo"

Dove: il paragrafo sotto `## Conteggi dei test nel tempo`, che inizia con `I numeri citati sopra (70, 67 e 63 test)`.
Azione: sostituisci tutto il paragrafo (una sola riga) con il testo qui sotto. Il titolo della sezione resta identico.

Nuovo:

```markdown
I numeri citati sopra (70, 67 e 63 test) fotografano esecuzioni diverse in date diverse: la suite è cresciuta e ciascuna sezione riporta il conteggio di quel momento. Esecuzione completa locale precedente (`node --test tests/*.test.cjs`, Windows, Node 25.8.0): 141 test, 137 superati, 0 falliti, 4 saltati (alcuni per eseguibili non firmati bloccati da Windows). La CI della PR #7 aveva superato gli stessi test su ubuntu e windows con Node 22 e 24. Per i conteggi attuali vedi la sezione "Stato attuale (26 dicembre 2026)" in cima. Il conteggio cambia a ogni nuovo test: per il valore corrente esegui il comando.
```

## Parte B: docs/Caronte_Dossier_Accettazione_Isolamento.md

Le righe che iniziano con `| V05 |`, `- Sandlock con Node 22 (evidenza del 2026-12-18`, `- MXC ProcessContainer: provato su un host Windows build 26200` e `- Sandlock: eseguito e attestato SOLO su questo host/kernel` restano identiche.

### B1. Riga 3 (stato)

Vecchio: la riga che inizia con `Stato: dossier aggiornato dopo la revisione avversariale del 2026-12-16.`
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
Stato: dossier aggiornato al 2026-12-26 con l'esito della CI su main (run 51918598501); la revisione avversariale precedente e del 2026-12-16. Ogni riga dice cosa e stato eseguito davvero. Dove manca una prova c'e scritto "non attestato".
```

### B2. Riga V17 (riga che inizia con `| V17 |`)

Azione: dentro la riga sostituisci solo questo frammento:

```markdown
Matrice CI: configurata, NON eseguita da questa fase (vedi sotto).
```

con:

```markdown
Matrice CI: ESEGUITA su main il 2026-12-26 (run 51918598501, ubuntu-latest e windows-latest con Node 22.24.0 e 24.24.0): 2085 test per job, 0 falliti (vedi sezione Matrice CI).
```

Il resto della riga resta identico, compreso `Rollback: ESEGUITO su questo host (tests/isolation-rollback.test.cjs, Node 22.23.5, Windows).`

### B3. Riga MXC fase 05

Vecchio: la riga che inizia con `- MXC, varianti UI granulari (fase 05) e PowerShell: NON eseguite.`
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
- MXC, varianti UI granulari (fase 05) e PowerShell: NON eseguite. L'host corrente e build 22631 senza PSEC, e la sonda si salta con il motivo. Anche nella CI del 2026-12-26 la sonda MXC e saltata (su windows-latest: PSEC non abilitato). La prova di MXC su Windows con PSEC non e stata eseguita: il rinvio e tracciato nella issue 18.
```

### B4. Sezione "## Matrice CI"

Vecchio: il paragrafo sotto `## Matrice CI`, che inizia con `` `.github/workflows/tests.yml` esegue `` e finisce con `ma non e stato provato su Linux.`
Azione: sostituisci tutto il paragrafo con il blocco qui sotto. Il titolo `## Matrice CI` resta identico.

Nuovo:

```markdown
`.github/workflows/tests.yml` esegue `node --test tests/*.test.cjs` su ubuntu-latest e windows-latest con Node 22 e 24 (4 combinazioni, `fail-fast: false`). Esito letto il 2026-12-26: run 51918598501, push su main, commit 8a6ec4d, esito success.

| Sistema | Node | Test | Superati | Falliti | Saltati |
|---|---|---|---|---|---|
| ubuntu-latest | 22.24.0 | 2085 | 2079 | 0 | 6 |
| ubuntu-latest | 24.24.0 | 2085 | 2079 | 0 | 6 |
| windows-latest | 22.24.0 | 2085 | 2052 | 0 | 33 |
| windows-latest | 24.24.0 | 2085 | 2052 | 0 | 33 |

I test saltati non contano come superati. Saltati rilevanti: su ubuntu i test con Sandlock reale (sandlock non presente sul runner, ENOENT) e la sonda MXC (solo Windows); su windows i test solo POSIX, i test con Sandlock reale (piattaforma win32) e la sonda MXC (PSEC non abilitato). La CI quindi non attesta il confinamento reale. Il workflow `.github/workflows/mxc-windows-psec.yml` (runner self-hosted con PSEC, avvio manuale) non ha esecuzioni. Nota storica: prima di questa CI il test mirato del rollback era stato eseguito solo su Windows con Node 22.23.5.
```

### B5. Supporto Node 22

Vecchio: la riga `- Supporto Node 22: non decisa. La CI lo include, ma non e stata letta alcuna evidenza per questa fase.`
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
- Supporto Node 22: non decisa. La CI del 2026-12-26 (run 51918598501) ha superato la suite con Node 22.24.0 su ubuntu e windows, 0 falliti; il confinamento reale con Node 22 e attestato solo in WSL2 (Sandlock, 2026-12-18).
```

### B6. Sezione "## Non eseguito"

Vecchio: la riga sotto `## Non eseguito` che inizia con `Probe MXC UI granulare, pilota V18, `update`, CI ospitata`.
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
Probe MXC UI granulare, pilota V18, `update`. La CI ospitata non rientra piu qui: e stata eseguita su main il 2026-12-26 (run 51918598501, 0 falliti), ma senza confinamento reale. I test con Sandlock reale sono eseguiti solo localmente in WSL2 e NON in una CI ospitata. Windows Sandbox: eseguito solo assistito/manuale (V16), nessuna esecuzione automatica.
```

### B7. Riga "- Test: suite completa su Windows dopo il refactoring"

Vecchio: la riga che inizia con `- Test: suite completa su Windows dopo il refactoring: 598 test`.
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
- Test: suite completa su Windows dopo il refactoring: 598 test, 577 pass, 0 fail, 21 skip. Per la CI GitHub (ubuntu/windows x Node 22/24) vedi la sezione Matrice CI.
```

### B8. Riga "- Restano NON ATTESTATI o rinviati"

Azione: dentro la riga sostituisci solo il frammento `wsb.exe e PSEC (rinviati su richiesta)` con:

```markdown
wsb.exe e PSEC (rinviati su richiesta, issue 18)
```

Il resto della riga resta identico.

### B9. Riga "- Non attestati:" (sezione Requisiti Sandlock)

Vecchio: la riga che inizia con `- Non attestati: MXC fase 05 (PSEC assente), V18, CI ospitata.`
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
- Non attestati: MXC fase 05 (PSEC assente), V18, confinamento reale in CI (la CI ospitata gira senza Sandlock reale e senza PSEC). Node 22 con Sandlock reale: evidenza del 2026-12-18 in WSL2 (un solo host, suite completa non rieseguita dopo la correzione).
```

### B10. Riga "- MXC/PSEC" (sezione Ancora da fare)

Vecchio: la riga `- MXC/PSEC (rinviato su richiesta dell'utente).`
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
- MXC/PSEC (rinviato su richiesta dell'utente, issue 18; il workflow `.github/workflows/mxc-windows-psec.yml` non e mai stato eseguito).
```

### B11. Riga "- Esito CI ospitata" (sezione Ancora da fare)

Vecchio: la riga che inizia con `- Esito CI ospitata (ubuntu/windows x Node 22/24) e suite finale: riportati dall'orchestratore, non qui.`
Azione: sostituisci tutta la riga.

Nuovo:

```markdown
- (Esito CI ospitata letto il 2026-12-26: vedi sezione Matrice CI. La suite di isolamento su Linux reale con Node 22 e stata eseguita nel run `qualita`: 213 test passati, vedi sezione Qualita del codice.)
```

## Parte C: handoff

Scrivi `.icm/stato-verifica/01_documenti/output/stato-verifica-001/handoff.md` con:

- l'elenco dei punti applicati (A1, A2, B1-B11), uno per riga;
- l'esito di `node .icm/stato-verifica/input/verifica-stato.cjs` (deve stampare `OK` ed uscire con codice 0);
- la riga: `Tool di qualita: non richiesti, documentazione senza logica.`
