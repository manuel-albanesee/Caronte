# Stato della prova

Commit di lavoro, non criterio di uscita M00S raggiunto. Il test di ripristino usa un file temporaneo come verificatore disconnettibile, non un'installazione Z3 fidata; il test dell'hook usa un host non fidato. Non è stata dimostrata un'interruzione end-to-end di Z3 su host fidato o una sessione Claude live. La suite storica non è verde: diversi test di integrazione non dispongono della fixture host richiesta dalla nuova guardia. Le operazioni già autorizzate restano tracciate e devono terminare prima del rilascio, non vengono annullate automaticamente.
