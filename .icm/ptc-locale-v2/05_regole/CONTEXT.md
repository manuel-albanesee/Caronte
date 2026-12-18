# Fase 05_regole: regole di default (mutator sempre, worker Sonnet 5.5 medium con ICM) e skill aggiornata

Comandi dalla root. Input vincolanti:
- `.icm/ptc-locale-v2/04_misura/output/ptc-locale-v2-001/misura.md` (decisione e numeri v2);
- `docs/Caronte_PTC_Locale_Contratto.md` (grammatica e budget v2);
- `tests/ub-quality.test.cjs`: regressione, da NON modificare.

## Cosa fare
1. `CLAUDE.md`, sezione "Metodo di sviluppo: ub-mode", e `.claude/skills/ub-mode/SKILL.md`, sezione "Strumenti e adattamenti Caronte", con la stessa regola in entrambi:
   - dopo ogni consegna che modifica codice, l'orchestratore esegue sempre crapper e mutator, limitati ai file di codice del piano e con i test mirati del piano come test command;
   - un mutator non eseguito lascia aperto il controllo di qualità e la fase non si chiude;
   - restano esenti solo documentazione e configurazione senza logica, con motivo esplicito nel brief.
2. Stessi due file, più `GUIDA.md` nella sezione sulla delega: i worker di sviluppo sono per default subagent Sonnet 5.5 con effort medium (implementazione-sonnet o ecc-tdd-guide) e lavorano sempre dentro una fase della catena ICM. Haiku resta per i casi meccanici già previsti, Opus per architettura e decisioni.
3. `GUIDA.md`, sezione "PTC locale": un'invocazione costa 1 lettura di budget; grammatica v2 con `values` e `concat`; misura dei token con `tools/ptc-local/token-usage.cjs`.
4. `.claude/skills/ptc-locale/SKILL.md`:
   - "Limiti e budget" con 1 lettura per invocazione e senza la frase "nessuna op di unione";
   - un esempio JSON "stato di più run" con `values` + `each` + `icmStatus` e un esempio con `concat`; ogni blocco json deve passare `validatePlan`;
   - restano "solo il coordinatore", "almeno 5", "lookup singolo", `--expect`, "opt-in", già verificati da `tests/ptc-local-skill.test.cjs`.
5. `tests/ptc-local-skill.test.cjs`: aggiungere le asserzioni per il punto 4 (presenza di `values` e `concat`, assenza della regola "1 lettura per chiamata interna").
6. `tests/regole-sviluppo.test.cjs` (nuovo):
   - verifica in `CLAUDE.md` e nella skill ub-mode la regola del mutator sempre eseguito e la regola Sonnet 5.5 medium con ICM;
   - verifica in `GUIDA.md` la regola di budget 1 lettura per invocazione.
   - Le asserzioni usano regex su frasi chiave, non sul testo intero.

## Divisione del lavoro
Worker (implementazione-sonnet, Sonnet 5.5 medium): tutti i file del punto 1-6; nessuno è un file di controllo. Il blocco di `CLAUDE.md` è la sorgente copiata dall'installer: mantenere titoli di sezione e struttura, perché `tests/routing.test.cjs` e `tests/auto-update.test.cjs` lo verificano. L'orchestratore esegue il verify completo della fase.

## Test minimi
Il worker esegue `node --test tests/regole-sviluppo.test.cjs tests/ptc-local-skill.test.cjs tests/ub-quality.test.cjs`. Routing e auto-update li esegue l'orchestratore nel verify.

## Vincoli
Documentazione e test di contenuto senza logica di prodotto: crapper e mutator non si applicano (motivo: nessun file di codice di prodotto modificato). Testo conciso, italiano, senza duplicare paragrafi già presenti.

## Handoff
`.icm/ptc-locale-v2/05_regole/output/ptc-locale-v2-001/handoff.md`: frasi aggiunte per file, test aggiunti, esito dei test mirati, log azioni e motivi.

## Criterio di arresto
Verify della fase verde e handoff scritto.
