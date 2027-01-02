# M03.03 — aggiornamento CI circoscritto

La [run 53147365650, job Ubuntu 22.04 164578552079](https://github.com/manuel-albanesee/Caronte/actions/runs/53147365650/job/164578552079), head `e2bb88f156195ef4a92dcd0821e1ce9aae8321e2`, riporta PASS per il test 2211 `pubblicazione host con stato privato e builder separato`. L'intera suite riporta 4192 pass, 103 fail e 12 skip; lint e Lean passano, formal fallisce. Il pass del singolo test non equivale al successo del job complessivo. Il commit CI non è disponibile come oggetto Git locale per un confronto indipendente con questo checkout.

La fixture locale corrispondente esercita container Linux con UID distinti, stato host privato, pubblicazione diretta del grant certificato con budget, binding della soluzione e operazione host protetta: percorso ammesso, rifiuto fuori perimetro, controllo di riferimento modificato e replay. Non esegue `delivery.authorize` di produzione né dimostra trasporto autenticato di eventi hook nativi reali.

| Task | Valutazione delimitata |
|---|---|
| M03.03.01 | Evidenza positiva per snapshot e pubblicazione nella fixture; parziale per integrazione di produzione e concorrenza esterna. |
| M03.03.02 | Evidenza positiva per revalidazione dei riferimenti modificati nella fixture; parziale per barriera completa di produzione. |
| M03.03.03 | Evidenza positiva per grant e binding alla soluzione nella fixture; parziale per identità e percorso di produzione. |
| M03.03.04 | Evidenza positiva per operazioni host protette isolate, inclusi perimetro e replay; parziale per trasporto autenticato e ciclo di vita integrato. |

Le ricevute locali precedenti descrivono tentativi storici, compresa l'assenza di Docker; il risultato CI non li riscrive. M03.03 resta parziale, M03.05 resta parziale e nessuna attivazione o certificazione end-to-end è affermata. Windows non è dimostrato.

SHA-256 locali al checkout `cff0c69f071ce748a7d9feed56e4b4e544d39d27`:

```text
2f2be034a843c3d5ebe61e757c15ed8cd50e835c4b33b1edebfdb39ed78cfe5c  tests/fixtures/admission-host/publication-container.cjs
70553cc52075431ed6ca7964ffc6d50ad1cea92c8b2ff628981cecd316c97b10  tests/m03-admission-publication-docker.test.cjs
```
