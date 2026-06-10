// Vendorisé de fork-cohabitation/src/release-watch.mjs (fns pures) + isSemver/comparable
// pour gérer les pins non-semver (SHA) capturés au merge.

export function parseStableTags(lsRemoteOutput) {
  return [...lsRemoteOutput.matchAll(/refs\/tags\/(v\d+\.\d+\.\d+)$/gm)].map((m) => m[1]);
}

export function cmpSemver(a, b) {
  const pa = a.replace(/^v/, '').split('.').map(Number);
  const pb = b.replace(/^v/, '').split('.').map(Number);
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function isSemver(s) {
  return /^v?\d+\.\d+\.\d+$/.test(s);
}

// Renvoie { pinned, latest, newer, upToDate, comparable }.
// Si le pin n'est pas un semver (ex. SHA), comparable=false et upToDate=null.
export function compareToLatest(pinned, tags) {
  if (!isSemver(pinned)) {
    return { pinned, latest: null, newer: [], upToDate: null, comparable: false };
  }
  const pin = pinned.startsWith('v') ? pinned : `v${pinned}`;
  const stable = tags.filter((t) => /^v\d+\.\d+\.\d+$/.test(t)).slice().sort(cmpSemver);
  const latest = stable.length ? stable[stable.length - 1] : null;
  const newer = stable.filter((t) => cmpSemver(t, pin) > 0);
  return { pinned: pin, latest, newer, upToDate: latest !== null && newer.length === 0, comparable: true };
}
