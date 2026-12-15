import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { usePipeline } from '../hooks/usePipeline';
import * as spotifyApi from '../api/spotify';

vi.mock('../api/spotify', function mockSpotifyModule() {
  return {
    delay: vi.fn(function instantDelay() {
      return Promise.resolve();
    }),
    getTopArtists: vi.fn(),
    searchPlaylists: vi.fn(),
    getPlaylistItems: vi.fn(),
    getArtistTracksViaSearch: vi.fn(),
    getTopTracks: vi.fn(),
    getRecentlyPlayed: vi.fn(),
    getSavedTracks: vi.fn(),
    getLastSpotifyError: vi.fn(),
    clearLastSpotifyError: vi.fn(),
  };
});

async function runPipelineWithTimers(runFn, ...args) {
  await act(async function executeRun() {
    const runPromise = runFn(...args);
    await vi.runAllTimersAsync();
    await runPromise;
  });
}

describe('Full pipeline integration', function describePipeline() {
  let tokenRef;

  beforeEach(function setupMocks() {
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
      { id: 'a1', name: 'Tame Impala' },
    ]);
    spotifyApi.searchPlaylists.mockImplementation(async function mockSearchPlaylists(query) {
      if (query === 'Tame Impala') return [{ id: 'pl-tame' }];
      if (query === 'MGMT' || query === 'Beach House') return [{ id: 'pl-custom' }];
      return [];
    });
    spotifyApi.getPlaylistItems.mockImplementation(async function mockPlaylistItems(playlistId) {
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
    spotifyApi.getArtistTracksViaSearch.mockImplementation(async function mockTrackSearch(artistName) {
      if (artistName === 'MGMT') {
        return [{ id: 't1', name: 'Electric Feel', uri: 'spotify:track:t1', artists: [{ id: 'b1', name: 'MGMT' }] }];
      }
      if (artistName === 'Beach House') {
        return [{ id: 't2', name: 'Space Song', uri: 'spotify:track:t2', artists: [{ id: 'b2', name: 'Beach House' }] }];
      }
      if (artistName === 'Tame Impala') {
        return [{ id: 't3', name: 'The Less I Know The Better', uri: 'spotify:track:t3', artists: [{ id: 'a1', name: 'Tame Impala' }] }];
      }
      return [];
    });
    spotifyApi.getTopTracks.mockResolvedValue([]);
    spotifyApi.getRecentlyPlayed.mockResolvedValue([]);
    spotifyApi.getSavedTracks.mockResolvedValue([]);
    spotifyApi.getLastSpotifyError.mockReturnValue(null);
  });

  afterEach(function teardownMocks() {
    vi.useRealTimers();
  });

  it('produces ranked recommendations using Spotify-native co-listening', async function testHappyPath() {
    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });

    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.recommendations[0].id).toBe('t1');
    expect(result.current.recommendations.some(function hasT2(track) {
      return track.id === 't2';
    })).toBe(true);
  });

  it('filters out heard tracks from recommendations', async function testExclusionFilter() {
    spotifyApi.getTopTracks.mockResolvedValue([
      { id: 't1', name: 'Electric Feel', artists: [{ id: 'b1', name: 'MGMT' }] },
      { id: 't1-extra', name: 'Kids', artists: [{ id: 'b1', name: 'MGMT' }] },
    ]);

    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.recommendations).toHaveLength(1);
    expect(result.current.recommendations[0].id).toBe('t2');
  });

  it('automatically cycles to next time range when current range returns no seeds', async function testTimeRangeCycling() {
    spotifyApi.getTopArtists
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ id: 'a1', name: 'Tame Impala' }]);

    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.warnings.some(function mentionsMediumTerm(warning) {
      return warning.includes('No listening history in Medium Term');
    })).toBe(true);
    expect(result.current.recommendations.length).toBeGreaterThanOrEqual(2);
  });

  it('recovers seed artists from listening history tracks when getTopArtists is empty', async function testHistoryRecovery() {
    spotifyApi.getTopArtists.mockResolvedValue([]);
    spotifyApi.getRecentlyPlayed.mockResolvedValue([
      { id: 'hist1', name: 'Let It Happen', artists: [{ id: 'a1', name: 'Tame Impala' }] },
    ]);

    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.seedArtists[0].name).toBe('Tame Impala');
    expect(result.current.recommendations.length).toBeGreaterThanOrEqual(2);
  });

  it('runs recommendation pipeline based on custom seed artists', async function testCustomMode() {
    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });
    const customSeeds = [{ id: 'b1', name: 'MGMT' }, { id: 'b2', name: 'Beach House' }];

    await runPipelineWithTimers(result.current.run, 'medium_term', customSeeds);

    expect(result.current.error).toBeNull();
    expect(result.current.seedArtists).toHaveLength(2);
    expect(result.current.recommendations).toHaveLength(1);
    expect(result.current.recommendations[0].id).toBe('t3');
    expect(spotifyApi.getTopArtists).not.toHaveBeenCalled();
  });

  it('does not cycle Spotify time ranges when Custom Blend yields zero candidates', async function testCustomZeroCandidates() {
    spotifyApi.searchPlaylists.mockResolvedValue([]);
    spotifyApi.getArtistTracksViaSearch.mockResolvedValue([]);

    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });
    await runPipelineWithTimers(result.current.run, 'medium_term', [{ id: 'x1', name: 'Obscure Band' }]);

    expect(result.current.error && result.current.error.recoverable).toBe(true);
    expect(spotifyApi.searchPlaylists).toHaveBeenCalledTimes(1);
    expect(result.current.warnings).toHaveLength(0);
  });

  it('deduplicates candidate tracks returned across multiple co-listening artists', async function testDeduplication() {
    spotifyApi.getPlaylistItems.mockResolvedValue([
      { id: 'seed-1', name: 'Let It Happen', artists: [{ id: 'a1', name: 'Tame Impala' }] },
      { id: 'shared-1', name: 'Collab Track', artists: [{ id: 'b1', name: 'MGMT' }, { id: 'b2', name: 'Beach House' }] },
    ]);
    spotifyApi.getArtistTracksViaSearch.mockImplementation(async function mockSharedTrack(artistName) {
      if (artistName === 'MGMT' || artistName === 'Beach House') {
        return [{ id: 'shared-1', name: 'Collab Track', artists: [{ id: 'b1', name: 'MGMT' }, { id: 'b2', name: 'Beach House' }] }];
      }
      return [];
    });

    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.recommendations).toHaveLength(1);
    expect(result.current.recommendations[0].id).toBe('shared-1');
  });

  it('shows unfiltered candidates with a warning when user has heard every candidate', async function testAllHeardFallback() {
    spotifyApi.getTopTracks.mockResolvedValue([{ id: 't1' }, { id: 't1-extra' }, { id: 't2' }]);
    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });

    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error).toBeNull();
    expect(result.current.recommendations.length).toBeGreaterThanOrEqual(2);
    expect(result.current.warnings.some(function mentionsAlreadyHeard(warning) {
      return warning.includes('already heard');
    })).toBe(true);
  });

  it('fails fast with exact Spotify 403 error message instead of cycling time ranges', async function testForbiddenFailFast() {
    spotifyApi.getTopArtists.mockResolvedValue([]);
    spotifyApi.getLastSpotifyError.mockReturnValue({
      status: 403,
      message: 'User not registered in the Developer Dashboard',
    });

    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });
    await runPipelineWithTimers(result.current.run, 'medium_term');

    expect(result.current.error && result.current.error.message).toContain('User not registered in the Developer Dashboard');
    expect(spotifyApi.getTopArtists).toHaveBeenCalledTimes(1);
  });

  it('cancels an in-flight pipeline run cleanly via abort()', async function testAbort() {
    const { result } = renderHook(function useTestPipeline() {
      return usePipeline(tokenRef);
    });

    await act(async function triggerAndAbort() {
      result.current.run('medium_term');
      result.current.abort();
      await vi.runAllTimersAsync();
    });

    expect(result.current.step).toBe(-1);
    expect(result.current.recommendations).toHaveLength(0);
  });
});
