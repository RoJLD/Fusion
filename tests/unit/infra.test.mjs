import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');

describe('CI', () => {
  it('ci.yml : matrice Node 20/22 + npm ci + npm test', () => {
    const ci = read('.github/workflows/ci.yml');
    expect(ci).toContain('npm ci');
    expect(ci).toContain('npm test');
    expect(ci).toContain('20.x');
    expect(ci).toContain('22.x');
  });
});

describe('conteneurisation + deploy', () => {
  it('Dockerfile copie bin/src + entrypoint', () => {
    const d = read('Dockerfile');
    expect(d).toContain('COPY bin/');
    expect(d).toContain('COPY src/');
    expect(d).toContain('entrypoint.sh');
  });
  it('entrypoint exec fuse, sans bootstrap', () => {
    const e = read('deploy/entrypoint.sh');
    expect(e).toContain('bin/fuse.mjs');
    expect(e).not.toContain('bootstrap');
  });
  it('les recettes deploy ciblent fuse watch --due --child', () => {
    const k8s = read('deploy/kubernetes/cronjob.yaml');
    expect(k8s).toContain('--due');
    expect(k8s).toContain('--child');
    expect(read('deploy/docker-compose/docker-compose.yml')).toContain('fusion');
    expect(read('deploy/crontab/fuse-watch.sh')).toContain('watch --due');
  });
});
