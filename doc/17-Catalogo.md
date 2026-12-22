# Catalogo di metodi per FSR

[Indice](README.md) · [Pianificazione](02-Pianificazione.md) · [Protocolli](16-Pstack.md)

Le tabelle propongono come indicizzare in Caronte i nomi del catalogo pstack. Sono interpretazioni operative originali. I collegamenti puntano alla revisione esaminata. Nessun download del plugin durante il run.

## Sei categorie

Agent identifica chi può agire, skill la competenza, command l'operazione già registrata. Aggiungere playbook per la sequenza, principle per una regola di giudizio e component per un artefatto verificato. Mantenere leggibili gli indici precedenti. Generare in parallelo l'indice esteso e commutare il puntatore soltanto dopo confronto con il precedente.

Ogni scheda contiene kind, id, versione, sorgente, digest, trigger positivi e negativi, compatibilità, permessi, costo di contesto stimato e riferimenti alle verifiche. La ricerca suggerisce un metodo. L'host filtra prima per autorizzazioni e compatibilità, poi ordina per pertinenza e applica il limite di contesto. A parità usare ID stabile. Per risultati ambigui conservare la motivazione e produrre un piano in bozza tramite Figure It Out. Nessun risultato di ricerca può autorizzare un comando.

Esempio di selezione proposta per due invii simultanei dello stesso ordine. Gli identificativi di specialisti e skill vanno risolti nell'installazione effettiva.

```json
{"task":"concurrency-bug","agent":"backend-specialist","skills":["database-transactions","tdd-workflow"],"commands":[],"playbook":"bug-fix","principles":["attack-the-premise","make-operations-idempotent"],"components":[],"verification":["PAY-02","interrogate"]}
```

## 22 playbook

| Metodo | Quando | Risultato atteso in Caronte |
|---|---|---|
| [investigation](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/investigation.md) | Causa incerta | Ipotesi distinte e prova discriminante |
| [bug-fix](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/bug-fix.md) | Difetto riproducibile | Test rosso prima e verde dopo |
| [perf-issue](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/perf-issue.md) | Regressione di velocità | Misure comparabili e collo di bottiglia |
| [hillclimb](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/hillclimb.md) | Ottimizzazione iterativa | Miglior candidato valido e criterio di arresto |
| [runtime-forensics](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/runtime-forensics.md) | Errore in esecuzione | Prima divergenza osservata |
| [trace-forensics](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/trace-forensics.md) | Eventi distribuiti | Cronologia correlata e lacune |
| [feature](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/feature.md) | Nuova capacità | Criteri di accettazione coperti |
| [refactoring](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/refactoring.md) | Cambio interno | Comportamento esterno invariato |
| [prototype](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/prototype.md) | Decisione incerta | Esperimento isolato con verdetto |
| [visual-parity](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/visual-parity.md) | Obiettivo grafico | Confronto a viewport fissato |
| [authoring-a-skill](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/authoring-a-skill.md) | Procedura utile ripetuta | Skill valutata anche su casi negativi |
| [eval](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/eval.md) | Confronto di metodi | Report in cieco con variabili controllate |
| [babysit](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/babysit.md) | CI in corso | Esito o scadenza con stato recuperabile |
| [shipping](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/shipping.md) | Rilascio autorizzato | Build verificata e piano di rientro |
| [autonomous-run](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/autonomous-run.md) | Obiettivo misurabile | Predicato di chiusura o limite raggiunto |
| [autopilot-full](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/autopilot-full.md) | Ciclo completo autorizzato | Registro dei passaggi e gate rispettati |
| [autopilot-stack](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/autopilot-stack.md) | Serie di modifiche correlate | Dipendenze e verifiche per ogni unità |
| [session-pickup](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/session-pickup.md) | Sessione interrotta | Ricevute fresche e prossima azione |
| [pause-safely](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/pause-safely.md) | Pausa esplicita | Checkpoint e inventario effetti pendenti |
| [multi-phase-plan](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/multi-phase-plan.md) | Lavoro trasversale | Grafo dei passi con prove |
| [worktree-cleanup](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/worktree-cleanup.md) | Chiusura tentativi | Rimosse solo copie temporanee possedute e recuperabili |
| [opening-a-pr](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/poteto-mode/playbooks/opening-a-pr.md) | Consegna su richiesta | Diff, verifiche e autorizzazione alla pubblicazione |

