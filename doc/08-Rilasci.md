# 08 · Build, staging e promozione in produzione

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P07 · Modulo proposto** `factory/release/`

Integrare GitHub Actions e, per il progetto pilota, adattatori Vercel e Supabase. L'autorizzazione alla pubblicazione è separata dall'approvazione del codice. Il flusso di default del Core rimane invariato. Usare un ambiente di prova con dati sintetici.

## Contratto di integrazione

Il comando proposto `caronte factory release --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "action": "stage",
  "candidateRef": "build-7",
  "qaRef": "trace-7",
  "environment": "staging",
  "previousRef": "release-6",
  "migrationRef": "migration-7"
}
```

action ammette prepare, stage, promote, verify e rollback. Ogni intento specifica ambiente, digest immutabile e precedente release. In produzione richiedere approvazione nominativa valida legata a digest, ambiente, piano dati e scadenza.

**Esito nominale** — `release.staged`. Salvare releaseRef, commit, artefatto, impronta delle impostazioni pubbliche, versione schema, esito QA, URL di prova e identificativo esterno. Promozione e ripristino producono eventi separati.

## Ordine di implementazione

### 08.1 · `prepare.cjs`

Verificare branch dedicato, stato Git e autorizzazione ad aprire una PR. Far eseguire alla CI su checkout pulito installazione da lockfile, suite, build e inventario delle dipendenze. Non esporre credenziali di deploy a codice non approvato. Conservare commit, digest e risultati. Se cambia il commit di merge, rivalidare.

### 08.2 · `migrate.cjs`

Classificare ogni modifica dati come additiva, trasformativa o distruttiva. Per il pagamento introdurre prima la chiave opzionale, censire duplicati, correggerli con decisione esplicita, popolare in lotti ripetibili e verificare unicità prima del vincolo. Provare backup e ripristino in ambiente separato. Rinviare rimozioni a una release successiva.

### 08.3 · `stage.cjs`

Distribuire con configurazione di prova e database separato. Eseguire Playwright con utenti cliente e cassiere. Verificare ingresso QR, ordine, pagamento concorrente, aggiornamento dello stato e accessi negati. Conservare log depurati e associazione tra deployment e build.

### 08.4 · `promote.cjs`

Bloccare l'ambiente con chiave univoca. Verificare firma o sessione dell'approvatore, digest, validità e mancato utilizzo. Se possibile promuovere lo stesso artefatto. Quando il target impone una rebuild, confrontare configurazioni e rieseguire QA sul nuovo digest prima di chiedere nuova approvazione. Registrare intento prima dell'API e riconciliare il deployment remoto al riavvio.

### 08.5 · `rollback.cjs`

Eseguire smoke test senza pagamenti reali. Con errore critico sospendere traffico o promozione secondo policy. Ripuntare alla release nota solo se compatibile con lo schema corrente e autorizzata. Se la migrazione è incompatibile, aprire incidente e pianificare correzione in avanti. Evitare ripristini automatici del DB che perderebbero ordini successivi.

## Collaudo · `tests/factory/release.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M08-01 | Modificare digest dopo approvazione|Promozione respinta |
| M08-02 | Fallimento E2E su staging|Produzione invariata |
| M08-03 | Timeout dopo risposta remota persa|Ricerca per releaseRef prima di qualsiasi nuovo invio |
| M08-04 | Vecchia build incompatibile con schema|Rollback bloccato e incidente aperto |
| M08-05 | Riutilizzare approvazione consumata|Nessuna nuova promozione |

## Esercizio e criterio di consegna

Misurare tempo dalla PR allo staging, rilasci falliti e tempo di ripristino. Consegnare un verbale di prova con deploy su ambiente effimero, guasto simulato e ripristino verificato. Il primo rollout reale richiede configurazione separata di account, segreti e autorizzazioni per ciascun ambiente.

## Spedizione per unità verificabili

Il piano di rilascio esplicita PR, dipendenze, file consentiti, prova indipendente e piano di rientro per ogni unità. Associare ogni via libera al commit effettivo. Il playbook di apertura PR produce una bozza fino ad autorizzazione. I watcher della CI leggono lo stato e rispettano deadline e policy del progetto.

**Collaudo PS-08** — Un rebase cambia il commit. Le approvazioni relative al vecchio candidato non autorizzano la promozione.

Riferimenti pstack · [principle-sequence-verifiable-units](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/principle-sequence-verifiable-units/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
