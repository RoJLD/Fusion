import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, lstatSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';
import { parseStableTags } from './release-watch.mjs';

// fusion.json peut provenir d'un dépôt tiers : on valide url/ref avant tout appel git
// pour empêcher l'injection d'options (url/ref commençant par '-') et les transports
// « helper:: » (ext::, fd::…) qui exécuteraient des commandes arbitraires.
const SAFE_REF = /^(?!-)[A-Za-z0-9._/-]+$/;
const GIT_HARDEN = ['-c', 'protocol.ext.allow=never']; // neutralise le remote-helper ext::

export function assertSafeRef(ref) {
  if (typeof ref !== 'string' || !SAFE_REF.test(ref)) {
    throw new Error(`ref git non sûre : ${JSON.stringify(ref)}`);
  }
  return ref;
}

export function assertSafeUrl(url) {
  if (typeof url !== 'string' || url.length === 0) throw new Error('upstreamUrl vide');
  if (url.startsWith('-')) throw new Error(`upstreamUrl non sûre (option) : ${url}`);
  if (/^[a-z][a-z0-9+.-]*::/i.test(url)) throw new Error(`transport git non autorisé : ${url}`);
  return url;
}

// Clone upstreamUrl @ ref (tag/branche via --branch ; fallback SHA via clone+checkout) en tmp.
// `--` sépare les positionnels des options ; le ref validé (sans '-' en tête) protège le checkout.
export function cloneRef(upstreamUrl, ref) {
  assertSafeUrl(upstreamUrl);
  assertSafeRef(ref);
  const dir = mkdtempSync(join(tmpdir(), 'fusion-ref-'));
  try {
    execFileSync('git', [...GIT_HARDEN, 'clone', '--depth', '1', '--branch', ref, '--', upstreamUrl, dir], { stdio: 'pipe' });
  } catch {
    rmSync(dir, { recursive: true, force: true });
    const dir2 = mkdtempSync(join(tmpdir(), 'fusion-ref-'));
    execFileSync('git', [...GIT_HARDEN, 'clone', '--', upstreamUrl, dir2], { stdio: 'pipe' });
    execFileSync('git', ['-C', dir2, 'checkout', ref], { stdio: 'pipe' });
    return dir2;
  }
  return dir;
}

export function cleanupRef(dir) { rmSync(dir, { recursive: true, force: true }); }

// Lit l'arbre texte d'un répertoire en { [relpath POSIX]: content }, en sautant .git.
export function readTree(dir) {
  const out = {};
  const walk = (d) => {
    for (const e of readdirSync(d)) {
      if (e === '.git') continue;
      const full = join(d, e);
      const st = lstatSync(full); // lstat : ne pas suivre les symlinks (parent tiers → traversal)
      if (st.isSymbolicLink()) continue;
      if (st.isDirectory()) walk(full);
      else if (st.isFile()) out[relative(dir, full).split(sep).join('/')] = readFileSync(full, 'utf8');
    }
  };
  walk(dir);
  return out;
}

// Pratique : clone + lit + nettoie.
export function readParentAtRef(upstreamUrl, ref) {
  const dir = cloneRef(upstreamUrl, ref);
  try { return readTree(dir); } finally { cleanupRef(dir); }
}

// Liste les tags stables vX.Y.Z d'un dépôt distant (ou local).
// Parsing délégué à parseStableTags (source unique de vérité, partagée avec watch).
export function remoteTags(upstreamUrl, tagPattern) {
  assertSafeUrl(upstreamUrl);
  const out = execFileSync('git', [...GIT_HARDEN, 'ls-remote', '--tags', '--', upstreamUrl], { encoding: 'utf8' });
  return parseStableTags(out, tagPattern);
}
