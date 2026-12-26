# Handoff 02_changed

Esito: T1, T2 e T3 applicati a CLAUDE.md, SKILL.md di ub-mode e previous-files.json. Diff Git letto dall'orchestratore.

| Criterio | Esito | Prova |
| --- | --- | --- |
| C1 | soddisfatto | un solo hunk, riga 34 |
| C2 | soddisfatto | un solo hunk, riga 162 |
| C3 | soddisfatto | aggiunto solo l'hash di SKILL.md alla base 8a6ec4d, calcolato da Git |
| C4 | soddisfatto | nessun `--changed` nei due testi; contratti ICM chiusi invariati |
| C5 | soddisfatto | tre file di test mirati: 260 pass, 0 fail, 2 skip |

Azioni e motivi:
- Decisione dell'utente: correggere i testi, non implementare l'opzione. ub-quality.cjs tratta `--changed` come un file e lo scarta.
- Il limite alle funzioni modificate vale solo con `--receipt`, letto in `loadReview` e `planMode`.
- L'hash serve ad aggiornare i progetti installati senza «Conflitto, file personalizzato».
- Suite completa con entrambe le fasi applicate: 2085 test, 2074 pass, 0 fail, 11 skip.

Limiti dell'ambiente:
- Nella sessione gli hook del kit non sono registrati e RTK e FastSkillRetrieval non sono installati. I brief riportano FSR_SKIP.
- `delivery.cjs check` ha risposto «Nessun test mirato autorizzato per questo piano» perché l'hook non ha attivato il piano. Manca quindi la ricevuta di delivery: i test mirati li ha eseguiti direttamente l'orchestratore e li riesegue il verify della fase.
- Crapper, dryer e mutator non eseguiti: esenzione, nessun file di codice modificato.
