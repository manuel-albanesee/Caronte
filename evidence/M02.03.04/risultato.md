# M02.03.04

I file della consegna sono limitati agli output ICM; INPUT_FILES deve appartenere sia alla fase sia agli input della consegna. Accesso formale write e CAPABILITY write sono controllati. I campi opzionali capabilities di fase e consegna sono liste di nomi FSR univoci; in loro assenza valgono liste vuote. La consegna deve essere sottoinsieme della fase e gli ECC_TOOLS richiesti devono appartenere a entrambe. Il confronto è ripetuto sotto lock e i nomi non attestati sono negati. ECC_TOOLS identifica strumenti FSR dichiarati nel brief: il confronto non configura né dimostra il confinamento delle chiamate effettive agli strumenti del worker, affidato ai controlli runtime esistenti.

Suite: 83 pass, 0 fail, 0 skip. Le fixture attempts-hook usano una policy host esplicita e simulano il verificatore; la guardia di produzione non è modificata.
