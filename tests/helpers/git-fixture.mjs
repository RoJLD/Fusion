import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, stdio: 'pipe' });

// Crée un dépôt git local avec un commit initial. files = { relpath: content }.
export function makeGitRepo(files, { tag } = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'fusion-fix-'));
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.email', 'fixture@example.com');
  git(dir, 'config', 'user.name', 'Fixture');
  writeTree(dir, files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  if (tag) git(dir, 'tag', '-a', tag, '-m', tag);
  return dir;
}

// Ajoute un commit (modif/ajout de fichiers) + un tag optionnel. Renvoie le dir.
export function commitMore(dir, files, { tag } = {}) {
  writeTree(dir, files);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'more');
  if (tag) git(dir, 'tag', '-a', tag, '-m', tag);
  return dir;
}

function writeTree(dir, files) {
  for (const [rel, content] of Object.entries(files)) {
    const full = join(dir, rel);
    mkdirSync(dirname(full), { recursive: true });
    writeFileSync(full, content);
  }
}

export function cleanupRepo(dir) { rmSync(dir, { recursive: true, force: true }); }
