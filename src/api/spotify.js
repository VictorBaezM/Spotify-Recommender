import { refreshToken, getStoredToken, clearToken } from '../auth/spotifyAuth';

export const delay = ms => new Promise(r => setTimeout(r, ms));

const RATE_LIMIT_EXPIRY_KEY = 'spotify_rate_limit_expiry';
const RATE_LIMIT_EVENT = 'spotify_rate_limit_updated';
export const AUTH_EXPIRED_EVENT = 'spotify_auth_expired';

// Deduplicates concurrent token refresh requests (e.g. Promise.allSettled bursts)
let inFlightRefresh = null;
let lastSpotifyError = null;

export function getLastSpotifyError() {
  return lastSpotifyError;
}

export function clearLastSpotifyError() {
  lastSpotifyError = null;
}

function notifyAuthExpired() {
  clearToken();
  try {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  } catch {
    // Ignore in non-browser contexts
  }
}

async function refreshAccessTokenSafely(token, tokenRef, log) {
  if (!inFlightRefresh) {
    inFlightRefresh = (async () => {
      try {
        const refreshed = await refreshToken(token);
        if (tokenRef) tokenRef.current = refreshed;
        return refreshed;
      } catch (err) {
        log(`Token refresh error: ${err.message || err}`);
        notifyAuthExpired();
        return null;
      } finally {
        inFlightRefresh = null;
      }
    })();
  }
  const refreshed = await inFlightRefresh;
  if (refreshed && tokenRef) {
    tokenRef.current = refreshed;
  }
  return refreshed;
}

function setRateLimitCooldown(seconds) {
  try {
    const expiry = Date.now() + seconds * 1000;
    sessionStorage.setItem(RATE_LIMIT_EXPIRY_KEY, expiry.toString());
    window.dispatchEvent(new Event(RATE_LIMIT_EVENT));
  } catch {
    // Ignore storage unavailability in non-browser contexts
  }
}

function clearRateLimitCooldown() {
  try {
    if (sessionStorage.getItem(RATE_LIMIT_EXPIRY_KEY)) {
      sessionStorage.removeItem(RATE_LIMIT_EXPIRY_KEY);
      window.dispatchEvent(new Event(RATE_LIMIT_EVENT));
    }
  } catch {
    // Ignore storage unavailability in non-browser contexts
  }
}

// Local cache helper with sessionStorage + Map fallback and custom TTL support
const localCache = {
  get(key) {
    try {
      const val = sessionStorage.getItem(`spotify_cache_${key}`);
      if (!val) return null;
      const parsed = JSON.parse(val);
      if (Date.now() - parsed.timestamp > parsed.ttl) {
        sessionStorage.removeItem(`spotify_cache_${key}`);
        return null;
      }
      return parsed.data;
    } catch {
      const val = this._memCache.get(key);
      if (!val) return null;
      if (Date.now() - val.timestamp > val.ttl) {
        this._memCache.delete(key);
        return null;
      }
      return val.data;
    }
  },
  set(key, data, ttlMs = 300_000) {
    const record = { data, timestamp: Date.now(), ttl: ttlMs };
    try {
      sessionStorage.setItem(`spotify_cache_${key}`, JSON.stringify(record));
    } catch {
      this._memCache.set(key, record);
    }
  },
  delete(key) {
    this._memCache.delete(key);
    try {
      sessionStorage.removeItem(`spotify_cache_${key}`);
    } catch {
      // Ignore storage unavailability
    }
  },
  _memCache: new Map(),
};

async function extractErrorMessage(res) {
  try {
    if (typeof res.json === 'function') {
      const body = await res.json();
      if (body?.error?.message) return body.error.message;
      if (typeof body?.error === 'string') return body.error;
    }
  } catch {
    // Body may be empty or non-JSON
  }
  return res.statusText || `HTTP ${res.status}`;
}

