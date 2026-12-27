# Handoff 02_avviso

Dryer: 0 coppie toccate, 0 motivate, 137 non toccate, log 24d0740b3a35

## Log (Keep a Log)
- Aggiunto `.claude/hooks/lint-notice.cjs`: funzioni esportate (parseInput, projectDir, noticeText, buildOutput, main), spawn iniettabile, `timeout: 3000`, mai errore. Motivo: contratto della fase.
- Aggiunta seconda voce SessionStart in `.claude/settings.routing.example.json`, prima voce invariata. Motivo: avviso a startup/resume.
- Aggiunta skill `.claude/skills/correggi-lint/SKILL.md`. Motivo: procedura della decisione.
- Aggiunto `tests/lint-notice.test.cjs`, incluso il caso di unione settings con install.cjs su progetto già installato. Motivo: criteri di accettazione.
- install.cjs non modificato: l'unione per nome di file basta, il test lo conferma.
- Crapper, mutator, commit e suite intera non eseguiti (competono all'orchestratore).
