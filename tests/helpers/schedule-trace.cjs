'use strict';
// Executable projection of ScheduleLifecycle.tla, finite domains supplied by caller.
function check(events, { requests, revisions, profiles }) {
  const s = { revision: 0, profile: 0, owner: null, grantRevision: 0, grantProfile: 0, revoked: false, pending: false, started: false };
  for (const [index, e] of events.entries()) {
    switch (e.action) {
      case 'Publish':
        if (s.started || e.revision !== s.revision + 1 || !revisions.includes(e.revision) || !profiles.includes(e.profile)) return { ok: false, index };
        s.revision = e.revision; s.profile = e.profile; break;
      case 'Admit':
        if (!requests.includes(e.request) || s.owner !== null || !s.revision || s.started || e.revision !== s.revision || e.profile !== s.profile) return { ok: false, index };
        s.owner = e.request; s.grantRevision = e.revision; s.grantProfile = e.profile; s.revoked = false; s.started = true; break;
      case 'Begin':
        if (s.owner === null || e.request !== s.owner || s.revoked || s.pending) return { ok: false, index };
        s.pending = true; break;
      case 'Revoke':
        if (s.owner === null || s.revoked) return { ok: false, index };
        s.revoked = true; break;
      case 'Stop': case 'Reconcile':
        if (!s.pending) return { ok: false, index };
        s.pending = false; break;
      case 'Release':
        if (s.owner === null || !s.revoked || s.pending) return { ok: false, index };
        s.owner = null; s.grantRevision = 0; s.grantProfile = 0; break;
      default: return { ok: false, index };
    }
  }
  return { ok: true, state: s };
}
module.exports = { check };
