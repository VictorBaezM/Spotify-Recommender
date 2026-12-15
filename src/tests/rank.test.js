import { describe, it, expect } from 'vitest';
import { scoreTrack, rankTracks } from '../pipeline/rank';

describe('scoreTrack', () => {
  it('preserves similarity scores within [0, 1]', () => {
    expect(scoreTrack({}, 0.92)).toBeCloseTo(0.92);
    expect(scoreTrack({}, 1.5)).toBe(1);
    expect(scoreTrack({}, -0.2)).toBe(0);
  });
});

describe('rankTracks', () => {
  it('sorts by score descending', () => {
    const tracks = [
      { id: '1', _score: 0.4 },
      { id: '2', _score: 0.9 },
      { id: '3', _score: 0.6 },
    ];
    const ranked = rankTracks(tracks, 3);
    expect(ranked[0].id).toBe('2');
    expect(ranked[1].id).toBe('3');
  });

  it('respects limit', () => {
    const tracks = Array.from({ length: 50 }, (_, i) => ({ id: String(i), _score: i / 50 }));
    expect(rankTracks(tracks, 25)).toHaveLength(25);
  });
});
