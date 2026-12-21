# Handoff fase 02_policy (ptc-v3-001)

## Azioni e motivi
- Rimossa la regola «PTC di default da 5 letture in su» da CLAUDE.md, README.md, README.it.md, GUIDA.md, SKILL.md, Contratto, Default.md e dalla RUN_DESC del server MCP. Motivo (C1): il benchmark A/B non ha mostrato risparmio di token, la soglia non e confermata dai dati. La regola ora e qualitativa: PTC quando un singolo Read/Grep non basta e serve un'aggregazione locale ripetibile; nativi per i lookup singoli.
- Esplicitato che `ptc_run` valida internamente e `ptc_validate` resta solo per debug. `runPlan` chiama `checkPlanText` prima di ogni I/O: parita di errore ed exit code verificata dal test.
- T03: in `tools/ptc-local/ptc-local.cjs` aggiunti `LITERAL_REF`, `walkStrings`, `checkLiteralRefs` (chiamata in `validateToolStep`). Una stringa esattamente `"${id}"` con id in scope da E_REF con suggerimento `{"ref":"id"}`. Id sconosciuti e testi piu lunghi restano letterali. Nessun nuovo codice errore. Controllati solo gli args dei passi tool.
- T21: nessuna modifica al codice; il test prova che `validateOnly` non legge sotto la root (spia su fs).

## File toccati
tools/ptc-local/ptc-local.cjs, tools/ptc-local/ptc-mcp-server.cjs, CLAUDE.md, README.md, README.it.md, GUIDA.md, .claude/skills/ptc-locale/SKILL.md, docs/Caronte_PTC_Locale_Contratto.md, docs/Caronte_PTC_Default.md, tests/ptc-run-policy.test.cjs (nuovo), tests/protocol-opus-rule.test.cjs, tests/ptc-local-skill.test.cjs.

## Test aggiornati
- protocol-opus-rule e ptc-local-skill: l'asserzione `>= 5 letture` / `almeno 5` e stata invertita (doesNotMatch) e sostituita da `aggregazion`, perche la regola non ha piu soglia.

## Verifica
`node .claude/routing/delivery.cjs check ae824cb3-8565-4fe7-bc37-b7c3840388e1`: 6 file su 6 con exit 0. Ricevuta: C:\git\Caronte\.git\claude-routing-work\ae824cb3-8565-4fe7-bc37-b7c3840388e1\test.json

## Mutanti sopravvissuti (secondo giro)
- ptc-local.cjs:99 `m[1]` -> `m[0]`: ucciso da un test che asserisce `{"ref":"<id>"}` e `il passo "<id>"` per due id diversi (hits, file_list) e per l'alias `as`.
- ptc-local.cjs:92 `||` -> `&&` in walkStrings: ucciso da args con `startLine: null` (con `&&`, `has(null,'ref')` lancia TypeError, quindi E_INTERNAL). Per numeri e booleani il mutante e equivalente (`hasOwnProperty.call(3,'ref')` non lancia e `Object.values(3)` e vuoto). Per un oggetto `{ref}` valido e equivalente, perche il valore e una stringa che non combacia con `${id}`; il test lo copre comunque.
- Caso alias `as` in T03 aggiunto. Nota: gli id ammettono solo `[a-zA-Z][a-zA-Z0-9_]{0,31}`, senza trattino.
- Check rieseguito: 6 su 6 verdi, stessa ricevuta test.json.

## Aperto
- Crapper e mutator su ptc-local.cjs (`checkLiteralRefs`, `walkStrings`) non eseguiti: spettano all'orchestratore.
- Suite completa non eseguita. Il test T03 con alias `as` non e coperto.
- `install.cjs` non verificato per un testo proprio della regola; il test ptc-local-skill sul blocco installato e verde.
