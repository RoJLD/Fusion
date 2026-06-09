import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';

export const SCHEMA_VERSION = 1;
const REQUIRED_PARENT = ['name', 'upstreamUrl', 'pin'];

export function validateManifest(obj) {
  const errors = [];
  if (obj.schema_version !== SCHEMA_VERSION) errors.push(`schema_version doit être ${SCHEMA_VERSION}`);
  if (!Array.isArray(obj.parents) || obj.parents.length === 0) {
    errors.push('parents doit être un tableau non vide');
  } else {
    obj.parents.forEach((p, i) => {
      for (const k of REQUIRED_PARENT) {
        if (typeof p[k] !== 'string' || p[k].length === 0) errors.push(`parents[${i}].${k} requis`);
      }
    });
  }
  if (obj.provenance !== undefined && (typeof obj.provenance !== 'object' || obj.provenance === null)) {
    errors.push('provenance doit être un objet');
  }
  return errors;
}

export function normalizeManifest(obj) {
  return {
    schema_version: SCHEMA_VERSION,
    idea: obj.idea ?? '',
    parents: (obj.parents ?? []).map((p) => ({ cadence: 'weekly', ...p })),
    provenance: obj.provenance ?? {},
    fusionLayer: obj.fusionLayer ?? [],
  };
}

export function loadManifest(repoPath) {
  const p = resolve(repoPath, 'fusion.json');
  const raw = JSON.parse(readFileSync(p, 'utf8'));
  const errors = validateManifest(raw);
  if (errors.length) throw new Error(`fusion.json invalide (${p}) :\n  ${errors.join('\n  ')}`);
  return normalizeManifest(raw);
}

export function writeManifest(repoPath, manifest) {
  const p = resolve(repoPath, 'fusion.json');
  writeFileSync(p, JSON.stringify(normalizeManifest(manifest), null, 2) + '\n');
  return p;
}
