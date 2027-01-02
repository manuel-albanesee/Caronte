'use strict';
// Repository diagnostic only: this manifest is not a host trust anchor and never grants release.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { compare } = require('./evidence.cjs');
const { locateZ3 } = require('../../.claude/routing/formal/z3.cjs');
const { recheck } = require('./b01-evidence.cjs');
const { toolsRoot } = require('../../tools/formal-tools/formal-tools.cjs');
const manifest = require('./release-expected.json');
const kit = path.resolve(__dirname, '../..');
const digest = data => crypto.createHash('sha256').update(data).digest('hex');
function sourcesCurrent() {
  try { return manifest.sources.properties === digest(fs.readFileSync(path.join(kit, 'formal/properties.json'))) &&
    manifest.sources.z3 === digest(fs.readFileSync(path.join(kit, 'formal/z3/expected.json'))); } catch { return false; }
}
function diagnoseInventory({ entries, current } = {}) {
  const base = { allowed: false, referencesAttested: false, effectsChecked: false };
  if (!sourcesCurrent()) return { ...base, code: 'FV_RELEASE_INVENTORY_STALE', properties: [] };
  if (!Array.isArray(entries)) return { ...base, code: 'FV_RELEASE_INVALID_EVIDENCE', properties: [] };
  // One artifact cannot satisfy distinct obligations even if the labels are changed.
  const users = new Map();
  for (const e of entries) {
    const h = e?.evidence?.artifactHash;
    if (typeof h !== 'string') continue;
    if (!users.has(h)) users.set(h, new Set());
    users.get(h).add(JSON.stringify([e.evidence.property, e.obligation]));
  }
  const rows = manifest.properties.map(p => ({ property: p.property, obligations: p.obligations.map(o => {
    const candidates = entries.filter(e => e?.evidence?.property === p.property && e.obligation === o.id);
    if (!candidates.length) return { id: o.id, kind: o.kind, status: 'missing' };
    // Ambiguous duplicates are not silently resolved by order or a positive report.
    if (candidates.length !== 1) return { id: o.id, kind: o.kind, status: 'ambiguous' };
    const e = candidates[0].evidence, ctx = current?.[p.property];
    let status;
    if (!compare(e, ctx || {})) status = 'stale';
    else if (users.get(e.artifactHash)?.size > 1) status = 'reused';
    else if (e.state === 'refuted') status = 'reported-refuted';
    else if (e.state === 'inconclusive') status = 'reported-inconclusive';
    else if (o.kind !== 'bounded-b01' || e.state !== 'solver-result' || e.verifier !== 'b01-z3-v1') status = 'unsupported';
    else {
      try {
        const z = locateZ3();
        if (!z.file) status = 'solver-failure';
        else if (digest(fs.readFileSync(path.join(toolsRoot(process.env, require('node:os').homedir()), 'manifest.json'))) !== e.references.toolchain || e.references.source !== e.artifactHash) status = 'stale';
        else {
          const spec = fs.readFileSync(path.join(ctx.root, ctx.files.specification), 'utf8');
          const candidate = fs.readFileSync(path.join(ctx.artifactRoot, e.artifact), 'utf8');
          const result = recheck(spec, candidate, p.property, z.file);
          if (!compare(e, ctx) || digest(fs.readFileSync(z.file)) !== z.sha256 || digest(fs.readFileSync(path.join(toolsRoot(process.env, require('node:os').homedir()), 'manifest.json'))) !== e.references.toolchain) status = 'stale';
          else if (result.status === 'verified') status = 'verified-bounded';
          else if (result.status === 'refuted') status = 'refuted';
          else status = 'solver-failure';
        }
      } catch { status = 'unsupported'; }
    }
    return { id: o.id, kind: o.kind, status };
  }) }));
  return { ...base, code: 'FV_RELEASE_UNATTESTED', properties: rows };
}
module.exports = { diagnoseInventory };
