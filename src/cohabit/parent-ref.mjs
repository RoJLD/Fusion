import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, readdirSync, statSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, sep } from 'node:path';

// Clone upstreamUrl @ ref (tag/branche via --branch ; fallback SHA via clone+checkout) en tmp.
export function cloneRef(upstreamUrl, ref) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-ref-'));
  try {
    execFileSync('git', ['clone', '--depth', '1', '--branch', ref, upstreamUrl, dir], { stdio: 'pipe' });
  } catch {
    rmSync(dir, { recursive: true, force: true });
    const dir2 = mkdtempSync(join(tmpdir(), 'fusion-ref-'));
    execFileSync('git', ['clone', upstreamUrl, dir2], { stdio: 'pipe' });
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
      if (statSync(full).isDirectory()) walk(full);
      else out[relative(dir, full).split(sep).join('/')] = readFileSync(full, 'utf8');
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
export function remoteTags(upstreamUrl) {
  const out = execFileSync('git', ['ls-remote', '--tags', upstreamUrl], { encoding: 'utf8' });
  return [...out.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
}
