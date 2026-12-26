# Handoff 01_procedure (procedure-fisse-001)

Testi di decisione-opus, copiati da implementazione-sonnet. Diff letto dal coordinatore.

## Azioni e motivi

- Aggiunta la skill `procedure` (indice e tre riferimenti) e il suo test, copie esatte di `input/`.
- `/implementa` rimanda alla procedura pertinente, così la procedura si applica anche se FSR non la suggerisce.
- Descrizione della skill scelta dopo aver misurato la ricerca su un indice di prova: le richieste molto corte restano sotto la soglia, limite scritto nel CHANGELOG.
- Accodato in previous-files.json l'hash della versione base di `implementa/SKILL.md`.

## Verifiche

- Test mirati: procedure-skill, skill-suggest, routing, kit-extra-assets e claude-md-corto, eseguiti dal check ICM.
- Suite completa: non eseguita qui, la esegue la CI della PR.
- `delivery.cjs check` non disponibile: gli hook del kit non sono attivi nel container.
- Crapper, mutator e Dryer: esenti, perché la fase consegna solo documentazione, una lista di hash senza logica e un test.
