# Handoff 03_collegamento

File: `tests/isolation-wiring.test.cjs` (nuovo). Nessun altro file toccato.

Copertura (script reali via CLI, progetto/repo sintetici in tmpdir, marcatore creato dal comando verificato):
1. Senza opt-in: ICM check e delivery check passano, il comando gira (marcatore presente).
2. Opt-in senza modulo: BLOCCATO modulo-isolamento-mancante, marcatore assente (ICM e delivery).
3. Modulo non assoluto (stesso messaggio del caso 2) e inesistente (BLOCCATO modulo-isolamento-non-caricabile): marcatore assente.
4. Modulo valido senza backend: BLOCCATO backend-mancante, marcatore assente.
5. Backend fake con ALLOW_FAKE=1: check passa, stdout del figlio nel log, ricevuta pass (ICM state status pass; delivery test.json ok=true).
6. Backend sandlock e mxc: BLOCCATO, marcatore assente.

Esito: delivery check mirato ok (exit 0, ricevuta test.json).

Limiti:
- delivery verificato via CLI `plan` + `check`; active.json scritto a mano nella fixture (grant e sessione simulati).
- sandlock/mxc: l'esito BLOCCATO dipende dal nucleo attuale (backend non disponibili); se in futuro un backend reale fosse presente il test andrebbe adattato.
- Il fake gira node (anche `node --test`) senza problemi sul comando scelto.

Difetti trovati nel collegamento: nessuno.
