#!/usr/bin/env node
import { readdirSync, statSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, dirname, sep, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { resolveMerge } from '../src/compose.mjs';
import { writeManifest } from '../src/manifest.mjs';

// Liste récursive des chemins relatifs (POSIX), en sautant .git.
export function walk(root, dir = root, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (entry === '.git') continue;
    const full = join(dir, entry);
    if (statSync(full).isDirectory()) walk(root, full, acc);
    else acc.push(relative(root, full).split(sep).join('/'));
  }
  return acc;
}

// Lit un répertoire en une "source" { name, files }. `x.append` → cible `x`, append=true.
export function readSource(name, dir) {
  const files = {};
  for (const rel of walk(dir)) {
    const append = rel.endsWith('.append');
    const target = append ? rel.slice(0, -'.append'.length) : rel;
    // NB : lecture en UTF-8 — Fusion suppose des dépôts texte. Un fichier binaire
    // (image, blob) serait corrompu silencieusement. TODO Phase-C : détecter/ignorer
    // les binaires (ou les copier en flux d'octets) avant de fusionner.
    files[target] = { content: readFileSync(join(dir, rel), 'utf8'), append };
  }
  return { name, files };
}

// Dérive { upstreamUrl, pin } d'un parent depuis son dépôt git local (ADR-C1).
// Surcharges prioritaires via `overrides` (--url/--pin). pin = dernier tag, sinon SHA court.
export function deriveParentMeta(dir, overrides = {}) {
  const tryGit = (args, fallback = '') => {
    try { return execFileSync('git', ['-C', dir, ...args], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'ignore'] }).trim(); }
    catch { return fallback; }
  };
  const upstreamUrl = overrides.upstreamUrl ?? tryGit(['remote', 'get-url', 'origin'], '');
  const pin = overrides.pin ?? (tryGit(['describe', '--tags', '--abbrev=0'], '') || tryGit(['rev-parse', '--short', 'HEAD'], 'HEAD'));
  return { upstreamUrl, pin };
}

// Orchestration testable : merge pur + I/O disque optionnelle.
export function runMerge({ sources, policy, dest, dryRun, idea = '', parentsMeta = {} }) {
  const { files, conflicts } = resolveMerge(sources, policy);

  if (dryRun) {
    return { files, conflicts, written: 0 };
  }
  if (conflicts.length) {
    const list = conflicts.map((c) => `  ${c.path} (${c.providers.join(', ')})`).join('\n');
    throw new Error(`conflit(s) non résolu(s) — abandon :\n${list}`);
  }

  let written = 0;
  for (const [rel, { content }] of Object.entries(files)) {
    const full = join(dest, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
    written++;
  }
  const provenance = Object.fromEntries(Object.entries(files).map(([rel, v]) => [rel, v.provenance]));
  writeManifest(dest, {
    schema_version: 1,
    idea,
    // parentsMeta est peuplé par deriveParentMeta (C6) : upstreamUrl/pin dérivés du
    // dépôt git local, avec surcharges --url/--pin. Sans parentsMeta, upstreamUrl=''
    // et pin='HEAD' (loadManifest rejettera upstreamUrl vide — usage interne tests uniquement).
    parents: sources.map((s) => ({
      name: s.name,
      upstreamUrl: (parentsMeta[s.name] && parentsMeta[s.name].upstreamUrl) || '',
      pin: (parentsMeta[s.name] && parentsMeta[s.name].pin) || 'HEAD',
    })),
    provenance,
    fusionLayer: [],
  });
  return { files, conflicts, written };
}

// --- CLI ------------------------------------------------------------------
// Parse "name=path" ou "path" (name = basename). Options : --dry-run, --out <dir>, --policy <rule>.
export function parseArgs(argv) {
  const opts = { dryRun: false, out: 'child', policy: 'manual', pairs: [], urls: {}, pins: {} };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--dry-run') opts.dryRun = true;
    else if (a === '--out' || a === '--policy') {
      const val = argv[++i];
      if (val === undefined) throw new Error(`${a} attend un argument`);
      if (a === '--out') opts.out = val; else opts.policy = val;
    }
    else if (a === '--url' || a === '--pin') {
      const val = argv[++i];
      if (val === undefined) throw new Error(`${a} attend un argument name=value`);
      const eq = val.indexOf('=');
      if (eq <= 0 || eq === val.length - 1) throw new Error(`${a} attend name=value (nom et valeur non vides)`);
      (a === '--url' ? opts.urls : opts.pins)[val.slice(0, eq)] = val.slice(eq + 1);
    }
    else opts.pairs.push(a);
  }
  return opts;
}

function cmdMerge(argv) {
  let opts;
  try { opts = parseArgs(argv); }
  catch (e) { console.error(`erreur: ${e.message}`); process.exit(2); }
  if (opts.pairs.length < 2) {
    console.error('usage: fuse merge [--dry-run] [--out <dir>] [--policy <rule>] <name=path> <name=path> [...]');
    process.exit(2);
  }
  const parsed = opts.pairs.map((arg) => {
    const eq = arg.indexOf('=');
    return eq >= 0 ? [arg.slice(0, eq), arg.slice(eq + 1)] : [basename(arg), arg];
  });
  const sources = parsed.map(([name, p]) => readSource(name, resolve(p)));
  const policy = { default: opts.policy, perPath: {} };

  if (opts.dryRun) {
    // Dry-run : pas de capture des pins (évite des appels git inutiles, ex. en CI sans remote).
    const { files, conflicts } = runMerge({ sources, policy, dest: opts.out, dryRun: true });
    for (const path of Object.keys(files).sort()) console.log(`clean    ${path}`);
    for (const c of conflicts) console.log(`conflict ${c.path} (${c.providers.join(', ')})`);
    console.log(`\n${Object.keys(files).length} clean, ${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}.`);
    process.exit(conflicts.length ? 1 : 0);
  }

  try {
    const parentsMeta = Object.fromEntries(parsed.map(([name, p]) =>
      [name, deriveParentMeta(resolve(p), { upstreamUrl: opts.urls[name], pin: opts.pins[name] })]));
    const { written } = runMerge({ sources, policy, dest: resolve(opts.out), dryRun: false, parentsMeta });
    console.log(`Fusion écrite dans ${resolve(opts.out)} (${written} fichiers + fusion.json).`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'merge') return cmdMerge(rest);
  console.error('usage: fuse merge [--dry-run] [--out <dir>] [--policy <rule>] <name=path>...');
  process.exit(2);
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
