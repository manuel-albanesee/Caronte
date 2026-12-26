# Handoff 01_testi (claude-md-corto-001)

- Esito: CLAUDE.md passa da 17.567 a 10.978 byte. Testo identico a `input/claude-nuovo.md`, deciso da decisione-opus.
- File dal diff letto dal coordinatore: CLAUDE.md; `.claude/routing/CONSEGNA.md` (sezione «Metadati del brief e routing» e un paragrafo sulle soglie, applicati dal coordinatore perché file di controllo); `.claude/skills/sviluppo-icm/SKILL.md` (una frase al punto 6); `previous-files.json` (due hash); `tests/claude-md-corto.test.cjs` (nuovo).
- Test mirati: rieseguiti dal coordinatore e dentro `icm.cjs check` (nove file di test).
- `delivery.cjs check` del worker risponde «Nessun test mirato autorizzato»: gli hook del kit non sono attivi nel container cloud.
- Qualità: esente da crapper, dryer e mutator. Motivo: documentazione, elenco di hash e un file di test, nessun file di codice. Dryer: non applicabile.
- Suite completa: demandata alla CI della PR.

## Log di azioni e motivi

- Regole già imposte dal codice (metadati, classi, soglie, debito) spostate in CONSEGNA.md: il rifiuto dei validatori nomina comunque il dato mancante.
- Regole di giudizio non imposte dal codice lasciate in CLAUDE.md, anche a costo di una riduzione minore.
- Il nuovo test fissa un tetto di 11.500 byte e verifica che le regole spostate esistano nelle destinazioni.
