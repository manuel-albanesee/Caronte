# Handoff 01_default ub-mode-001

Log azioni e motivi:
1. Letti contratto, CLAUDE.md e SKILL.md di ub-mode: servono testo originale e adattamenti 1-5.
2. Scritto prima tests/ub-quality.test.cjs (TDD); eseguito: rosso (modulo ub-quality.cjs assente), motivo atteso.
3. Scritto tools/ub-quality/ub-quality.cjs: buildPlan puro, checkTools, CLI --check/--plan/--run; nessuna rete, nessuna installazione, --run solo se i tool ci sono.
4. Copiati LICENSE (MIT) e SKILL.md in .claude/skills/ub-mode/; "main line" sostituito nel corpo, sezione "Strumenti e adattamenti Caronte" in coda con provenienza in testa.
5. Test: un caso (--plan) falliva perche' le righe "scartato" citavano i nomi dei file; corretto il test per controllare solo le righe di comando.
6. Aggiunta in CLAUDE.md la sezione "Metodo di sviluppo: ub-mode (default)", prima di "Chat principale"; altre regole invariate.
7. Test mirato `node --test tests/ub-quality.test.cjs`: vedi riepilogo del worker per il conteggio.
8. Non eseguiti: delivery check, suite completa, crapper/dryer/mutator (compito dell'orchestratore).

Per distribuire ub-mode nell'installazione: install.cjs tratta come asset del kit i file sotto .claude/ (c'e' codice specifico solo per caronte-panel) e previous-files.json elenca con hash sha256 i file noti del kit. Servirebbe: aggiungere in previous-files.json le voci per .claude/skills/ub-mode/SKILL.md e LICENSE (e per tools/ub-quality/ub-quality.cjs se `tools/` viene installato; verificare in install.cjs se la cartella tools e' coperta), rigenerare gli hash e verificare con i test di installazione. I tool unclebob restano da clonare a mano in UB_TOOLS_DIR.
