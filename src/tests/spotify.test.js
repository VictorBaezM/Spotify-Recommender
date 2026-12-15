import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  getTopArtists,
  searchArtist,
  searchPlaylists,
  getPlaylistItems,
  getArtistTracksViaSearch,
  getSavedTracks,
  getCurrentUserId,
  createPlaylist,
  updatePlaylistDetails,
  addTracksToPlaylist,
  getUserPlaylists,
  replacePlaylistTracks,
  getTracksDetails,
  getLastSpotifyError,
  AUTH_EXPIRED_EVENT,
  clearCache,
} from '../api/spotify';
import * as spotifyAuth from '../auth/spotifyAuth';

vi.mock('../auth/spotifyAuth', () => ({
  refreshToken: vi.fn(),
  getStoredToken: vi.fn(),
  clearToken: vi.fn(),
}));

describe('Spotify API Layer (2026 Personal Tier Compatible)', () => {
  let tokenRef;

  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    clearCache();
    tokenRef = {
      current: {
        access_token: 'mock-token',
        refresh_token: 'mock-refresh',
        expires_at: Date.now() + 3600000,
      },
    };
    spotifyAuth.getStoredToken.mockReturnValue(tokenRef.current);
    global.fetch = vi.fn();
  });

  it('successfully fetches top artists and caches result', async () => {
    const mockItems = [{ id: '1', name: 'Tame Impala' }];
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ items: mockItems }),
    });

    const artists = await getTopArtists(tokenRef);
    const cachedArtists = await getTopArtists(tokenRef);
    expect(artists).toEqual(mockItems);
    expect(cachedArtists).toEqual(mockItems);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/me/top/artists?limit=20&time_range=medium_term',
      expect.any(Object)
    );
  });

  it('proactively refreshes token once even under concurrent requests', async () => {
    tokenRef.current.expires_at = Date.now() + 30000;
    const refreshedToken = {
      access_token: 'new-token',
      refresh_token: 'mock-refresh',
      expires_at: Date.now() + 3600000,
    };
    spotifyAuth.refreshToken.mockResolvedValueOnce(refreshedToken);

    fetch.mockResolvedValue({
      status: 200,
      ok: true,
      json: async () => ({ items: [] }),
    });

    await Promise.all([
      getTopArtists(tokenRef, 10, 'short_term'),
      getTopArtists(tokenRef, 10, 'long_term'),
    ]);

    expect(spotifyAuth.refreshToken).toHaveBeenCalledTimes(1);
    expect(tokenRef.current.access_token).toBe('new-token');
  });

  it('retries request once on 401 Unauthorized response', async () => {
    const refreshedToken = {
      access_token: 'refreshed-token',
      refresh_token: 'mock-refresh',
      expires_at: Date.now() + 3600000,
    };
    spotifyAuth.refreshToken.mockResolvedValueOnce(refreshedToken);

    fetch
      .mockResolvedValueOnce({ status: 401, ok: false })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ items: [{ id: '1', name: 'Tame Impala' }] }),
      });

    const artists = await getTopArtists(tokenRef);
    expect(artists).toHaveLength(1);
    expect(spotifyAuth.refreshToken).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it('handles 429 rate limit backoff, retries, and clears stale cooldown on recovery', async () => {
    vi.useFakeTimers();

    fetch
      .mockResolvedValueOnce({
        status: 429,
        ok: false,
        headers: { get: (key) => (key.toLowerCase() === 'retry-after' ? '1' : null) },
      })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ items: [{ id: '1', name: 'Tame Impala' }] }),
      });

    const artistPromise = getTopArtists(tokenRef);
    await vi.runAllTimersAsync();
    const artists = await artistPromise;

    expect(artists).toHaveLength(1);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(sessionStorage.getItem('spotify_rate_limit_expiry')).toBeNull();
    vi.useRealTimers();
  });

  it('throws RATE_LIMIT_EXCEEDED and persists cooldown expiry after repeated 429s', async () => {
    vi.useFakeTimers();

    fetch.mockResolvedValue({
      status: 429,
      ok: false,
      headers: { get: (key) => (key.toLowerCase() === 'retry-after' ? '2' : null) },
    });

    const promise = getTopArtists(tokenRef);
    const assertion = expect(promise).rejects.toThrow('RATE_LIMIT_EXCEEDED');
    await vi.runAllTimersAsync();
    await assertion;

    expect(fetch).toHaveBeenCalledTimes(5);
    expect(Number(sessionStorage.getItem('spotify_rate_limit_expiry'))).toBeGreaterThan(Date.now());
    vi.useRealTimers();
  });

  it('searches artists with Personal Tier safe limit=5', async () => {
    const mockArtists = [{ id: 'a1', name: 'MGMT' }];
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ artists: { items: mockArtists } }),
    });

    const res = await searchArtist('MGMT', tokenRef);
    expect(res).toEqual(mockArtists);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/search?q=MGMT&type=artist&limit=5',
      expect.any(Object)
    );
  });

  it('clamps track search limit to 10 for Spotify 2026 Personal Tier', async () => {
    const mockTracks = [{ id: 't1', name: 'Electric Feel' }];
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ tracks: { items: mockTracks } }),
    });

    const tracks = await getArtistTracksViaSearch('MGMT', tokenRef, 25);
    expect(tracks).toEqual(mockTracks);
    expect(fetch).toHaveBeenCalledWith(
      expect.stringContaining('q=artist:%22MGMT%22&type=track&limit=10'),
      expect.any(Object)
    );
  });

  it('paginates getSavedTracks and stops early on partial page', async () => {
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ items: [{ track: { id: 's1' } }, { track: { id: 's2' } }] }),
    });

    const saved = await getSavedTracks(tokenRef, 3);
    expect(saved).toEqual([{ id: 's1' }, { id: 's2' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('fetches current user ID via /me', async () => {
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ id: 'user-123' }),
    });

    const id = await getCurrentUserId(tokenRef);
    expect(id).toBe('user-123');
    expect(fetch).toHaveBeenCalledWith('https://api.spotify.com/v1/me', expect.any(Object));
  });

  it('creates playlists via Spotify 2026 POST /me/playlists endpoint', async () => {
    fetch.mockResolvedValueOnce({
      status: 201,
      ok: true,
      json: async () => ({ id: 'p-new', name: 'My Co-Listening Mix' }),
    });

    const res = await createPlaylist('My Co-Listening Mix', 'Dynamic desc', tokenRef);
    expect(res.id).toBe('p-new');
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/me/playlists',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ name: 'My Co-Listening Mix', description: 'Dynamic desc', public: true }),
      })
    );
  });

  it('updates playlist description via PUT /playlists/{id} and handles 200/204', async () => {
    fetch.mockResolvedValueOnce({ status: 204, ok: true });

    const res = await updatePlaylistDetails('p1', { description: 'Updated seeds' }, tokenRef);
    expect(res).toEqual({ success: true });
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/playlists/p1',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ description: 'Updated seeds' }),
      })
    );
  });

  it('adds playlist items via Spotify 2026 POST /playlists/{id}/items endpoint', async () => {
    fetch.mockResolvedValueOnce({
      status: 201,
      ok: true,
      json: async () => ({ snapshot_id: 'snap-add' }),
    });

    const res = await addTracksToPlaylist('p1', ['spotify:track:t1'], tokenRef);
    expect(res).toEqual({ snapshot_id: 'snap-add' });
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/playlists/p1/items',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify({ uris: ['spotify:track:t1'] }),
      })
    );
  });

  it('replaces playlist items via Spotify 2026 PUT /playlists/{id}/items endpoint', async () => {
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ snapshot_id: 'snap1' }),
    });

    const res = await replacePlaylistTracks('p1', ['spotify:track:t1'], tokenRef);
    expect(res).toEqual({ snapshot_id: 'snap1' });
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/playlists/p1/items',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({ uris: ['spotify:track:t1'] }),
      })
    );
  });

  it('fetches user playlists', async () => {
    const mockPlaylists = [{ id: 'p1', name: 'My Co-Listening Mix' }];
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({ items: mockPlaylists }),
    });

    const playlists = await getUserPlaylists(tokenRef);
    expect(playlists).toEqual(mockPlaylists);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/me/playlists?limit=50',
      expect.any(Object)
    );
  });

  it('chunks batch track details in batches of 50 and stops early on 403', async () => {
    const ids = Array.from({ length: 55 }, (_, i) => `t${i}`);
    fetch
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({ tracks: [{ id: 't0', popularity: 85 }] }),
      })
      .mockResolvedValueOnce({
        status: 403,
        ok: false,
        json: async () => ({ error: { status: 403, message: 'Forbidden' } }),
      });

    const res = await getTracksDetails(ids, tokenRef);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(res).toEqual([{ id: 't0', popularity: 85 }]);
    expect(getLastSpotifyError()).toEqual(
      expect.objectContaining({ status: 403, message: 'Forbidden' })
    );
  });

  it('falls back to legacy /users/{id}/playlists and /tracks routes if 2026 routes return 404', async () => {
    fetch
      .mockResolvedValueOnce({ status: 404, ok: false, json: async () => ({ error: { message: 'Not Found' } }) })
      .mockResolvedValueOnce({ status: 201, ok: true, json: async () => ({ id: 'p-legacy' }) });

    const created = await createPlaylist('My Co-Listening Mix', 'Desc', tokenRef, 'user-99');
    expect(created.id).toBe('p-legacy');
    expect(fetch).toHaveBeenLastCalledWith(
      'https://api.spotify.com/v1/users/user-99/playlists',
      expect.objectContaining({ method: 'POST' })
    );

    fetch
      .mockResolvedValueOnce({ status: 404, ok: false, json: async () => ({ error: { message: 'Not Found' } }) })
      .mockResolvedValueOnce({ status: 200, ok: true, json: async () => ({ snapshot_id: 'snap-legacy' }) });

    const replaced = await replacePlaylistTracks('p-legacy', ['spotify:track:t1'], tokenRef);
    expect(replaced).toEqual({ snapshot_id: 'snap-legacy' });
    expect(fetch).toHaveBeenLastCalledWith(
      'https://api.spotify.com/v1/playlists/p-legacy/tracks',
      expect.objectContaining({ method: 'PUT' })
    );
  });

  it('clears token and dispatches spotify_auth_expired when refresh fails', async () => {
    const expiredHandler = vi.fn();
    window.addEventListener(AUTH_EXPIRED_EVENT, expiredHandler);
    spotifyAuth.refreshToken.mockRejectedValueOnce(new Error('invalid_grant'));

    fetch.mockResolvedValueOnce({ status: 401, ok: false });

    const res = await getTopArtists(tokenRef);
    expect(res).toEqual([]);
    expect(spotifyAuth.clearToken).toHaveBeenCalled();
    expect(expiredHandler).toHaveBeenCalledTimes(1);

    window.removeEventListener(AUTH_EXPIRED_EVENT, expiredHandler);
  });

  it('searches public playlists with clamped limit <= 10, filters null items, and caches results', async () => {
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({
        playlists: {
          items: [null, { id: 'pl-1', name: 'Mix 1' }, { id: null, name: 'Broken' }],
        },
      }),
    });

    const playlists = await searchPlaylists('Ado', tokenRef, 25);
    const cached = await searchPlaylists('Ado', tokenRef, 25);
    expect(playlists).toEqual([{ id: 'pl-1', name: 'Mix 1' }]);
    expect(cached).toEqual([{ id: 'pl-1', name: 'Mix 1' }]);
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.spotify.com/v1/search?q=Ado&type=playlist&limit=10',
      expect.any(Object)
    );
  });

  it('fetches playlist items via /items (unwrapping entry.item) and falls back to /tracks on 404', async () => {
    fetch
      .mockResolvedValueOnce({ status: 404, ok: false, json: async () => ({ error: { message: 'Not Found' } }) })
      .mockResolvedValueOnce({
        status: 200,
        ok: true,
        json: async () => ({
          items: [
            { item: { id: 't1', name: 'Song 1', artists: [{ id: 'a1', name: 'Ado' }] } },
            { track: { id: 't2', name: 'Song 2', artists: [{ id: 'a2', name: 'YOASOBI' }] } },
            { item: null },
          ],
        }),
      });

    const tracks = await getPlaylistItems('pl-abc', tokenRef, 40);
    expect(tracks.map(t => t.id)).toEqual(['t1', 't2']);
    expect(fetch).toHaveBeenNthCalledWith(
      1,
      'https://api.spotify.com/v1/playlists/pl-abc/items?limit=40',
      expect.any(Object)
    );
    expect(fetch).toHaveBeenNthCalledWith(
      2,
      'https://api.spotify.com/v1/playlists/pl-abc/tracks?limit=40',
      expect.any(Object)
    );
  });
});
