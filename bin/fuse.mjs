#!/usr/bin/env node
import { readdirSync, statSync, readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join, relative, resolve, dirname, sep, basename } from 'node:path';
import { pathToFileURL } from 'node:url';
import { execFileSync } from 'node:child_process';
import { resolveMerge, planMerge } from '../src/compose.mjs';
import { loadManifest, writeManifest } from '../src/manifest.mjs';
import { compareToLatest } from '../src/cohabit/release-watch.mjs';
import { dueParents } from '../src/cohabit/cadence.mjs';
import { readParentAtRef, remoteTags } from '../src/cohabit/parent-ref.mjs';
import { driftReport } from '../src/cohabit/drift.mjs';
import { bumpReport, formatBumpReport } from '../src/cohabit/bump.mjs';
import { scanTree } from '../src/ideate/scan.mjs';
import { complementarity, overlap, synergyDossier } from '../src/ideate/synergy.mjs';

// Répertoires d'artefacts (build/deps/caches) ignorés par walk : on fusionne le
// code source, pas node_modules/.venv/target. (walk ne lit pas .gitignore ; ce set
// par défaut couvre les cas courants. Découvert en dogfoodant des repos réels.)
export const WALK_IGNORE = new Set([
  '.git', 'node_modules', '.venv', 'venv', '__pycache__', 'target', 'dist', 'build',
  '.next', '.nuxt', '.tox', '.mypy_cache', '.pytest_cache', '.ruff_cache', 'coverage',
  '.gradle', '.idea', '.svn', '.terraform',
]);

