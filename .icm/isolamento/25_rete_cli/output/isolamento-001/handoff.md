# Handoff fase 25_rete_cli

File modificati: isolate-cli.cjs, tests/isolate-cli.test.cjs (tests/isolation-wiring.test.cjs invariato: il suo controllo esistente che install.cjs non cita CARONTE_ISOLATION copre il vincolo opt-in).

## Diff in sintesi (isolate-cli.cjs)
- KEY_NET = CARONTE_ISOLATION_NET_ALLOW, aggiunta a OWNED_KEYS (disable la rimuove).
- enable: flag --net-allow ripetibile (anche --net-allow=...), validato con isolation.validateNetAllow (max 8); non valido = exit 64, nessuna scrittura. Senza flag la chiave non viene scritta.
- isolationState.netAllow: parse dei settings con validateNetAllow; valore non valido = lista vuota (fail-closed). status mostra la lista.
- run: --phase install|run (default run). SPEC_KEYS invariato (nessuna chiave di rete). Il runner riceve sempre opts.netAllow ([] in fase run).

## Condizioni che bloccano la fase install (exit 78, "fase-install-non-ammessa", nessuno spawn)
1. backend diverso da sandlock (fake, mxc).
2. command non in npm/pnpm/yarn.
3. command non in CARONTE_ISOLATION_TOOLS.
4. primo arg non in install, ci, i, add.
5. --ignore-scripts assente (match esatto).
6. qualche arg inizia con --registry, --userconfig, --globalconfig, --prefix o contiene "://".
7. nessuna voce valida in CARONTE_ISOLATION_NET_ALLOW.
Prima restano i blocchi esistenti (isolamento non attivo, tool-non-elencato).

## Verifica
node --test tests/isolate-cli.test.cjs tests/isolation-wiring.test.cjs tests/isolation.test.cjs: 96 test, 93 pass, 0 fail, 3 skip (sandlock reale su win32). 8 nuovi test "fase25". Nessuna rete reale, nessuna cartella lasciata in os.tmpdir() dai nuovi test. Suite completa non eseguita.
