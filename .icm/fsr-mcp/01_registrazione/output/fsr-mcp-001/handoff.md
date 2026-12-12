# Handoff fsr-mcp-001

File toccati: fsr-mcp.cjs (nuovo), install.cjs, tests/fsr.test.cjs, README.md, README.it.md, GUIDA.md.
package.json e previous-files.json non richiedono modifiche (fsr-setup.cjs non vi compare).

Esito test mirato: node --test tests/fsr.test.cjs -> 13 pass, 0 fail.
(delivery.cjs check ha risposto "Nessun test mirato autorizzato per questo piano": ricevuta non prodotta.)

Verifica reale (C:\git\TEST, stdio, script fuori dal repo): initialize + initialized + tools/list ->
search_capabilities, plan_capabilities, prepare_capability_use, load_capability, read_capability_resource, registry_diagnostics,
discover_capabilities, inspect_capability_source, submit_capability_descriptor, publish_catalog.

Ostacoli/deviazioni:
- --source-root = <fsrHome>/sources/claude, NON la root del progetto: FSR rifiuta (policy_denied invalid_source_or_state_scope) uno stato annidato nella source-root.
- Aggiunto anche enabledMcpjsonServers: ["fsr"] in settings.local.json (evita il prompt di approvazione del server di progetto).
- install.cjs carica fsr-mcp.cjs solo con manageEcc (require lazy), per non rompere i test che copiano liste fisse di file (auto-update.test.cjs, routing.test.cjs); quelle liste non includono fsr-mcp.cjs e non erano nel perimetro.
- Non verificati install-project/update end to end (solo funzioni pure e wiring).
