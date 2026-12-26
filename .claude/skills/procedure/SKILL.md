---
name: procedure
description: Fixed playbooks. Fix bug, add new feature, refactor code without changing behavior; test and check each step. Procedure fisse. Correggi bug nel codice, aggiungi nuova funzione, refactoring senza cambiare comportamento; test e verifica ogni passo.
---

Procedure fisse per tre tipi di lavoro. Scegline una, leggi solo il suo riferimento e seguine i passi in ordine. Le procedure ordinano il lavoro; le regole restano quelle di CLAUDE.md, ../../routing/CONSEGNA.md, ../../routing/ICM.md e ../ub-mode/SKILL.md, richiamate qui senza ripeterle. Un suggerimento FSR non autorizza nessun comando.

| Richiesta | Procedura | Verifica finale |
|---|---|---|
| Difetto riproducibile | references/bug-fix.md | Test rosso prima e verde dopo |
| Nuova capacità | references/feature.md | Criteri di accettazione coperti |
| Cambio interno | references/refactoring.md | Comportamento esterno invariato |

Se la richiesta rientra in più tipi, dividila: prima bug-fix, poi refactoring, poi feature, una consegna ciascuna. Se non rientra in nessuno (documentazione, configurazione, ricerca, decisione) non usare questa skill.

Il coordinatore prepara brief e piano come per /implementa: i passi diventano criteri del piano e l'uscita di ciascuno entra nell'handoff per criterio. In una catena ICM architetto-icm fa di un passo una fase solo quando ha una verifica deterministica propria; altrimenti il passo resta un criterio della fase. Un passo senza uscita o verifica osservabile non si esegue: fermati e completa il piano. Prima del piano cerca le decisioni pertinenti con `node tools/ptc-local/decision-search.cjs "<argomento>"`; il piano non le contraddice senza una decisione nuova.
