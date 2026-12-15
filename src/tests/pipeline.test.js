import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePipeline } from '../hooks/usePipeline';
import * as spotifyApi from '../api/spotify';
import * as lastfmApi from '../api/lastfm';

vi.mock('../config', () => ({
  SPOTIFY_CLIENT_ID: 'mock-client-id',
  REDIRECT_URI: 'http://127.0.0.1:5173/',
  LASTFM_API_KEY: 'mock-lastfm-key',
  SCOPES: 'user-top-read user-library-read user-read-recently-played playlist-read-private playlist-modify-private playlist-modify-public',
}));

vi.mock('../api/spotify');
vi.mock('../api/lastfm');

async function runPipelineWithTimers(runFn, ...args) {
  let runPromise;
  await act(async () => {
    runPromise = runFn(...args);
    await vi.runAllTimersAsync();
    await runPromise;
  });
}

describe('Full pipeline integration', () => {
  let tokenRef;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    tokenRef = {
      current: {
        access_token: 'mock-token',
        refresh_token: 'mock-refresh',
        expires_at: Date.now() + 3600000,
      },
    };

    spotifyApi.getTopArtists.mockResolvedValue([
      { id: 'a1', name: 'Tame Impala', popularity: 80 },
    ]);
    spotifyApi.searchPlaylists.mockImplementation(async (query) => {
      if (query === 'Tame Impala') return [{ id: 'pl-tame' }];
      if (query === 'MGMT' || query === 'Beach House') return [{ id: 'pl-custom' }];
      return [];
    });
    spotifyApi.getPlaylistItems.mockImplementation(async (playlistId) => {
      if (playlistId === 'pl-tame') {
        return [
          { id: 'seed-1', name: 'Let It Happen', artists: [{ id: 'a1', name: 'Tame Impala' }] },
          { id: 't1', name: 'Electric Feel', uri: 'spotify:track:t1', artists: [{ id: 'b1', name: 'MGMT' }] },
          { id: 't1-extra', name: 'Kids', uri: 'spotify:track:t1-extra', artists: [{ id: 'b1', name: 'MGMT' }] },
          { id: 't2', name: 'Space Song', uri: 'spotify:track:t2', artists: [{ id: 'b2', name: 'Beach House' }] },
        ];
      }
      if (playlistId === 'pl-custom') {
        return [
          { id: 'c-mgmt', name: 'Electric Feel', artists: [{ id: 'b1', name: 'MGMT' }] },
          { id: 'c-bh', name: 'Space Song', artists: [{ id: 'b2', name: 'Beach House' }] },
          { id: 't3', name: 'The Less I Know The Better', uri: 'spotify:track:t3', artists: [{ id: 'a1', name: 'Tame Impala' }] },
        ];
      }
      return [];
    });
    lastfmApi.getSimilarArtists.mockResolvedValue([]);
    lastfmApi.getLastLastfmError.mockReturnValue(null);
    spotifyApi.searchArtist.mockImplementation(async (name) => {
      const clean = name.toLowerCase().trim();
      if (clean === 'mgmt') return [{ id: 'b1', name: 'MGMT', popularity: 70 }];
      if (clean === 'beach house') return [{ id: 'b2', name: 'Beach House', popularity: 65 }];
      if (clean === 'tame impala') return [{ id: 'a1', name: 'Tame Impala', popularity: 80 }];
      return [];
    });
    spotifyApi.getArtistTracksViaSearch.mockImplementation(async (name) => {
      if (name === 'MGMT') {
        return [{ id: 't1', name: 'Electric Feel', uri: 'spotify:track:t1', artists: [{ id: 'b1', name: 'MGMT' }] }];
      }
      if (name === 'Beach House') {
        return [{ id: 't2', name: 'Space Song', uri: 'spotify:track:t2', artists: [{ id: 'b2', name: 'Beach House' }] }];
      }
      if (name === 'Tame Impala') {
        return [{ id: 't3', name: 'The Less I Know The Better', uri: 'spotify:track:t3', artists: [{ id: 'a1', name: 'Tame Impala' }] }];
      }
      return [];
    });
    spotifyApi.getTracksDetails.mockImplementation(async (ids) => {
      return ids.map(id => {
        if (id === 't1') return { id: 't1', popularity: 90 };
        if (id === 't2') return { id: 't2', popularity: 70 };
        if (id === 't3') return { id: 't3', popularity: 95 };
        return null;
      });
    });
    spotifyApi.getTopTracks.mockResolvedValue([]);
    spotifyApi.getRecentlyPlayed.mockResolvedValue([]);
    spotifyApi.getSavedTracks.mockResolvedValue([]);
    spotifyApi.getLastSpotifyError.mockReturnValue(null);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('produces recommendations via Spotify-native co-listening without calling Last.fm and hydrates missing popularity', async () => {
    const { result } = renderHook(() => usePipeline(tokenRef));

    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.recommendations.map(r => r.id)).toContain('t1');
    expect(result.current.recommendations.map(r => r.id)).toContain('t2');
    expect(result.current.recommendations[0].id).toBe('t1');
    expect(result.current.recommendations[0].popularity).toBe(90);
    expect(lastfmApi.getSimilarArtists).not.toHaveBeenCalled();
    expect(spotifyApi.searchArtist).not.toHaveBeenCalled();
    expect(spotifyApi.getTracksDetails).toHaveBeenCalledWith(
      expect.arrayContaining(['t1', 't2']),
      expect.any(Object)
    );
  });

  it('filters out heard tracks from recommendations', async () => {
    spotifyApi.getTopTracks.mockResolvedValue([
      { id: 't1', name: 'Electric Feel', artists: [{ id: 'b1', name: 'MGMT' }] },
      { id: 't1-extra', name: 'Kids', artists: [{ id: 'b1', name: 'MGMT' }] },
    ]);

    const { result } = renderHook(() => usePipeline(tokenRef));
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.recommendations).toHaveLength(1);
    expect(result.current.recommendations[0].id).toBe('t2');
  });

  it('automatically cycles to next time range when current range returns no candidates', async () => {
    spotifyApi.getTopArtists
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'a1', name: 'Tame Impala', popularity: 80 }]);

    const { result } = renderHook(() => usePipeline(tokenRef));
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.warnings.some(w => w.includes('No listening history in Medium Term'))).toBe(true);
    expect(result.current.recommendations.length).toBeGreaterThanOrEqual(2);
  });

  it('recovers seed artists from listening history tracks when getTopArtists is empty', async () => {
    spotifyApi.getTopArtists.mockResolvedValue([]);
    spotifyApi.getRecentlyPlayed.mockResolvedValue([
      { id: 'hist1', name: 'Let It Happen', artists: [{ id: 'a1', name: 'Tame Impala' }] },
    ]);

    const { result } = renderHook(() => usePipeline(tokenRef));
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.seedArtists[0].name).toBe('Tame Impala');
    expect(result.current.recommendations.length).toBeGreaterThanOrEqual(2);
  });

  it('runs recommendation pipeline based on custom seed artists', async () => {
    const { result } = renderHook(() => usePipeline(tokenRef));
    const customSeeds = [{ id: 'b1', name: 'MGMT' }, { id: 'b2', name: 'Beach House' }];

    await runPipelineWithTimers(result.current.run, 'medium_term', customSeeds);

    expect(result.current.error).toBeNull();
    expect(result.current.seedArtists).toHaveLength(2);
    expect(result.current.recommendations).toHaveLength(1);
    expect(result.current.recommendations[0].id).toBe('t3');
    expect(spotifyApi.getTopArtists).not.toHaveBeenCalled();
  });

  it('does not cycle Spotify time ranges when Custom Blend yields zero candidates and stops fast on Last.fm 403 Pro Required', async () => {
    spotifyApi.searchPlaylists.mockResolvedValue([]);
    spotifyApi.getArtistTracksViaSearch.mockResolvedValue([]);
    lastfmApi.getSimilarArtists.mockResolvedValue([]);
    lastfmApi.getLastLastfmError.mockReturnValue({ status: 403, code: 33, message: 'Pro Required', isProRequired: true });

    const { result } = renderHook(() => usePipeline(tokenRef));

    await runPipelineWithTimers(result.current.run, 'medium_term', [
      { id: 'x1', name: 'Obscure Band 1' },
      { id: 'x2', name: 'Obscure Band 2' },
    ]);

    expect(result.current.error?.recoverable).toBe(true);
    // Stops immediately after first 403 Pro Required instead of querying remaining seeds
    expect(lastfmApi.getSimilarArtists).toHaveBeenCalledTimes(1);
    expect(result.current.warnings).toHaveLength(0);
  });

  it('falls back cleanly to Last.fm when Spotify co-listening returns zero candidates and Last.fm Pro succeeds', async () => {
    spotifyApi.searchPlaylists.mockResolvedValue([]);
    lastfmApi.getSimilarArtists.mockResolvedValue([{ name: 'MGMT', match: '0.85' }]);

    const { result } = renderHook(() => usePipeline(tokenRef));
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(lastfmApi.getSimilarArtists).toHaveBeenCalledWith('Tame Impala');
    expect(spotifyApi.searchArtist).toHaveBeenCalledWith('MGMT', expect.any(Object));
    expect(result.current.recommendations[0].id).toBe('t1');
  });

  it('deduplicates candidate tracks returned across multiple resolved artists', async () => {
    spotifyApi.getPlaylistItems.mockResolvedValue([
      { id: 'seed-1', name: 'Let It Happen', artists: [{ id: 'a1', name: 'Tame Impala' }] },
      { id: 'shared-1', name: 'Collab Track', artists: [{ id: 'b1', name: 'MGMT' }, { id: 'b2', name: 'Beach House' }] },
    ]);
    spotifyApi.getArtistTracksViaSearch.mockImplementation(async (name) => {
      if (name === 'MGMT' || name === 'Beach House') {
        return [{ id: 'shared-1', name: 'Collab Track', artists: [{ id: 'b1', name: 'MGMT' }, { id: 'b2', name: 'Beach House' }] }];
      }
      return [];
    });

    const { result } = renderHook(() => usePipeline(tokenRef));
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.recommendations).toHaveLength(1);
    expect(result.current.recommendations[0].id).toBe('shared-1');
  });

  it('falls back to unfiltered candidates with warning when user has heard every candidate', async () => {
    spotifyApi.getTopTracks.mockResolvedValue([{ id: 't1' }, { id: 't1-extra' }, { id: 't2' }]);
    const { result } = renderHook(() => usePipeline(tokenRef));

    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.recommendations.length).toBeGreaterThanOrEqual(2);
    expect(result.current.warnings.some(w => w.includes('already heard'))).toBe(true);
  });

  it('fails fast with exact Spotify 403 error message instead of cycling time ranges', async () => {
    spotifyApi.getTopArtists.mockResolvedValue([]);
    spotifyApi.getLastSpotifyError.mockReturnValue({
      status: 403,
      message: 'User not registered in the Developer Dashboard',
    });

    const { result } = renderHook(() => usePipeline(tokenRef));
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error?.message).toContain('User not registered in the Developer Dashboard');
    expect(spotifyApi.getTopArtists).toHaveBeenCalledTimes(1);
  });

  it('cancels an in-flight pipeline run cleanly via abort()', async () => {
    const { result } = renderHook(() => usePipeline(tokenRef));

    await act(async () => {
      result.current.run('medium_term');
      result.current.abort();
      await vi.runAllTimersAsync();
    });

    expect(result.current.step).toBe(-1);
    expect(result.current.recommendations).toHaveLength(0);
  });
});
