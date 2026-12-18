# Handoff 02_integra_guida (ptc-plan-001)

- Aggiornato `docs/Caronte_Piano_Integrazione_PTC.md` senza rimuovere le fasi 0-4: motivo, integrare la guida come fonte secondaria.
- Nuova sezione "Integrazione della guida dell'utente": tabella A/B/C, "Discrepanze da verificare in Fase 0", backlog (CaMeL, ACID/rollback, tool autogenerati, DSL, PII, SLM) e framework non adottati.
- Fase 0 (discrepanze, header configurabile, versione strumento), Fase 1 (controllo a singola ricerca, scenari 10+ strumenti, metriche, soglia 20% invariata), Fase 2 (routing, maxToolCalls, backoff, container.id, caching, telemetria), Fase 3 (OWASP, confini di sicurezza) estese; rischi e domanda finale aggiornati.
- Discrepanze: (1) header beta `advanced-tool-use-2025-11-20` assente nella pagina ufficiale; (2) `code_execution_20250825` contro `20260120`/`20260521`; (3) provider (Vertex, Bedrock, Foundry) e date di ritiro Sonnet 4.5/Opus 4.5 solo dalla guida.
- Numeri del vendor e identificativi arXiv marcati "non verificato" (nessun accesso alla rete). Nessun codice né altri file toccati; nessun test applicativo (solo documentazione).
