# Handoff 01_profilo (worker test-first)

## Log azioni e motivi
- Letti contratto, chain-profile.test.cjs, catena-icm.md, decisione-opus.md: modello di struttura e frontmatter.
- Creato `.claude/agents/architetto-icm.md` (Opus, effort high, maxTurns 40) con corpo del punto 1 del contratto.
- Creato `tests/architect-profile.test.cjs` (13 test, node:test, cartelle temporanee ripulite, symlink saltato su win32 se non creabile).
- Strict simulato impostando CARONTE_ISOLATION*, modulo `isolated-delivery.cjs` del kit e `moduleDigest(kit)` (come isolation-enforce.test.cjs), ripristinando l'ambiente.
- `delivery.cjs check <REVIEW_ID>` risponde "Nessun test mirato autorizzato per questo piano": i test sono stati lanciati direttamente con `node --test tests/architect-profile.test.cjs`.

## Esito oggi: 13 test, 8 rossi, 5 verdi
Rossi (motivo = implementazione mancante):
1. (a) ARCHITECT_PROFILE undefined.
2. (b) scritture ammesse: agent_type undefined, il worker cade nel ramo legacy ("not a git repository").
5. (c) Bash status|gate: stesso motivo.
7. (d) strict: stesso motivo.
8. (e) brief valido: "Specifica sia ICM_RUN sia ICM_STAGE."
11. (e) CAPABILITY: icm accettata per ricerca-haiku (nessun rifiuto).
12. (f) policy: classe catena-architettura mancante.
13. (f) routing: "Classe di routing sconosciuta: catena-architettura".
Verdi oggi (negano per il motivo sbagliato, diventano significativi con l'implementazione): 3, 4, 6, 9, 10.

## Interfaccia
ARCHITECT_PROFILE ed enforceWorker da delivery.cjs; validate(event, root); classe `catena-architettura` (maxModel opus, keywords senza sovrapposizioni con `catena`); CAPABILITY: icm. Test (f) richiede che `catena` con architetto-icm sia negata (/opus|tetto/). Test (d) atteso con messaggio /isolat|strict/i.

## Orchestratore (implementazione dei file di controllo)
- `delivery.cjs`: `ARCHITECT_PROFILE`, `enforceArchitect` (lettura, scrittura limitata, shell `icm.cjs status|gate`), `architectParts` con realpath e symlink pendenti negati, confronto senza maiuscole su `output` e `.state-*`, `registerArchitectRun` con scadenza `ARCHITECT_TTL_MS` (4 h) nello stato Git `claude-routing-work/architect-runs.json`.
- `validate-agent-brief.cjs`: `checkArchitectRun` (ICM_RUN sotto .icm, niente ICM_STAGE), `checkArchitectCapability` (CAPABILITY: icm solo per il profilo, niente REVIEW_ID), registrazione del run del brief dopo la validazione.
- `policy.json`: classe `catena-architettura` (maxModel opus, preferito architetto-icm); classe `catena` invariata.
- Revisione (ecc-code-reviewer): 3 rilievi. Corretti: scritture legate al run del brief (2), maiuscole e symlink pendenti (3). Il rilievo 1 (`verify` del manifest eseguito da `check`) è coperto da una regola della fase 02: il coordinatore rilegge il `verify` di ogni fase prima del gate.
- Test: `tests/architect-profile.test.cjs` 18/18; suite completa 450 passati, 0 falliti, 10 saltati. CRAP < 10 su tutte le funzioni nuove; `validate` resta sopra soglia (41 di complessità ciclomatica, CRAP 45.5): era già sopra soglia prima della modifica. Mutator non eseguito.
- Limite noto: `delivery.cjs check` risponde "Nessun test mirato autorizzato" per i piani del worker; i test sono stati eseguiti dall'orchestratore.
