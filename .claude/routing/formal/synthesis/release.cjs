'use strict';
// La valutazione non concede permessi: mancano collegamento host, verifica indipendente
// dell'artefatto immutabile e controllo immediatamente prima dell'effetto.
function releaseDecision() { return { allowed: false, code: 'FV_RELEASE_UNATTESTED' }; }
module.exports = { releaseDecision };
