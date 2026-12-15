import { describe, it, expect, vi } from 'vitest';
import {
  artistMatchesSeed,
  isVerifiedCoListeningPlaylist,
  extractCoArtistsFromPlaylists,
  extractCollaboratorsFromTracks,
  findSpotifyCoListeningArtists,
} from '../pipeline/coListening';

const SEED_ADO = { id: 'sp-ado', name: 'Ado' };

describe('Spotify Co-Listening Engine', () => {
  it('matches seed artists by exact Spotify ID or normalized name', () => {
    expect(artistMatchesSeed({ id: 'sp-ado', name: 'Ado (JP)' }, SEED_ADO)).toBe(true);
    expect(artistMatchesSeed({ id: 'other', name: ' ado ' }, SEED_ADO)).toBe(true);
    expect(artistMatchesSeed({ id: 'other', name: 'YOASOBI' }, SEED_ADO)).toBe(false);
  });

  it('verifies playlists only when they contain the seed artist and >= 3 distinct artists', () => {
    const validPlaylist = [
      { id: 't1', artists: [{ id: 'sp-ado', name: 'Ado' }] },
      { id: 't2', artists: [{ id: 'sp-yoasobi', name: 'YOASOBI' }] },
      { id: 't3', artists: [{ id: 'sp-reol', name: 'Reol' }] },
    ];
    const falseTitleMatch = [
      { id: 't1', artists: [{ id: 'sp-x1', name: 'Artist 1' }] },
      { id: 't2', artists: [{ id: 'sp-x2', name: 'Artist 2' }] },
      { id: 't3', artists: [{ id: 'sp-x3', name: 'Artist 3' }] },
    ];
    const singleArtistMix = [
      { id: 't1', artists: [{ id: 'sp-ado', name: 'Ado' }] },
      { id: 't2', artists: [{ id: 'sp-ado', name: 'Ado' }] },
    ];

    expect(isVerifiedCoListeningPlaylist(validPlaylist, SEED_ADO)).toBe(true);
    expect(isVerifiedCoListeningPlaylist(falseTitleMatch, SEED_ADO)).toBe(false);
    expect(isVerifiedCoListeningPlaylist(singleArtistMix, SEED_ADO)).toBe(false);
  });

  it('ranks multi-playlist co-occurring artists highest, excludes seed, and collects direct tracks', () => {
    const pl1 = [
      { id: 't-seed', artists: [{ id: 'sp-ado', name: 'Ado' }] },
      { id: 't-yoa-1', name: 'Idol', artists: [{ id: 'sp-yoa', name: 'YOASOBI' }] },
      { id: 't-reol-1', name: 'Sixth Sense', artists: [{ id: 'sp-reol', name: 'Reol' }] },
    ];
    const pl2 = [
      { id: 't-seed-2', artists: [{ id: 'sp-ado', name: 'Ado' }] },
      { id: 't-yoa-2', name: 'Yoru ni Kakeru', artists: [{ id: 'sp-yoa', name: 'YOASOBI' }] },
      { id: 't-natori', name: 'Overdose', artists: [{ id: 'sp-nat', name: 'natori' }] },
    ];

    const { similarArtists, directTracks } = extractCoArtistsFromPlaylists(SEED_ADO, [pl1, pl2]);

    expect(similarArtists.find(a => a.id === 'sp-ado')).toBeUndefined();
    expect(similarArtists[0]).toEqual(
      expect.objectContaining({ id: 'sp-yoa', name: 'YOASOBI' })
    );
    expect(parseFloat(similarArtists[0].match)).toBeGreaterThan(parseFloat(similarArtists[1].match));
    expect(parseFloat(similarArtists[0].match)).toBeGreaterThan(0.5);
    expect(parseFloat(similarArtists[0].match)).toBeLessThanOrEqual(1);
    expect(directTracks.map(t => t.id)).toEqual(['t-yoa-1', 't-reol-1', 't-yoa-2', 't-natori']);
  });

  it('extracts track collaborators as a fallback when no verified playlists match', () => {
    const tracks = [
      {
        id: 'collab-1',
        artists: [
          { id: 'sp-ado', name: 'Ado' },
          { id: 'sp-jon', name: 'jon-YAKITORY' },
        ],
      },
      {
        id: 'unrelated',
        artists: [{ id: 'sp-other', name: 'Unrelated Artist' }],
      },
    ];

    const collaborators = extractCollaboratorsFromTracks(SEED_ADO, tracks);
    expect(collaborators).toEqual([
      { id: 'sp-jon', name: 'jon-YAKITORY', match: '0.6800' },
    ]);
  });

  it('stops early after reaching target verified playlists and falls back to collaborators when 0 verify', async () => {
    const searchPlaylists = vi.fn().mockResolvedValue([
      { id: 'pl-bad' },
      { id: 'pl-good-1' },
      { id: 'pl-good-2' },
      { id: 'pl-ignored' },
    ]);
    const getPlaylistItems = vi.fn().mockImplementation(async (id) => {
      if (id === 'pl-bad') {
        return [
          { id: 'b1', artists: [{ id: 'x1', name: 'Wrong 1' }] },
          { id: 'b2', artists: [{ id: 'x2', name: 'Wrong 2' }] },
          { id: 'b3', artists: [{ id: 'x3', name: 'Wrong 3' }] },
        ];
      }
      return [
        { id: `${id}-seed`, artists: [{ id: 'sp-ado', name: 'Ado' }] },
        { id: `${id}-a`, artists: [{ id: 'sp-yoa', name: 'YOASOBI' }] },
        { id: `${id}-b`, artists: [{ id: 'sp-reol', name: 'Reol' }] },
      ];
    });
    const getArtistTracksViaSearch = vi.fn();

    const res = await findSpotifyCoListeningArtists(
      SEED_ADO,
      { searchPlaylists, getPlaylistItems, getArtistTracksViaSearch, delay: async () => {} }
    );

    expect(res.source).toBe('spotify_playlists');
    expect(getPlaylistItems).toHaveBeenCalledTimes(3); // pl-bad, pl-good-1, pl-good-2; pl-ignored skipped
    expect(getArtistTracksViaSearch).not.toHaveBeenCalled();

    // Now test collaborator fallback when playlists return empty
    const emptySearch = vi.fn().mockResolvedValue([]);
    const collabSearch = vi.fn().mockResolvedValue([
      { id: 'c1', artists: [{ id: 'sp-ado', name: 'Ado' }, { id: 'sp-eve', name: 'Eve' }] },
    ]);

    const fallbackRes = await findSpotifyCoListeningArtists(
      SEED_ADO,
      { searchPlaylists: emptySearch, getPlaylistItems, getArtistTracksViaSearch: collabSearch, delay: async () => {} }
    );

    expect(fallbackRes.source).toBe('spotify_collaborations');
    expect(fallbackRes.similarArtists).toEqual([
      { id: 'sp-eve', name: 'Eve', match: '0.6800' },
    ]);
  });
});