async function spotifyFetch(path, tokenRef, options = {}, retryCount = 0) {
  let token = tokenRef?.current ?? getStoredToken();
  const log = options.onLog || tokenRef?.onLog || ((msg) => console.log(msg));

  if (!token) return null;

  // Proactively refresh if expiring within 60s
  if (token.expires_at - Date.now() < 60_000) {
    if (retryCount >= 1) {
      log('Proactive token refresh failed repeatedly. Stopping request.');
      notifyAuthExpired();
      return null;
    }
    log('Session expiring in < 60s. Proactively refreshing token...');
    token = await refreshAccessTokenSafely(token, tokenRef, log);
    if (!token) return null;
  }

  const method = options.method ?? 'GET';
  const headers = {
    Authorization: `Bearer ${token.access_token}`,
    ...options.headers,
  };
  const fetchOpts = { method, headers };
  if (options.body) {
    fetchOpts.body = options.body;
  }

  const res = await fetch(`https://api.spotify.com/v1${path}`, fetchOpts);

  const cleanPath = path.split('?')[0];
  log(`[Spotify API] ${method} ${cleanPath} - Status: ${res.status} (Attempt ${retryCount + 1})`);

  if (res.status === 401) {
    if (retryCount >= 1) {
      log('Token rejected even after refresh. Clearing expired session.');
      lastSpotifyError = { status: 401, method, path: cleanPath, message: 'Session expired' };
      notifyAuthExpired();
      return null;
    }
    log('Session expired (401). Reactively refreshing token and retrying...');
    const refreshed = await refreshAccessTokenSafely(token, tokenRef, log);
    if (!refreshed) return null;
    return spotifyFetch(path, tokenRef, options, retryCount + 1);
  }

  if (res.status === 429) {
    const retryAfterHeader = res.headers?.get?.('Retry-After');
    const parsedRetryAfter = parseInt(retryAfterHeader, 10);
    const isHeaderHidden = Number.isNaN(parsedRetryAfter);
    const retryAfter = isHeaderHidden ? 6 : parsedRetryAfter;

    if (retryCount >= 4) {
      log('Rate limited repeatedly. Stopping request.');
      const cooldownSecs = isHeaderHidden ? 120 : retryAfter;
      setRateLimitCooldown(cooldownSecs);
      lastSpotifyError = { status: 429, method, path: cleanPath, message: 'Rate limit exceeded' };
      throw new Error('RATE_LIMIT_EXCEEDED');
    }

    const waitSecs = retryAfter + Math.ceil(Math.pow(3, retryCount));
    setRateLimitCooldown(waitSecs);

    const jitter = Math.random() * 1000;
    const wait = (retryAfter + Math.pow(3, retryCount)) * 1000 + jitter;
    log(`[429 Rate Limit] Spotify returned 429. Waiting ${Math.round(wait)}ms before retry ${retryCount + 1}...`);
    await delay(wait);
    return spotifyFetch(path, tokenRef, options, retryCount + 1);
  }

  if (!res.ok) {
    const message = await extractErrorMessage(res);
    lastSpotifyError = { status: res.status, method, path: cleanPath, message };
    log(`[Spotify API Error] ${method} ${cleanPath} (${res.status}): ${message}`);
    return null;
  }

  lastSpotifyError = null;

  // Clear stale transient cooldown banner once Spotify accepts requests again
  if (retryCount > 0) {
    clearRateLimitCooldown();
  }

  if (res.status === 204) {
    return { success: true };
  }
  try {
    return await res.json();
  } catch {
    return { success: true };
  }
}

export async function getTopArtists(tokenRef, limit = 20, timeRange = 'medium_term') {
  const cacheKey = `top_artists_${limit}_${timeRange}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const data = await spotifyFetch(`/me/top/artists?limit=${limit}&time_range=${timeRange}`, tokenRef);
  const items = data?.items ?? [];
  if (items.length > 0) {
    localCache.set(cacheKey, items, 120_000);
  }
  return items;
}

export async function searchArtist(name, tokenRef) {
  const cleanName = name.toLowerCase().trim();
  const cacheKey = `search_artist_${cleanName}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  // Spotify 2026 Personal Tier search max limit is 10; limit=5 stays well within quota
  const data = await spotifyFetch(`/search?q=${encodeURIComponent(name)}&type=artist&limit=5`, tokenRef);
  const items = data?.artists?.items ?? [];
  if (items.length > 0) {
    localCache.set(cacheKey, items, 300_000);
  }
  return items;
}

export async function getTopTracks(tokenRef, limit = 50) {
  const cacheKey = `top_tracks_${limit}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const data = await spotifyFetch(`/me/top/tracks?limit=${limit}`, tokenRef);
  const items = data?.items ?? [];
  if (items.length > 0) {
    localCache.set(cacheKey, items, 120_000);
  }
  return items;
}

export async function getRecentlyPlayed(tokenRef, limit = 50) {
  const cacheKey = `recently_played_${limit}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const data = await spotifyFetch(`/me/player/recently-played?limit=${limit}`, tokenRef);
  const items = (data?.items ?? []).map(i => i.track).filter(Boolean);
  if (items.length > 0) {
    localCache.set(cacheKey, items, 60_000);
  }
  return items;
}

