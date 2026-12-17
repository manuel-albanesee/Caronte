# Fase 04_integrazione: skill opt-in (solo se la misura e' favorevole)

Comandi dalla root. Parte solo se `misura.md` della fase 03 riporta Decisione "proseguire".

## Cosa fare
- Skill `.claude/skills/ptc-locale/SKILL.md`: quando usare il runner (fan-out o aggregazioni su almeno 5 letture) e quando no (lookup singolo); formato del piano con un esempio; invocazione via Bash sotto GateGuard e RTK; chi puo' usarlo (coordinatore e worker con Bash); limiti e significato degli errori; il piano scritto dal modello non e' deterministico, l'esecuzione si'.
- Test `tests/ptc-local-skill.test.cjs`: la skill esiste, ha frontmatter valido e i suoi esempi di piano passano `--validate` del runner.

## Fuori da questa fase (richiedono aggiornamento del manifest prima del gate)
- Distribuzione nel kit (`install.cjs`, `previous-files.json` con hash, `GUIDA.md`).
- Aggancio al budget del coordinatore se la fase 02 lo ha rimandato (hook in `.claude/hooks/`).
Se l'utente li approva, l'orchestratore aggiunge le fasi o gli output al manifest e ripete il gate.

## Handoff
`.icm/ptc-locale/04_integrazione/output/ptc-locale-001/handoff.md`.

## Criterio di arresto
Test della fase verdi e handoff scritto. Comportamento di default di Caronte invariato.
