# M00.02.01 — Invocazione del provider

Il repository non contiene il client Claude Code né il punto interno che invoca il provider. Il confine osservabile è l'evento PreToolUse Agent/Task: validate-agent-brief.cjs validate riceve tool_name e tool_input, estrae subagent_type e prompt, valuta stageContext, checkRouting e quindi authorize per le scritture; il client esterno esegue la chiamata dopo l'esito dell'hook. I campi model ed effort sono letti da policy.cjs checkModel; la risoluzione modello è richiesta, frontmatter, CLAUDE_CODE_SUBAGENT_MODEL, poi inheritedModel della policy. Il codice non dimostra l'interfaccia completa del client o del provider: le relative opzioni non sono deducibili dalla baseline.

Fonti: .claude/hooks/validate-agent-brief.cjs:270-290; .claude/routing/policy.cjs:112-137, 285-300, 313-330. Comando di ricerca: rg -n 'stageContext|checkRouting|authorize\(|subagent_type|input.model|input.effort' .claude.
