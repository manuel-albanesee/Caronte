# M01.04.02 — pubblicazione dopo il solve

Il gate esegue il solve fuori dal lock. Solo un SAT con testimone verificato raggiunge la pubblicazione sotto schedule.lock, che confronta la revisione e scrive soluzione e contatore nello stesso file atomico. Un errore del solver lascia invariato il riferimento attivo e il contatore storico viene acquisito alla prima pubblicazione. La suite collegata registra 110 test superati senza skip.
