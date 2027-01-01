'use strict';
// Modello puro su identità già validate: non costituisce autorizzazione runtime.
function admit({ revision, solutionRevision, profile, solutionProfile, member, resource }) {
  return revision === solutionRevision && profile === solutionProfile && member === true && resource === true;
}
module.exports = { admit };
