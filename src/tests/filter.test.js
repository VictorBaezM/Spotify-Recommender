import { describe, it, expect } from 'vitest';
import { buildExclusionSet, filterCandidateTracks } from '../pipeline/filter';

describe('buildExclusionSet', () => {
  it('merges track IDs from top, recent, and saved tracks while ignoring null/missing IDs', () => {
    const top = [{ id: 't1' }, null, { name: 'no-id' }];
    const recent = [{ id: 't2' }, { id: 't1' }];
    const saved = [{ id: 't3' }, undefined];

    const excluded = buildExclusionSet(top, recent, saved);
    expect(excluded.size).toBe(3);
    expect(excluded.has('t1')).toBe(true);
    expect(excluded.has('t2')).toBe(true);
    expect(excluded.has('t3')).toBe(true);
  });
});

describe('filterCandidateTracks', () => {
  it('removes tracks in exclusion set and tracks without valid IDs', () => {
    const excluded = new Set(['t1', 't3']);
    const candidates = [
      { id: 't1', name: 'Heard' },
      { id: 't2', name: 'Fresh' },
      { id: 't3', name: 'Also Heard' },
      { name: 'Missing ID' },
      null,
    ];

    const fresh = filterCandidateTracks(candidates, excluded);
    expect(fresh).toEqual([{ id: 't2', name: 'Fresh' }]);
  });
});
