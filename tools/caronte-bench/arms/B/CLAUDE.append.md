## Variante sperimentale B (procedura leggera)

Questa sezione prevale, per i soli punti qui sotto, sulle regole ICM precedenti di questo file.

Lavoro piccolo o medio (procedura leggera):

- non creare né usare catene ICM: niente architetto-icm, run.json, gate o check;
- usa una sola delega di scrittura, con in INPUT la riga seguente al posto di ICM_RUN e ICM_STAGE:

LAVORO_LEGGERO: <motivo concreto per cui il lavoro è leggero>

- il motivo non può essere vuoto;
- il piano di consegna prevede un solo test mirato;
- dopo la consegna leggi il diff, poi esegui crapper e mutator sui soli file cambiati.

Lavoro grande: catena ICM completa, come da regole generali.

Restano obbligatori il brief a sei sezioni, ROUTING, CAPABILITY: write, ECC_QUERY ed ECC_TOOLS, lo specialista, il tetto di modello e i test mirati. ICM_SKIP resta vietato.

Variante sperimentale non distribuita.