export async function getSavedTracks(tokenRef, maxPages = 4) {
  const cacheKey = `saved_tracks_${maxPages}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const tracks = [];
  for (let offset = 0; offset < maxPages * 50; offset += 50) {
    const data = await spotifyFetch(`/me/tracks?limit=50&offset=${offset}`, tokenRef);
    if (!data?.items?.length) break;
    data.items.forEach(i => {
      if (i?.track) tracks.push(i.track);
    });
    if (data.items.length < 50) break;
    if (offset + 50 < maxPages * 50) {
      await delay(100);
    }
  }
  if (tracks.length > 0) {
    localCache.set(cacheKey, tracks, 120_000);
  }
  return tracks;
}

export async function getArtistTracksViaSearch(artistName, tokenRef, limit = 10) {
  // Spotify 2026 Personal Tier caps /search limit at 10
  const safeLimit = Math.min(Math.max(1, limit), 10);
  const sanitizedName = artistName.replace(/"/g, '').trim();
  const cleanName = sanitizedName.toLowerCase();
  const cacheKey = `artist_tracks_${cleanName}_${safeLimit}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const data = await spotifyFetch(
    `/search?q=artist:${encodeURIComponent(`"${sanitizedName}"`)}&type=track&limit=${safeLimit}`,
    tokenRef
  );
  const items = data?.tracks?.items ?? [];
  if (items.length > 0) {
    localCache.set(cacheKey, items, 300_000);
  }
  return items;
}

/**
 * Searches public Spotify playlists matching a query string.
 * Clamps limit to Spotify 2026 Personal Tier maximum (10) and strips null slots.
 *
 * @param {string} query - Playlist search query (typically a seed artist name).
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=8] - Maximum number of playlists to return (1–10).
 * @returns {Promise<Array<object>>} Matching playlist summary objects.
 */
