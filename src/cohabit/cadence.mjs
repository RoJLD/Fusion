// Adapté de fork-cohabitation/src/registry.mjs : la cadence/échéance s'applique
// aux parents de fusion.json (ADR-C5), pas à un repos.json séparé.

const CADENCE_DAYS = { daily: 1, weekly: 7, monthly: 30 };

export function cadenceDays(cadence) {
  return Object.prototype.hasOwnProperty.call(CADENCE_DAYS, cadence) ? CADENCE_DAYS[cadence] : null;
}

export function isDue(parent, nowMs) {
  if (!parent.lastWatch) return true;
  const days = cadenceDays(parent.cadence);
  if (days === null) return true; // cadence inconnue → toujours dû (conservateur)
  const last = Date.parse(parent.lastWatch);
  if (Number.isNaN(last)) return true;
  return nowMs - last >= days * 86400000;
}

export function dueParents(parents, nowMs) {
  return parents.filter((p) => isDue(p, nowMs));
}
