# 15 · Roadmap tecnica e dipendenze P00–P13

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md)

## Come pianificare le consegne

Ogni riga è un incremento verificabile. I numeri P identificano fasi della roadmap, i numeri dei file identificano argomenti. La proposta iniziale non assegnava al catalogo una fase dedicata. Qui P09 ne completa la distribuzione, dopo il prototipo P03 e la certificazione P08. Il contratto provider e il fake servono già in P04.

| Fase | Dopo P | Intervento | Prova di uscita | Guide |
|---|---|---|---|---|
| P00 | — | Congelare otto scenari e raccogliere la baseline A | Fixture e prove esterne ricostruibili | [Benchmark](14-Benchmark.md) |
| P01 | 00 | Dispatcher opzionale, SQLite, eventi, backup e idempotenza | Ripristino su copia e doppia richiesta senza effetti duplicati | [Dati](11-Dati.md) |
| P02 | 01 | Brief in specifica approvata con criteri versionati | Cambio di revisione invalida la vecchia accettazione | [Requisiti](01-Requisiti.md) |
| P03 | 02 | Validatore DAG, selezione deterministica e manifest ICM | Cicli respinti e nessuna doppia scrittura | [Pianificazione](02-Pianificazione.md), [Componenti](07-Componenti.md) |
| P04 | 03 | Supervisore con fake, lease, journal e recupero | Crash prima e dopo effetto riconciliati | [Esecuzione](03-Esecuzione.md), [Provider](12-Provider.md) |
| P05 | 04 | Ledger e limite per tentativo, poi prima prova Claude controllata | Due richieste concorrenti non spendono lo stesso residuo | [Costi](04-Costi.md) |
| P06 | 02,04,05 | Oracolo indipendente e report di tracciabilità | Candidato volutamente errato respinto in SF-04 | [Qualita](05-Qualita.md) |
| P07 | 06 | CI e staging con autorizzazione separata | SF-07 superato su ambiente effimero con rollback | [Rilasci](08-Rilasci.md) |
| P08 | 06 | Memoria con fonti, catalogo certificato e riuso | Revoca propagata e due consumatori isolati | [Memoria](06-Memoria.md), [Componenti](07-Componenti.md) |
| P09 | 08 | Distribuzione del catalogo, blocco di versione e revoche | Installazione ripetibile e inventario dei consumatori | [Componenti](07-Componenti.md) |
| P10 | 05,06 | Certificazione di un secondo provider, poi del terzo | Matrice per versione e nessun fallback meno protetto | [Provider](12-Provider.md) |
| P11 | 04,05,06 | Proiezioni, ruoli e controllo multiprogetto | SF-08 con guasto e ripresa | [Controllo](10-Controllo.md) |
| P12 | 00,06,08 | Esperimenti FSR, modalità ombra e ritorno alla baseline | Regressione locale respinta anche con media migliore | [Apprendimento](09-Apprendimento.md) |
| P13 | 07,11 | Monitoraggio, incidenti, manutenzione e confronto B | Simulazione completa e verbale di accettazione | [Manutenzione](13-Manutenzione.md) |

## Sequenza di integrazione

- **Prototipo locale P00–P04.** Portare SF-04 fino a una consegna simulata riprendibile. Nessun servizio remoto necessario. Per P00 salvare le prove reali disponibili separatamente e dichiarare eventuali baseline mancanti.
- **Primo prodotto interno P05–P07.** Collegare un solo provider, verificare il costo, rifiutare una patch difettosa e pubblicare su staging controllato. Per una dimostrazione di rollback usare una build di prova precedentemente verificata.
- **Riuso e scala P08–P12.** Avviare in parallelo i filoni indipendenti solo dove le dipendenze lo consentono. Tenere distinti i worktree. L'attivazione di Teseo remoto, dashboard e altri provider è configurabile.
- **Esercizio P13.** Per un pilota con utenti reali anticipare almeno monitoraggio e piano di incidente prima di aprire la produzione. Eseguire B, confrontare con A e decidere se ampliare il perimetro.

## Scheda di lavoro riutilizzabile

Per ciascun sottoparagrafo numerato delle guide aprire un task con obiettivo, input congelati, profilo autorizzato, file esatti, test collegati, rischio, costo massimo e condizione di arresto. Usare i riferimenti Mxx-yy come casi di collaudo. Non concedere al worker l'intera directory quando è sufficiente un file.

Esempio per P03, attività 02.2. Input spec-1 e fixture con ciclo. File previsti factory/planner/graph.cjs e tests/factory/planner.test.cjs. Eseguire M02-01, M02-02 e M02-04. La review deve mostrare il ciclo e l'assenza di scritture parziali. In caso di errore disattivare la promozione del piano e conservare l'ultima revisione valida.

## Regola comune di chiusura

Per ogni incremento conservare commit, diff, ricevuta dei test mirati, revisione indipendente, suite completa, qualità prevista dal Core, limiti osservati e istruzioni di ritorno alla versione precedente. Se una prova richiede credenziali assenti segnalarla come non eseguita. Verificare che install-project, start, update e isolate continuino a funzionare senza Factory. Evitare merge automatici o pubblicazioni implicite.

## Ordine degli incrementi ispirati a pstack

Mantenere gli ID P00–P13. Nel pilota partire dalle misure e dal registro, poi introdurre il riesame delle premesse e la revisione riproducibile. Estendere FSR e Teseo prima del confronto fra più candidati reali. Validare la riduzione delle istruzioni e le regole apprese contro la baseline.

**Collaudo PS-15** — Ogni nuova pratica ha una fase responsabile, una prova di uscita e un modo per disattivarla.

Riferimenti pstack · [poteto-mode](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
