// Vendorisé de fork-cohabitation/src/release-watch.mjs (fns pures) + isSemver/comparable
// pour gérer les pins non-semver (SHA) capturés au merge.

const DEFAULT_TAG = 'v?\\d+\\.\\d+\\.\\d+';

export function parseStableTags(lsRemoteOutput, tagPattern = DEFAULT_TAG) {
  // tagPattern peut venir d'un fusion.json tiers : on garde-fou contre un type invalide
  // et une regex malformée (erreur claire plutôt qu'un crash cryptique au watch).
  if (typeof tagPattern !== 'string' || tagPattern.length === 0 || tagPattern.length > 200) {
    throw new Error(`tagPattern invalide (string non vide, <= 200 car.) : ${JSON.stringify(tagPattern)}`);
  }
  let re;
  try { re = new RegExp(`refs/tags/(${tagPattern})$`, 'gm'); }
  catch (e) { throw new Error(`tagPattern n'est pas une regex valide (${tagPattern}) : ${e.message}`); }
  return [...lsRemoteOutput.matchAll(re)].map((m) => m[1]);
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

// Renvoie { pinned, latest, newer, upToDate, comparable }. Pin non-semver -> comparable:false.
export function compareToLatest(pinned, tags) {
  if (!isSemver(pinned)) {
    return { pinned, latest: null, newer: [], upToDate: null, comparable: false };
  }
  const stable = tags.filter(isSemver).slice().sort(cmpSemver);
  const latest = stable.length ? stable[stable.length - 1] : null;
  const newer = stable.filter((t) => cmpSemver(t, pinned) > 0);
  return { pinned, latest, newer, upToDate: latest !== null && newer.length === 0, comparable: true };
}
