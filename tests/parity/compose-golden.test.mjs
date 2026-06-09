import { describe, it, expect } from 'vitest';
import { resolveMerge } from '../../src/compose.mjs';

const f = (content, append = false) => ({ content, append });

// Parité SÉMANTIQUE (pas byte-à-byte) avec Copy-AddonTree de repo-template :
// une base + un addon, où
// - addon overwrite un fichier existant (foo.txt)  → Copy-Item -Force
// - addon bar.txt (append) s'ajoute à la base bar.txt → Add-Content
// - addon apporte un fichier neuf (extra.txt)
//
// NORMALISATION ASSUMÉE : Copy-AddonTree sépare les fragments append par `\r\n`
// (Add-Content sous Windows) ; resolveMerge opère sur des chaînes en mémoire et
// normalise le séparateur en `\n` (cross-platform, décision D1). Le golden encode
// donc la sémantique de fusion, PAS les fins de ligne natives — d'où `\n` ci-dessous.
describe('parité Copy-AddonTree (sémantique ; séparateur normalisé \\r\\n→\\n)', () => {
  it('overlay overwrite + append + fichier neuf', () => {
    const sources = [
      { name: 'base', files: {
        'foo.txt': f('base-foo'),
        'bar.txt': f('base-bar'),
      } },
      { name: 'addon', files: {
        'foo.txt': f('addon-foo'),        // overwrite (addon gagne, ordre = priorité)
        'bar.txt': f('addon-bar', true),  // *.append → accumulé
        'extra.txt': f('addon-extra'),    // neuf
      } },
    ];
    // Sémantique repo-template : l'addon, layeré APRÈS la base, gagne sur overwrite.
    const { files, conflicts } = resolveMerge(sources, { default: 'prefer:addon', perPath: {} });
    expect(conflicts).toEqual([]);
    expect(files['foo.txt'].content).toBe('addon-foo');             // addon overwrite la base
    expect(files['bar.txt'].content).toBe('base-bar\naddon-bar');   // append accumulé
    expect(files['bar.txt'].provenance).toBe('merged:[addon,base]');
    expect(files['extra.txt'].content).toBe('addon-extra');         // fichier neuf de l'addon
  });
});
