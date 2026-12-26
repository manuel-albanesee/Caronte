# Aggiunte ai file di destinazione (testi di decisione-opus)

A) `.claude/routing/CONSEGNA.md`: nuova sezione subito prima della riga `## Percorso leggero e debito di qualità`.

```text
## Metadati del brief e routing

- In INPUT, su righe proprie e fuori dai blocchi di codice: `INPUT_FILES: ["percorso/relativo"]` per gli input necessari già esistenti; per una fase ICM `ICM_RUN: percorso/run.json` e `ICM_STAGE: id` su righe separate; in ogni delega `ECC_QUERY:` con 3-6 parole chiave in inglese (le descrizioni degli strumenti sono in inglese) ed `ECC_TOOLS: ["nome"]` con gli strumenti dell'indice FastSkillRetrieval (skill, agent e comandi, ECC compresi). Se FSR trova strumenti pertinenti, ECC_TOOLS ne include almeno uno, salvo `FSR_SKIP: <motivo concreto>`; `ECC_TOOLS: []` solo se la ricerca non trova nulla. Il subagent li usa prima di cercarne altri.
- In VINCOLI scrivi `ROUTING: <classe>`. Ogni agent installato (kit, utente, plugin ECC, integrati) è ammesso se il suo modello resta entro il tetto della classe, ma general-purpose e claude sono negati quando esiste uno specialista installato per la classe o trovato da FSR (elenco con modello e classi: `node .claude/routing/policy.cjs`). Per superare il tetto o il modello e l'effort dell'agent aggiungi `ESCALATION: <tentativo precedente e nuova evidenza>`; una ricevuta check ICM fallita della fase vale come evidenza.

```

B) `.claude/routing/CONSEGNA.md`: nuovo paragrafo, separato da righe vuote, dopo il primo paragrafo della sezione «Percorso leggero e debito di qualità» (termina con `I percorsi sensibili sono esclusi.`).

```text
Le soglie valgono per balanced e strict; i file di test contano nel totale dei file, non tra quelli di codice. Il gate nega anche i percorsi sensibili elencati in `lightPath` e un OBIETTIVO ampio. Interruttore: `CARONTE_LIGHT=off` o `lightPath.enabled=false` spegne il percorso leggero e la catena ICM resta ammessa. Regola per il kit: nel repository Caronte (sorgente del kit) `.claude/settings.json`, che non viene distribuito, imposta `CARONTE_LIGHT=off`; nei progetti destinatari il percorso leggero resta quello predefinito e la catena ICM serve solo oltre le soglie o quando la sceglie chi delega.
```

C) `.claude/skills/sviluppo-icm/SKILL.md`, punto 6, stessa riga, dopo `Verifica la ripresa a freddo leggendo solo catalogo, contratto, manifest e stato.`: uno spazio e poi

```text
I contratti selezionano nuove letture ma non cancellano la cronologia: scegli un contesto isolato solo se il beneficio supera l'overhead.
```

D) `previous-files.json`: in coda a `sidebarHashes[".claude/routing/CONSEGNA.md"]` e a `sidebarHashes[".claude/skills/sviluppo-icm/SKILL.md"]` lo sha256 della rispettiva versione alla base 6ed33f2, se non già in coda. Nient'altro cambia.
