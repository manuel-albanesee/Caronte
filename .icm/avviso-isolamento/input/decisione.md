# Decisione: avviso che invita ad attivare l'isolamento dei subagent

Fonte: decisione-opus, con correzioni del coordinatore marcate [C]. Base Git `4b0dd22`.
Fatti di partenza: [fatti.md](fatti.md).

## Scopo
In modalità normale i profili del kit restano limitati come oggi. Per gli altri subagent (plugin
ECC, agent dell'utente, integrati) nessun nuovo blocco: Caronte mostra all'utente un avviso che
lo invita ad attivare l'isolamento dei subagent.

## Decisioni
- D1. Evento PreToolUse `Agent|Task`, in `.claude/hooks/validate-agent-brief.cjs`, solo dopo che
  `validate` è passato.
- D2. Uscita solo `{"systemMessage": "..."}`: nessun `hookSpecificOutput` né
  `permissionDecision`; il flusso dei permessi non cambia.
- D3. Scatta solo se tutte vere:
  - `tool_name` è `Agent` o `Task`;
  - `env.CARONTE_ECC_FULL === '1'`;
  - l'evento non ha `agent_id`;
  - il profilo (`subagent_type`, oppure `general-purpose` se manca) non è un profilo del kit
    (`isKitProfile`) e non è `Explore`;
  - il prompt non ha una riga che corrisponde a `/^REVIEW_ID:[ \t]*\S/m`;
  - `loadIsolation(root, env).active === false`.
- D4. `Explore` escluso per nome. Nessun parser dei tools dichiarati dall'agent.
- D5. Senza `subagent_type` vale `general-purpose`: avviso.
- D6. Nessun avviso nelle sotto-deleghe (evento con `agent_id`).
- D7. Una volta per sessione: flag `isolationNoticeAt` nello stato di `policy.cjs` tramite una
  nuova funzione esportata `claimOnce(root, session, key)`:
  - restituisce `null` se `readState` dà `null`;
  - restituisce `false` se `state[key]` è già valorizzato;
  - altrimenti scrive `Date.now()` in `state[key]` con `writeState` e restituisce `true`;
  - conserva tutte le altre chiavi dello stato.
- D8. Isolamento richiesto ma non valido (`active: true` con `error`): nessun avviso, i worker
  sono già negati.
- D9. Un errore dell'avviso non blocca mai la delega: `isolationNotice` cattura tutto e
  restituisce `null`; la chiamata sta fuori dal `try` che produce il deny.
- D10. Nessun file nuovo distribuito. Gli hash precedenti (contenuto a `4b0dd22`) di
  `.claude/routing/policy.cjs` e `.claude/hooks/validate-agent-brief.cjs` vanno accodati in
  `previous-files.json`, chiave `sidebarHashes` (array nuovo se la chiave manca). Nessun'altra
  modifica a quel file.
- D11. Testo per piattaforma. [C] Verificato in `isolation.cjs` (`createMxcAdapter`): il backend
  mxc fa solo il probe e ogni `run` è BLOCCATO (`run-non-attestato`), quindi su Windows con mxc
  i test delle consegne non partono. L'avviso win32 NON consiglia `--backend mxc`: consiglia
  Caronte in WSL2 con Sandlock. Sandlock va installato a parte.

## Funzioni (in validate-agent-brief.cjs, esportate)
- `noticeText(profile, platform = process.platform)`: se `profile` non corrisponde a
  `/^[\w:.-]+$/` usa `general-purpose`.
- `needsIsolationNotice(event, root, env = process.env)`: condizioni D3.
- `isolationNotice(event, root, env = process.env, platform = process.platform)` restituisce
  `string|null`: controlla D3, poi `claimOnce`, poi `noticeText`; ogni eccezione dà `null`.

## Testo esatto
Inizio comune (con `<agent>` sostituito dal profilo):

```text
Caronte: il subagent "<agent>" non è un profilo di Caronte e in modalità normale Caronte non limita le sue scritture né la shell. 
```

linux, in coda:

```text
Per limitarlo installa Sandlock (kernel Linux 6.12 o successivo) e attiva l'isolamento dei subagent: caronte isolate enable --backend sandlock. Con l'isolamento attivo i subagent senza piano possono solo leggere e i flussi /ecc: che scrivono si fermano. Il confinamento è attestato solo su alcuni host: docs/Caronte_Dossier_Accettazione_Isolamento.md. 
```

win32, in coda:

```text
Per limitarlo usa Caronte in WSL2 con Sandlock e attiva l'isolamento dei subagent: caronte isolate enable --backend sandlock. Su Windows il backend mxc non esegue ancora i test delle consegne. Con l'isolamento attivo i subagent senza piano possono solo leggere e i flussi /ecc: che scrivono si fermano. 
```

altri sistemi, in coda:

```text
Su questo sistema non c'è un backend di isolamento dei subagent: controlla con attenzione le richieste di permesso di Claude Code. 
```

Fine comune:

```text
Questo avviso compare una volta per sessione.
```

Ogni parte termina con uno spazio tranne la fine comune: le parti si concatenano senza
separatori aggiuntivi.

## Casi
1. Agent plugin (`ecc:foo`) senza piano, primo della sessione: solo `systemMessage`.
2. Seconda delega nella stessa sessione: niente.
3. `subagent_type` assente: avviso con `general-purpose`.
4. Profilo del kit: niente.
5. `Explore`: niente.
6. Prompt con riga `REVIEW_ID:`: niente.
7. Evento con `agent_id`: niente.
8. `CARONTE_ECC_FULL` diverso da `1`: niente.
9. Isolamento attivo valido o attivo con errore: niente.
10. Senza stato (`session_id` o Git assente): niente, delega non negata.
11. Eccezione interna: niente, delega non negata.
12. Brief non valido: deny come oggi, senza `systemMessage`.
13. Tre piattaforme: testo esatto.
14. Nome con caratteri non ammessi: `general-purpose`.
15. Flusso nativo `/ecc:` dal thread principale: avviso se è il primo.

## Criteri di accettazione
- c1 Caso 1 con la sola chiave `systemMessage` nell'uscita.
- c2 Casi 2 e 4-10 senza uscita.
- c3 Casi 10-11 senza deny.
- c4 Deny invariato; asserzioni esistenti di `tests/routing.test.cjs` e `tests/policy.test.cjs`
  non modificate.
- c5 Testo esatto per le tre piattaforme.
- c6 `claimOnce` conserva le altre chiavi dello stato.
- c7 Settings, matcher e installer non toccati.
- c8 Hash precedenti presenti in `previous-files.json`.
- c9 `isolationNotice` chiamata solo dopo `validate` riuscito e fuori dal `catch` del deny.
- c10 CRAP<10, mutanti uccisi o motivati, riga `Dryer:` nell'handoff.

## Rischio aperto
La documentazione degli hook non dice esplicitamente che un PreToolUse con il solo
`systemMessage` sia mostrato all'utente: serve una prova in una sessione reale di Claude Code.
I test automatici provano l'uscita dell'hook, non la sua visualizzazione.

## Riferimenti per i test
- Fixture per isolamento attivo: `tests/isolation-enforce.test.cjs` o
  `tests/isolation-wiring.test.cjs`.
- Modello end-to-end dell'hook: `fullEccHook` in `tests/routing.test.cjs` (circa riga 142).
