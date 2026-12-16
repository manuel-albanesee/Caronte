# 30_check_review_isolati — test di check e review sulla copia candidata (V03 congelamento)

Il coordinatore ha GIÀ implementato in `.claude/routing/delivery.cjs` (file di controllo, NON toccarlo): `checkIsolated`, `reviewIsolated`, `freezeIsolated`, il ramo `spec.isolation` di `check` e di `review`, `remove`. Leggi `.icm/isolamento/DESIGN-L3.md` (punti 4-5) e quel codice. La fase 29 ha già creato `tests/isolation-candidate.test.cjs` con helper per repo temporaneo, ambiente isolato e piano: riusali (puoi esportarli in un file `tests/helpers/` nuovo se serve, oppure aggiungere i nuovi casi nello stesso file).

Compito: aggiungere in `tests/isolation-candidate.test.cjs` (e SOLO lì, più l'handoff) i casi sotto. Il worker del test simulato scrive nella copia con fs (nei test non c'è Claude: modifica i file della copia direttamente). Il backend è il fake con ALLOW_FAKE come nei test esistenti, quindi la ricevuta risulta `simulated`: il codice di review usa `allowSimulated: true` e propaga `simulated` nelle evidenze.

Casi:
- V03 congelamento: repo con 3 file tracciati (a modificare, b da cancellare, c nuovo non esistente in HEAD ma elencato in spec.files). Piano isolato con test mirato che passa nella copia. Nella copia: modifica a, crea c, cancella b (via comando `remove` o fs). `review` dà `changed` uguale ad attese (a M, b D, c A), `frozen.json` con preimage/postimage coerenti, `candidate.patch` presente, e l'albero reale invariato: `git status --porcelain` vuoto e contenuto dei file reali identico a prima.
- check: dopo `check` esistono `test.json` (con candidateDigest e patchDigest) e una ricevuta firmata in `.git/claude-routing-work/isolation/receipt-<id>-chk-*.json`; la copia di verifica `verify-*` e la cartella `base-*` sono rimosse; i test sono stati eseguiti nella copia, non nel repo reale (es. il test mirato scrive un file marcatore nella cwd e il marcatore compare solo nella copia di verifica rimossa: verifica indirettamente con un test che stampa process.cwd() e confronta con il percorso del repo reale).
- review `pass` solo con ricevuta valida; candidato cambiato dopo check -> `checks: 'stale'`; senza check -> `not-run`; file fuori da spec.files nella copia -> review ritorna `diff: 'rejected'` con il motivo e rilascia `active.json`.
- Senza isolamento `review` e `check` si comportano come prima (la suite esistente lo copre: non toccarla).

Se un presupposto non regge, NON correggere delivery.cjs: riporta nell'handoff evento e uscita osservata. Nessuna cartella lasciata in os.tmpdir(). Verifica: `node .claude/routing/delivery.cjs check <REVIEW_ID>`.

Handoff: `.icm/isolamento/30_check_review_isolati/output/isolamento-001/handoff.md`.

Correzione aggiuntiva (stesso perimetro di consegna): `tests/policy.test.cjs` riga 11 crea con mkdtempSync una cartella `caronte config vuota-*` in os.tmpdir() (CLAUDE_CONFIG_DIR) e non la rimuove. Estendi il `test.after` di riga 22 perché rimuova anche `process.env.CLAUDE_CONFIG_DIR` (come già fa tests/routing.test.cjs). Misura prima/dopo con `node --test tests/policy.test.cjs`: nessuna nuova cartella `caronte config vuota-*` deve restare in os.tmpdir() (rimuovi con percorso letterale quelle preesistenti prima di misurare).