// Liste récursive des chemins relatifs (POSIX), en sautant .git et les artefacts (WALK_IGNORE).
export function walk(root, dir = root, acc = []) {
  for (const entry of readdirSync(dir)) {
    if (WALK_IGNORE.has(entry)) continue;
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

// Variante chemins-seuls (pour merge --dry-run) : pas de lecture de contenu.
export function readSourcePaths(name, dir) {
  const files = {};
  for (const rel of walk(dir)) {
    const append = rel.endsWith('.append');
    const target = append ? rel.slice(0, -'.append'.length) : rel;
    files[target] = { append };
  }
  return { name, files };
}

// Variante "meta" (pour ideate) : tous les chemins, mais contenu uniquement des fichiers
// que le scan exploite (package.json → commandes ; README/AGENTS → But). Les autres : ''.
const IDEATE_META = new Set(['package.json', 'README.md', 'AGENTS.md']);
export function readSourceMeta(name, dir) {
  const files = {};
  for (const rel of walk(dir)) {
    const append = rel.endsWith('.append');
    const target = append ? rel.slice(0, -'.append'.length) : rel;
    files[target] = { content: IDEATE_META.has(target) ? readFileSync(join(dir, rel), 'utf8') : '', append };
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

// Reconstruit { [path]: {content, provenance} } depuis le manifeste + le disque de l'enfant.
export function childFilesFromDisk(childPath, manifest) {
  const out = {};
  for (const [path, provenance] of Object.entries(manifest.provenance)) {
    out[path] = { content: readFileSync(join(childPath, path), 'utf8'), provenance };
  }
  return out;
}

// watch : pour chaque parent cible, compare le pin aux tags distants. Met a jour lastWatch.
// Renvoie [{ name, alert, latest, newer, comparable }]. Ecrit le manifeste (lastWatch).
export function runWatch(childPath, opts, nowMs) {
  const manifest = loadManifest(childPath);
  let targets = manifest.parents;
  if (opts.due) targets = dueParents(manifest.parents, nowMs);
  else if (opts.name) targets = manifest.parents.filter((p) => p.name === opts.name);
  const out = [];
  for (const p of targets) {
    const cmp = compareToLatest(p.pin, remoteTags(p.upstreamUrl, p.tagPattern));
    out.push({ name: p.name, alert: cmp.comparable ? !cmp.upToDate : false, latest: cmp.latest, newer: cmp.newer, comparable: cmp.comparable });
    p.lastWatch = new Date(nowMs).toISOString();
  }
  writeManifest(childPath, manifest);
  return out;
}

// drift : compare les fichiers from:<parent> de l'enfant au parent@pin.
export function runDriftCmd(childPath, parentName) {
  const manifest = loadManifest(childPath);
  const parent = manifest.parents.find((p) => p.name === parentName);
  if (!parent) throw new Error(`parent "${parentName}" absent de fusion.json`);
  const childFiles = childFilesFromDisk(childPath, manifest);
  const parentTree = readParentAtRef(parent.upstreamUrl, parent.pin);
  return driftReport(childFiles, parentName, parentTree);
}

// Convertit une source readSource en arbre { path: content } (ignore le flag append).
function sourceToTree(src) {
  return Object.fromEntries(Object.entries(src.files).map(([p, f]) => [p, f.content]));
}

// Idéation : scanne chaque parent, calcule la synergie par paire, renvoie le dossier markdown.
export function runIdeate(sources) {
  const trees = sources.map((s) => ({ name: s.name, tree: sourceToTree(s) }));
  const scans = trees.map((t) => scanTree(t.name, t.tree));
  const pairs = [];
  for (let i = 0; i < trees.length; i++) {
    for (let j = i + 1; j < trees.length; j++) {
      pairs.push({
        a: trees[i].name, b: trees[j].name,
        complementarity: complementarity(scans[i], scans[j]),
        overlap: overlap(trees[i].tree, trees[j].tree),
      });
    }
  }
  return { scans, pairs, markdown: synergyDossier(scans, pairs) };
}

// bump dry-run : re-merge le parent@tag avec les autres parents epingles.
export function runBumpCmd(childPath, parentName, tag) {
  const manifest = loadManifest(childPath);
  const target = manifest.parents.find((p) => p.name === parentName);
  if (!target) throw new Error(`parent "${parentName}" absent de fusion.json`);
  const sources = manifest.parents.map((p) => {
    const ref = p.name === parentName ? tag : p.pin;
    const tree = readParentAtRef(p.upstreamUrl, ref);
    const files = Object.fromEntries(Object.entries(tree).map(([k, v]) => [k, { content: v, append: false }]));
    return { name: p.name, files };
  });
  const result = resolveMerge(sources, { default: 'manual', perPath: {} });
  const results = bumpReport(manifest.provenance, result, parentName);
  return { target: tag, results, markdown: formatBumpReport(tag, results) };
}

// --- CLI ------------------------------------------------------------------
// Parse "name=path" ou "path" (name = basename). Options : --dry-run, --out <dir>, --policy <rule>.
export function parseArgs(argv) {
  const opts = { dryRun: false, out: 'child', policy: 'manual', pairs: [], urls: {}, pins: {}, policyPaths: {} };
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
    else if (a === '--policy-path') {
      const val = argv[++i];
      if (val === undefined) throw new Error('--policy-path attend un argument relpath=rule');
      const eq = val.indexOf('=');
      if (eq <= 0 || eq === val.length - 1) throw new Error('--policy-path attend relpath=rule');
      opts.policyPaths[val.slice(0, eq)] = val.slice(eq + 1);
    }
    else opts.pairs.push(a);
  }
  return opts;
}

function cmdIdeate(argv) {
  try {
    const opts = { out: null, pairs: [] };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--out') { opts.out = argv[++i]; if (opts.out === undefined) throw new Error('--out attend un fichier'); }
      else opts.pairs.push(a);
    }
    if (opts.pairs.length < 2) { console.error('usage: fuse ideate <name=path> <name=path> [...] [--out <fichier.md>]'); process.exit(2); }
    const sources = opts.pairs.map((arg) => {
      const eq = arg.indexOf('=');
      const [name, p] = eq >= 0 ? [arg.slice(0, eq), arg.slice(eq + 1)] : [basename(arg), arg];
      return readSourceMeta(name, resolve(p));
    });
    const { markdown } = runIdeate(sources);
    if (opts.out) { writeFileSync(resolve(opts.out), markdown + '\n'); console.log(`Dossier de synergie écrit : ${resolve(opts.out)}`); }
    else console.log(markdown);
    process.exit(0);
  } catch (e) { console.error(`erreur: ${e.message}`); process.exit(2); }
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
  const policy = { default: opts.policy, perPath: opts.policyPaths };

  if (opts.dryRun) {
    // Dry-run : chemins seuls (pas de lecture de contenu, pas de capture des pins).
    const sources = parsed.map(([name, p]) => readSourcePaths(name, resolve(p)));
    const { clean, conflicts } = planMerge(sources, policy);
    for (const path of clean) console.log(`clean    ${path}`);
    for (const c of conflicts) console.log(`conflict ${c.path} (${c.providers.join(', ')})`);
    console.log(`\n${clean.length} clean, ${conflicts.length} conflict${conflicts.length === 1 ? '' : 's'}.`);
    process.exit(conflicts.length ? 1 : 0);
  }

  try {
    const sources = parsed.map(([name, p]) => readSource(name, resolve(p)));
    const parentsMeta = Object.fromEntries(parsed.map(([name, p]) =>
      [name, deriveParentMeta(resolve(p), { upstreamUrl: opts.urls[name], pin: opts.pins[name] })]));
    const { written } = runMerge({ sources, policy, dest: resolve(opts.out), dryRun: false, parentsMeta });
    console.log(`Fusion écrite dans ${resolve(opts.out)} (${written} fichiers + fusion.json).`);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
}

function cmdWatch(argv) {
  try {
    const opts = { all: false, due: false, name: null, child: '.' };
    for (let i = 0; i < argv.length; i++) {
      const a = argv[i];
      if (a === '--all') opts.all = true; else if (a === '--due') opts.due = true;
      else if (a === '--child') opts.child = argv[++i]; else opts.name = a;
    }
    if (!opts.all && !opts.due && !opts.name) { console.error('usage: fuse watch <parent>|--all|--due [--child <dir>]'); process.exit(2); }
    const res = runWatch(resolve(opts.child), opts, Date.now());
    let alert = false;
    for (const r of res) {
      if (!r.comparable) console.log(`${r.name} : pin non-semver -- veille par tag impossible.`);
      else if (r.alert) { alert = true; console.log(`${r.name} : ALERTE -- ${r.latest} disponible (nouveaux : ${r.newer.join(', ')}).`); }
      else console.log(`${r.name} : a jour (${r.latest ?? 'aucun tag'}).`);
    }
    process.exit(alert ? 10 : 0);
  } catch (e) { console.error(`erreur: ${e.message}`); process.exit(2); }
}

function cmdDrift(argv) {
  try {
    const opts = { child: '.', name: null };
    for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--child') opts.child = argv[++i]; else opts.name = a; }
    const manifest = loadManifest(resolve(opts.child));
    const names = opts.name ? [opts.name] : manifest.parents.map((p) => p.name);
    let drifted = false;
    for (const name of names) {
      const r = runDriftCmd(resolve(opts.child), name);
      if (r.drifted) drifted = true;
      for (const rep of r.reports) console.log(`${rep.kind.padEnd(12)} (${rep.parent}) ${rep.file}`);
      if (!r.reports.length) console.log(`${name} : aucune derive.`);
    }
    process.exit(drifted ? 1 : 0);
  } catch (e) { console.error(`erreur: ${e.message}`); process.exit(2); }
}

function cmdBump(argv) {
  try {
    const opts = { child: '.', name: null, tag: null };
    const rest = [];
    for (let i = 0; i < argv.length; i++) { const a = argv[i]; if (a === '--child') opts.child = argv[++i]; else rest.push(a); }
    [opts.name, opts.tag] = rest;
    if (!opts.name || !opts.tag) { console.error('usage: fuse bump <parent> <tag> [--child <dir>]'); process.exit(2); }
    const { results, markdown } = runBumpCmd(resolve(opts.child), opts.name, opts.tag);
    console.log(markdown);
    const bad = results.some((r) => r.status !== 'clean');
    process.exit(bad ? 10 : 0);
  } catch (e) { console.error(`erreur: ${e.message}`); process.exit(2); }
}

function main(argv) {
  const [cmd, ...rest] = argv;
  if (cmd === 'ideate') return cmdIdeate(rest);
  if (cmd === 'merge') return cmdMerge(rest);
  if (cmd === 'watch') return cmdWatch(rest);
  if (cmd === 'drift') return cmdDrift(rest);
  if (cmd === 'bump') return cmdBump(rest);
  console.error('usage: fuse <ideate|merge|watch|drift|bump> ...');
  process.exit(2);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main(process.argv.slice(2));