export async function searchPlaylists(query, tokenRef, limit = 8) {
  const safeLimit = Math.min(Math.max(1, limit), 10);
  const cleanQuery = String(query ?? '').trim();
  if (!cleanQuery) return [];

  const cacheKey = `search_playlists_${cleanQuery.toLowerCase()}_${safeLimit}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const data = await spotifyFetch(
    `/search?q=${encodeURIComponent(cleanQuery)}&type=playlist&limit=${safeLimit}`,
    tokenRef
  );
  const items = (data?.playlists?.items ?? []).filter(p => Boolean(p?.id));
  if (items.length > 0) {
    localCache.set(cacheKey, items, 300_000);
  }
  return items;
}

/**
 * Fetches track items from a Spotify playlist using the 2026 /items endpoint
 * with automatic fallback to legacy /tracks on 404/405.
 *
 * @param {string} playlistId - Spotify playlist ID.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=40] - Maximum number of playlist items to retrieve (1–50).
 * @returns {Promise<Array<object>>} Normalized track objects with valid IDs and artists.
 */
export async function getPlaylistItems(playlistId, tokenRef, limit = 40) {
  if (!playlistId) return [];
  const safeLimit = Math.min(Math.max(1, limit), 50);
  const cacheKey = `playlist_items_${playlistId}_${safeLimit}`;
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const encodedId = encodeURIComponent(playlistId);
  let data = await spotifyFetch(`/playlists/${encodedId}/items?limit=${safeLimit}`, tokenRef);
  if (!data && (lastSpotifyError?.status === 404 || lastSpotifyError?.status === 405)) {
    data = await spotifyFetch(`/playlists/${encodedId}/tracks?limit=${safeLimit}`, tokenRef);
  }

  const tracks = (data?.items ?? [])
    .map(entry => entry?.item ?? entry?.track ?? null)
    .filter(track => Boolean(track?.id && Array.isArray(track.artists) && track.artists.length > 0));

  if (tracks.length > 0) {
    localCache.set(cacheKey, tracks, 300_000);
  }
  return tracks;
}

export function clearCache() {
  localCache._memCache.clear();
  lastSpotifyError = null;
  try {
    const keysToRemove = [];
    for (let i = 0; i < sessionStorage.length; i++) {
      const key = sessionStorage.key(i);
      if (key && key.startsWith('spotify_cache_')) {
        keysToRemove.push(key);
      }
    }
    keysToRemove.forEach(k => sessionStorage.removeItem(k));
  } catch {
    // Ignore storage unavailability in non-browser contexts
  }
}

export async function getCurrentUserId(tokenRef) {
  const cacheKey = 'current_user_id';
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const data = await spotifyFetch('/me', tokenRef);
  const userId = data?.id;
  if (userId) {
    localCache.set(cacheKey, userId, 86_400_000);
  }
  return userId;
}

export async function getUserPlaylists(tokenRef) {
  const cacheKey = 'user_playlists';
  const cached = localCache.get(cacheKey);
  if (cached) return cached;

  const data = await spotifyFetch('/me/playlists?limit=50', tokenRef);
  const items = data?.items ?? [];
  if (items.length > 0) {
    localCache.set(cacheKey, items, 30_000);
  }
  return items;
}

// Spotify 2026 API: POST /me/playlists with automatic fallback to legacy /users/{userId}/playlists on 404/405
export async function createPlaylist(name, description, tokenRef, userId = null) {
  const log = tokenRef?.onLog || ((msg) => console.log(msg));
  log(`[Spotify API] Creating playlist: "${name}"...`);

  const requestOpts = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name,
      description,
      public: true,
    }),
  };

  let created = await spotifyFetch('/me/playlists', tokenRef, requestOpts);
  if (!created && userId && (lastSpotifyError?.status === 404 || lastSpotifyError?.status === 405)) {
    log('[Spotify API] /me/playlists unavailable for this app tier; falling back to /users/{id}/playlists...');
    created = await spotifyFetch(`/users/${encodeURIComponent(userId)}/playlists`, tokenRef, requestOpts);
  }

  if (created?.id) {
    localCache.delete('user_playlists');
  }
  return created;
}

// Spotify 2026 API: PUT /playlists/{playlist_id} updates playlist metadata (name/description)
export async function updatePlaylistDetails(playlistId, { name, description, isPublic }, tokenRef) {
  const payload = {};
  if (name !== undefined) payload.name = name;
  if (description !== undefined) payload.description = description;
  if (isPublic !== undefined) payload.public = isPublic;

  return spotifyFetch(`/playlists/${playlistId}`, tokenRef, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

// Spotify 2026 API: POST /playlists/{id}/items with automatic fallback to legacy /tracks on 404/405
export async function addTracksToPlaylist(playlistId, trackUris, tokenRef) {
  const log = tokenRef?.onLog || ((msg) => console.log(msg));
  log(`[Spotify API] Adding ${trackUris.length} items to playlist...`);

  const requestOpts = {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris: trackUris }),
  };

  let res = await spotifyFetch(`/playlists/${playlistId}/items`, tokenRef, requestOpts);
  if (!res && (lastSpotifyError?.status === 404 || lastSpotifyError?.status === 405)) {
    log('[Spotify API] /items route unavailable; falling back to /tracks...');
    res = await spotifyFetch(`/playlists/${playlistId}/tracks`, tokenRef, requestOpts);
  }
  return res;
}

// Spotify 2026 API: PUT /playlists/{id}/items with automatic fallback to legacy /tracks on 404/405
export async function replacePlaylistTracks(playlistId, trackUris, tokenRef) {
  const log = tokenRef?.onLog || ((msg) => console.log(msg));
  log(`[Spotify API] Replacing items in playlist: ${playlistId}...`);

  const requestOpts = {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris: trackUris }),
  };

  let res = await spotifyFetch(`/playlists/${playlistId}/items`, tokenRef, requestOpts);
  if (!res && (lastSpotifyError?.status === 404 || lastSpotifyError?.status === 405)) {
    log('[Spotify API] /items route unavailable; falling back to /tracks...');
    res = await spotifyFetch(`/playlists/${playlistId}/tracks`, tokenRef, requestOpts);
  }
  return res;
}

// Best-effort batch track hydration; safely chunks at 50 and stops early if restricted in Personal Tier
export async function getTracksDetails(trackIds, tokenRef) {
  if (!trackIds || trackIds.length === 0) return [];
  const uniqueIds = [...new Set(trackIds.filter(Boolean))];
  const hydrated = [];

  for (let i = 0; i < uniqueIds.length; i += 50) {
    const chunk = uniqueIds.slice(i, i + 50).join(',');
    const data = await spotifyFetch(`/tracks?ids=${chunk}`, tokenRef);
    if (!data) break;
    if (data.tracks?.length) {
      hydrated.push(...data.tracks.filter(Boolean));
    }
  }
  return hydrated;
}