## 24 principi

| Principio | Applicazione proposta |
|---|---|
| [laziness-protocol](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-laziness-protocol/SKILL.md) | Preferire la modifica minima che soddisfa il criterio. |
| [foundational-thinking](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-foundational-thinking/SKILL.md) | Definire proprietario, dati e concorrenza prima della logica. |
| [redesign-from-first-principles](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-redesign-from-first-principles/SKILL.md) | Riconsiderare il modello se cambia un requisito fondante. |
| [attack-the-premise](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-attack-the-premise/SKILL.md) | Dopo due correzioni fallite verificare la premessa comune. |
| [subtract-before-you-add](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-subtract-before-you-add/SKILL.md) | Rimuovere duplicati prima di introdurre un livello. |
| [minimize-reader-load](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-minimize-reader-load/SKILL.md) | Ridurre i salti tra file necessari a capire il contratto. |
| [outcome-oriented-execution](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-outcome-oriented-execution/SKILL.md) | Chiudere il task con una condizione osservabile. |
| [experience-first](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-experience-first/SKILL.md) | Descrivere il percorso dell'utente prima dei dettagli interni. |
| [exhaust-the-design-space](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-exhaust-the-design-space/SKILL.md) | Confrontare alternative quando la scelta è costosa da invertire. |
| [build-the-lever](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-build-the-lever/SKILL.md) | Automatizzare un'operazione ripetuta se il costo lo giustifica. |
| [model-the-domain](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-model-the-domain/SKILL.md) | Rappresentare esplicitamente gli stati di dominio. |
| [boundary-discipline](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-boundary-discipline/SKILL.md) | Convalidare gli ingressi ai confini del sistema. |
| [type-system-discipline](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-type-system-discipline/SKILL.md) | Escludere stati impossibili con tipi o validatori. |
| [make-operations-idempotent](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-make-operations-idempotent/SKILL.md) | Rieseguire lo stesso intento senza duplicare effetti. |
| [migrate-callers-then-delete-legacy-apis](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md) | Migrare i chiamanti e verificare prima di ritirare una API. |
| [separate-before-serializing-shared-state](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-separate-before-serializing-shared-state/SKILL.md) | Separare dati indipendenti prima di serializzare gli accessi. |
| [prove-it-works](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-prove-it-works/SKILL.md) | Allegare una prova eseguibile o dichiarare la lacuna. |
| [fix-root-causes](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-fix-root-causes/SKILL.md) | Rimuovere la causa riproducibile del guasto. |
| [sequence-verifiable-units](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-sequence-verifiable-units/SKILL.md) | Dare a ogni incremento una prova autonoma. |
| [test-behavior-not-implementation](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-test-behavior-not-implementation/SKILL.md) | Controllare effetti pubblici e invarianti. |
| [explain-the-number](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-explain-the-number/SKILL.md) | Spiegare unità, denominatore, variabilità e limiti. |
| [guard-the-context-window](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-guard-the-context-window/SKILL.md) | Caricare solo il materiale pertinente alla fase. |
| [never-block-on-the-human](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-never-block-on-the-human/SKILL.md) | Proseguire sui rami indipendenti rispettando le approvazioni. |
| [encode-lessons-in-structure](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-encode-lessons-in-structure/SKILL.md) | Trasformare errori ricorrenti in vincoli verificabili. |

## Collaudo del catalogo

- Una richiesta di sola spiegazione non deve attivare shipping, modifiche o aperture di PR.
- Se il catalogo locale manca, selezionare solo metodi già verificati o fermare il passo con motivo esplicito.
- Separare le metriche per categoria e famiglia di query. Confrontare precision@5, recall@5, astensione, token iniziali e consegne accettate. Includere query Hibernate e Laravel per evitare regressioni nascoste dalla media.
- Per rollback ripristinare insieme versione del catalogo, indice e cache. I run aperti continuano con il digest congelato salvo revoca esplicita.
