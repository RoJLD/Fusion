import { describe, it, expect } from 'vitest';
import { cadenceDays, isDue, dueParents } from '../../src/cohabit/cadence.mjs';

const DAY = 86400000;

describe('cadenceDays', () => {
  it('mappe les cadences connues, null sinon', () => {
    expect(cadenceDays('daily')).toBe(1);
    expect(cadenceDays('weekly')).toBe(7);
    expect(cadenceDays('monthly')).toBe(30);
    expect(cadenceDays('bogus')).toBe(null);
  });
});

describe('isDue', () => {
  const now = 1_000_000_000_000;
  it('dû si jamais surveillé', () => {
    expect(isDue({ cadence: 'weekly' }, now)).toBe(true);
  });
  it('pas dû si surveillé récemment', () => {
    expect(isDue({ cadence: 'weekly', lastWatch: new Date(now - 2 * DAY).toISOString() }, now)).toBe(false);
  });
  it('dû si la cadence est dépassée', () => {
    expect(isDue({ cadence: 'weekly', lastWatch: new Date(now - 8 * DAY).toISOString() }, now)).toBe(true);
  });
  it('cadence inconnue → toujours dû (conservateur)', () => {
    expect(isDue({ cadence: 'bogus', lastWatch: new Date(now).toISOString() }, now)).toBe(true);
  });
});

describe('dueParents', () => {
  it('filtre les parents dûs', () => {
    const now = 1_000_000_000_000;
    const parents = [
      { name: 'A', cadence: 'weekly', lastWatch: new Date(now - 2 * DAY).toISOString() },
      { name: 'B', cadence: 'weekly' },
    ];
    expect(dueParents(parents, now).map((p) => p.name)).toEqual(['B']);
  });
});
