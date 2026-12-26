# Fase 06_doc: documentazione e regole dell'autopilota

Comandi dalla root. Percorsi in backtick relativi alla root.
- Piano: [../01_piano/output/autopilota-001/piano.json](../01_piano/output/autopilota-001/piano.json), voce `stages["06_doc"]`.
- Disegno: [../input/disegno.md](../input/disegno.md), sezioni 1 e 4.
- Handoff di 04 e 05 (tabella dei punti non verificati): `.icm/autopilota/04_modulo/output/autopilota-001/handoff.md` e `.icm/autopilota/05_hook/output/autopilota-001/handoff.md`. Sono letture di riferimento.

## Obiettivo
Documentare per l'utente e per il coordinatore come si approva, si controlla e si ferma l'autopilota, cosa garantisce la ricevuta di qualità e quali rischi restano dichiarati.

## Esenzione dai tool di qualità
Solo documentazione, senza logica eseguibile: crapper, dryer e mutator non si applicano (`noQualityReason` del piano). Nessun file di codice o test viene modificato.

## Input
- `.icm/autopilota/01_piano/output/autopilota-001/piano.json`
- `.icm/autopilota/input/disegno.md`
- `.claude/routing/autopilot.cjs` e `.claude/hooks/coordinator-stop.cjs` (sola lettura: la documentazione descrive il comportamento reale)
- `CLAUDE.md`, `.claude/skills/sviluppo-icm/SKILL.md` e `.claude/skills/ub-mode/SKILL.md` (anche output)
- `tests/ub-quality.test.cjs`, `tests/protocol-opus-rule.test.cjs` e `tests/ptc-local-skill.test.cjs` (sola lettura): asseriscono testi di `CLAUDE.md` e della skill ub-mode, e devono restare verdi.

## Output (uniche scritture ammesse)
Worker, `implementazione-haiku`:
- `docs/Caronte_Autopilota.md` (nuovo):
  - comandi `autopilota approva <manifest> <impronta>`, `autopilota stato` e `autopilota stop`;
  - come ottenere l'impronta con `node .claude/routing/autopilot.cjs fingerprint <manifest>`, e il fatto che il coordinatore mostra in chat la riga pronta per chi non ha un terminale;
  - perché vale solo un prompt `human` (né le notifiche né gli handback);
  - stati `on|waiting|paused|done|off` e limiti (continuazioni 2×fasi+2, token, stalli, scadenza 24 h, Git pulito);
  - ricevuta di qualità: `quality.json`, `review.json`, `quality-receipt.cjs check`, CRAP<10 sulle funzioni toccate, mutanti eliminati o motivati;
  - le due forme valide del verify di una fase di codice, come definite in `autopilot.cjs`, e qui riassunte:
    - (a) forma diretta: `node .claude/routing/quality-receipt.cjs check <dir> …`;
    - (b) wrapper `node -e`: il suo testo richiama `quality-receipt.cjs` e `check`, e cita la directory esatta della fase, anche composta da costanti (es. `O+STAGE`); non cita la directory di un'altra fase.

    Per la forma (b) va scritto in chiaro che il controllo sul testo non prova l'esecuzione. La garanzia è che `fingerprint` e la conferma di approvazione mostrano all'utente la riga `verify wrapper (forma b): …`, e che l'impronta congela il manifest;
  - una sezione `## Rischi` con i rischi della sezione 4 e l'esito della tabella di 04/05: limite di blocchi Stop consecutivi, pressione di Esc, `session_id` alla ripresa, prompt pianificati, falsificazione via Bash, timeout (verify 600 s, Stop 30 s) e `stop_hook_active`. Ogni rischio non verificabile senza sessione Claude è dichiarato come tale, con il comportamento sicuro (`paused`).
- `CLAUDE.md`: aggiungere una regola breve, nello stile del file, che rimanda a `docs/Caronte_Autopilota.md`. Contiene:
  - l'approvazione solo da prompt dell'utente con `autopilota approva`;
  - `autopilota stop` da chiunque;
  - il coordinatore che mostra impronta e riga di approvazione in chat;
  - nessuna fase di codice chiusa senza `quality-receipt` valida.

  Non cambiare le altre regole: i test elencati sopra ne controllano il testo.
- `.claude/skills/sviluppo-icm/SKILL.md`: come si prepara una catena per l'autopilota (fasi di codice con output `quality.json`/`review.json` e verify `quality-receipt.cjs check <dir> --tests …`) e come si riprende da `paused`.
- `.claude/skills/ub-mode/SKILL.md`: nella sezione degli adattamenti Caronte, la ricevuta `ub-quality --run --receipt` e il check `quality-receipt`. Non aggiungere «main line» fuori dalla nota di adattamento: `tests/ub-quality.test.cjs` lo vieta.
- `.icm/autopilota/06_doc/output/autopilota-001/handoff.md`

`doc/03` (specifica Factory) NON si modifica: il disegno la citava, ma la documentazione va nel nuovo file sotto `docs/`.

## Test mirati
`node --test tests/ub-quality.test.cjs tests/protocol-opus-rule.test.cjs tests/ptc-local-skill.test.cjs`

## Verifica (manifest)
`node -e` dalla root. Controlla:
- in `CLAUDE.md`: «autopilota approva», «autopilota stop», «quality-receipt», «docs/Caronte_Autopilota.md»;
- nel nuovo doc: i tre comandi, «human», «quality.json», «review.json», «quality-receipt.cjs check», «fingerprint», l'intestazione `## Rischi`, «Esc», «session_id», «consecutiv», «paused»;
- in sviluppo-icm SKILL: «autopilota», «quality.json»;
- in ub-mode SKILL: «quality-receipt», «--receipt»;
- l'esistenza dell'handoff.

Poi esegue i tre test mirati.

## Criterio di arresto
Verify verde e soli quattro file più l'handoff. Il check ICM lo esegue l'orchestratore.
