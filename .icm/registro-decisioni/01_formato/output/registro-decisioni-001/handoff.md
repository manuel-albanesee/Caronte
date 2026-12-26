# Handoff 01_formato

Dryer: 2 coppie toccate, 2 motivate, 109 non toccate, log 34a619f78a1c

- 9a50c754b886 (`fail`) e 18e6381e73c5 (`main`): stesso schema di uscita di reuse-search.cjs. Il punto 1 della decisione vieta di modificare reuse-search.cjs, quindi non si può mettere in comune; il punto 3 le dichiara.

## Log

- Azione: creati `tools/ptc-local/decision-search.cjs` (lettura, controlli 1-31, `--check`, argomenti, uscite) e i casi 1-17. Motivo: punti 2, 3, 5.
- Azione: tabelle di regole riscritte come funzioni con nome. Motivo: il mutator non misura le funzioni anonime, quindi le regole restavano fuori dalla misura.
- Azione: BOM iniziale ignorato; sezione Motivo vuota segnalata; oltre 500 file un messaggio esplicito (`oltre 500 file: questo e i successivi non sono letti`); `docs/decisioni` illeggibile dà uscita 3. Motivo: revisione del diff, prima questi casi passavano in silenzio o con un messaggio sbagliato.
- La ricerca risponde solo «cartella assente» o «nessuna decisione»: arriva nella fase 02.

## Verifica

- `node --test tests/decision-search.test.cjs`: 36 test, 35 superati, 1 saltato (file senza permessi, il container gira come root), 0 falliti.
- crapper: massimo 8,0. mutator: 130 mutanti su 130 uccisi.
- Suite completa: non eseguita (la esegue la CI).
