# 01 · Analisi funzionale e versionamento dei requisiti

Caronte Factory · Specifica proposta 1.1 · 22 dicembre 2026

[Guida](00-Guida.md) · [Dati](11-Dati.md) · [Roadmap](15-Roadmap.md)

**P02 · Modulo proposto** `factory/requirements/`

Trasformare una richiesta in condizioni verificabili prima di generare codice. Si parte da un testo, un riferimento alla fonte e una revisione del progetto. Il brief attuale resta il formato della delega tecnica. Il requisito sopravvive a più deleghe e conserva le decisioni di chi commissiona il lavoro.

## Contratto di integrazione

Il comando proposto `caronte factory requirements --input request.json --json` riceve la busta definita in [Dati](11-Dati.md). Esempio del solo campo `payload` per il progetto dimostrativo SaliceSocialBar.

```json
{
  "source": "brief-01",
  "revision": 1,
  "id": "REQ-01",
  "actor": "cassiere",
  "action": "registra pagamento",
  "critical": true,
  "criteria": [
    {
      "id": "AC-01",
      "given": "ordine O7 in attesa",
      "when": "due invii con la stessa chiave",
      "then": "una transizione a pagato e una registrazione"
    }
  ]
}
```

source è un riferimento interno a una copia depurata e immutabile. Per ogni requisito servono ID stabile, revisione positiva, attore, azione, vincoli, criticità e criteri con ID univoco. Ogni criterio contiene precondizione, azione ed effetto osservabile. Le ipotesi sono separate dai fatti confermati.

**Esito nominale** — `requirements.approved`. Salvare spec.json e decisioni in artifacts. Restituire specRef, digest, revision e lista degli ID approvati. Lo scheduler importa soltanto questa revisione.

## Ordine di implementazione

### 01.1 · `ingest.cjs`

Limitare il testo, normalizzare UTF-8 e fine riga, conservare digest dell'originale e riferimenti ai paragrafi. Separare le istruzioni operative dal materiale del cliente. Mai tradurre un allegato in un comando ICM. Duplicati della stessa fonte riusano il documento.

### 01.2 · `extract.cjs`

Chiedere all'analista ECC una struttura con attori, flusso principale, alternative, dati, invarianti e domande. Per il pagamento distinguere doppio clic, concorrenza fra casse, chiave uguale con importo diverso e annullamento. Per tempi e accessibilità far specificare misura, ambiente e soglia. Se mancano, registrare una domanda.

### 01.3 · `validate.cjs`

Costruire la tabella delle transizioni ammesse. Esempio dimostrativo, attesa → pagato → preparazione → pronto. Un passaggio diretto attesa → pronto richiede una regola esplicita. Rifiutare ID ripetuti, criteri privi di effetto, riferimenti senza fonte e due effetti incompatibili sullo stesso stato. Ambiguità semantiche vanno a revisione umana.

### 01.4 · `approve.cjs`

Mostrare differenze alla revisione precedente, ipotesi e domande bloccanti con impatto. Registrare decisione, attore verificato e digest. Stati draft → needs_input oppure review → approved → superseded. Una domanda sui diritti di annullamento blocca solo i requisiti coinvolti, separandoli dal lotto approvato.

### 01.5 · `impact.cjs`

Alla revisione 2 confrontare per ID i digest dei criteri e delle regole comuni. Marcare come da rivalutare i task interessati e i loro discendenti. Conservare le vecchie prove a fini storici. Esigere una nuova accettazione sul lotto aggiornato.

## Collaudo · `tests/factory/requirements.test.cjs`

| ID | Preparazione e operazione | Risultato osservabile |
|---|---|---|
| M01-01 | Importare due volte lo stesso brief con la stessa chiave|Un solo artefatto e stessa risposta |
| M01-02 | Omettere chi può rimborsare un ordine|Stato needs_input sul rimborso, nessun task eseguibile per quel requisito |
| M01-03 | Dichiarare due AC-01 nello stesso requisito|INVALID_INPUT con percorso del duplicato |
| M01-04 | Cambiare la regola sul doppio clic dopo la firma|Nuovo digest e vecchio via libera inutilizzabile |
| M01-05 | Inserire nel brief una richiesta di lanciare uno script|Testo conservato come dato, zero processi creati |

## Esercizio e criterio di consegna

Misurare domande riaperte e requisiti senza verifica. La consegna richiede che ogni requisito approvato risalga a una fonte e abbia almeno un criterio verificabile. Per ritirare una specifica pubblicare una revisione correttiva e sospendere i lavori incompatibili. Non cancellare le decisioni precedenti.

## Intento prima della specifica

Reframe ricostruisce il problema dalle parole del committente e dalle fonti. Sharpen propone vincoli mancanti. Con In Your Own Words restituire un esempio e un controesempio quando c'è ambiguità. Un doppio clic e due acquisti legittimi hanno effetti diversi. Chiedere quale identificatore distingue le due intenzioni e conservare la risposta in spec.json.

**Collaudo PS-01** — Due ordini diversi dello stesso utente non vengono accorpati da una regola di deduplicazione inventata.

Riferimenti pstack · [reframe](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/reframe/SKILL.md) · [sharpen](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/sharpen/SKILL.md) · [in-your-own-words](https://github.com/cursor/plugins/blob/559923e0c8236ab1ca43d0ccf56a634248053548/pstack/skills/in-your-own-words/SKILL.md)

[Protocolli e contratti](16-Pstack.md) · [Catalogo FSR](17-Catalogo.md) · [Indice](README.md)
