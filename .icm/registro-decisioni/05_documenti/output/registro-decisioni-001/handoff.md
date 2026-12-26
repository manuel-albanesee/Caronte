# Handoff 05_documenti - registro-decisioni-001

Dryer: non eseguito, la fase contiene solo testi e hash.

## Keep a Log

- Letti CONTEXT.md e punto 9 di decisione.md; esito fase 04: 4/4 e 2/2, nessun blocco.
- Script usa e getta /tmp/ins05.cjs: estrae i cinque blocchi text dal punto 9, cosi i testi sono identici.
- decisione/SKILL.md: secondo blocco prima di "Avvia `decisione-opus`" (una sola occorrenza).
- procedure/SKILL.md: terzo blocco in fondo al paragrafo "Il coordinatore prepara brief", dopo uno spazio.
- CLAUDE.md: quarto blocco come ultima riga della sezione Brief; 11319 byte (limite 11500).
- CHANGELOG.md: "# Changelog", riga vuota, quinto blocco con riga vuota finale, resto invariato.
- previous-files.json: in sidebarHashes (chiavi non presenti, aggiunte in coda) sha256 alla base 13a45ed: decisione e19c3d39..., procedure e2e0fd4a...; JSON valido.
- Esente da mutator e crapper: solo testi e file di hash, senza logica.
- Test mirati: 31 pass, 0 fail.
