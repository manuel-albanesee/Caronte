const fs = require('node:fs');
const { profileReference } = require('../routing/dependencies.cjs');
const { agentInfo } = require('../routing/policy.cjs');
const { eccFull, isManagedWorker } = require('../routing/delivery.cjs');
const event = JSON.parse(fs.readFileSync(0, 'utf8').replace(/^\uFEFF/, ''));
if (event.hook_event_name === 'SubagentStart') {
  const root = process.env.CLAUDE_PROJECT_DIR || event.cwd || process.cwd();
  if (eccFull() && !isManagedWorker(root, event)) return;
  // Riferimento upstream: per i profili ecc- del kit il testo ECC originale, per ogni altro agent installato (utente, plugin ECC) il suo file di definizione.
  let source = profileReference(root, event.agent_type);
  if (!source) {
    try {
      const info = agentInfo(root, event.agent_type);
      if (info.file && info.source !== 'project') source = info.file;
    } catch { /* il riferimento è facoltativo */ }
  }
  process.stdout.write(JSON.stringify({ hookSpecificOutput: {
    hookEventName: 'SubagentStart',
    additionalContext: 'Usa un esito verificabile, letture mirate e un brief autosufficiente OBIETTIVO, INPUT, FATTI, VINCOLI, USCITA, VERIFICA. Se scrivi usa il REVIEW_ID, i file e il comando di test mirato assegnati. La suite completa e la revisione del diff Git spettano all’orchestratore. Se INPUT elenca ECC_TOOLS, usa prima quegli strumenti ECC invece di cercarne altri. Segnala un prerequisito mancante con BLOCCATO e il dato preciso.' +
      (source ? ' Riferimento ECC da consultare sempre prima di iniziare (leggi le sezioni utili al compito, senza cambiare i vincoli del kit): ' + source : ''),
  } }));
}
