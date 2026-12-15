import { refreshToken, getStoredToken, clearToken } from '../auth/spotifyAuth';
import {
  getCachedValue,
  setCachedValue,
  deleteCachedValue,
  clearAllCachedValues,
} from './sessionCache';

export const RATE_LIMIT_EXPIRY_KEY = 'spotify_rate_limit_expiry';
export const RATE_LIMIT_EVENT = 'spotify_rate_limit_updated';
export const AUTH_EXPIRED_EVENT = 'spotify_auth_expired';

let inFlightRefresh = null;
let lastSpotifyError = null;

/**
 * Waits for a given number of milliseconds.
 *
 * @param {number} milliseconds - Delay duration in milliseconds.
 * @returns {Promise<void>}
 */
export function delay(milliseconds) {
  return new Promise(function waitTimeout(resolve) {
    setTimeout(resolve, milliseconds);
  });
}

/**
 * Returns metadata for the most recent Spotify API error, or null after a successful call.
 *
 * @returns {{ status: number, method: string, path: string, message: string } | null}
 */
export function getLastSpotifyError() {
  return lastSpotifyError;
}

/**
 * Resets the tracked Spotify API error state.
 */
export function clearLastSpotifyError() {
  lastSpotifyError = null;
}

/**
 * Clears all cached Spotify responses and resets the tracked error state.
 */
export function clearCache() {
  clearAllCachedValues();
  lastSpotifyError = null;
}

function defaultLog(message) {
  console.log(message);
}

function resolveLogger(tokenRef, options) {
  if (options && typeof options.onLog === 'function') {
    return options.onLog;
  }
  if (tokenRef && typeof tokenRef.onLog === 'function') {
    return tokenRef.onLog;
  }
  return defaultLog;
}

function notifyAuthExpired() {
  clearToken();
  try {
    window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
  } catch {
    // Ignore outside browser environments
  }
}

async function performTokenRefresh(token, tokenRef, log) {
  try {
    const refreshed = await refreshToken(token);
    if (tokenRef) {
      tokenRef.current = refreshed;
    }
    return refreshed;
  } catch (err) {
    log(`Token refresh error: ${err.message || err}`);
    notifyAuthExpired();
    return null;
  } finally {
    inFlightRefresh = null;
  }
}

async function refreshAccessTokenSafely(token, tokenRef, log) {
  if (!inFlightRefresh) {
    inFlightRefresh = performTokenRefresh(token, tokenRef, log);
  }
  const refreshed = await inFlightRefresh;
  if (refreshed && tokenRef) {
    tokenRef.current = refreshed;
  }
  return refreshed;
}

function setRateLimitCooldown(seconds) {
  try {
    const expiryTimestamp = Date.now() + seconds * 1000;
    sessionStorage.setItem(RATE_LIMIT_EXPIRY_KEY, String(expiryTimestamp));
    window.dispatchEvent(new Event(RATE_LIMIT_EVENT));
  } catch {
    // Ignore outside browser environments
  }
}

function clearRateLimitCooldown() {
  try {
    if (sessionStorage.getItem(RATE_LIMIT_EXPIRY_KEY)) {
      sessionStorage.removeItem(RATE_LIMIT_EXPIRY_KEY);
      window.dispatchEvent(new Event(RATE_LIMIT_EVENT));
    }
  } catch {
    // Ignore outside browser environments
  }
}

async function extractErrorMessage(response) {
  try {
    if (typeof response.json === 'function') {
      const body = await response.json();
      if (body && body.error && body.error.message) {
        return body.error.message;
      }
      if (body && typeof body.error === 'string') {
        return body.error;
      }
    }
  } catch {
    // Response body may be empty or non-JSON
  }
  return response.statusText || `HTTP ${response.status}`;
}

async function handleRateLimitResponse(response, path, tokenRef, options, retryCount, log, cleanPath, method) {
  const retryHeader = response.headers && typeof response.headers.get === 'function'
    ? response.headers.get('Retry-After')
    : null;
  const parsedRetryAfter = parseInt(retryHeader, 10);
  const isHeaderHidden = Number.isNaN(parsedRetryAfter);
  const retryAfterSeconds = isHeaderHidden ? 6 : parsedRetryAfter;

  if (retryCount >= 4) {
    log('Rate limited repeatedly. Stopping request.');
    const cooldownSeconds = isHeaderHidden ? 120 : retryAfterSeconds;
    setRateLimitCooldown(cooldownSeconds);
    lastSpotifyError = { status: 429, method: method, path: cleanPath, message: 'Rate limit exceeded' };
    throw new Error('RATE_LIMIT_EXCEEDED');
  }

  const backoffSeconds = Math.pow(3, retryCount);
  setRateLimitCooldown(retryAfterSeconds + Math.ceil(backoffSeconds));

  const waitMs = (retryAfterSeconds + backoffSeconds) * 1000 + Math.random() * 1000;
  log(`[429 Rate Limit] Spotify returned 429. Waiting ${Math.round(waitMs)}ms before retry ${retryCount + 1}...`);
  await delay(waitMs);
  return spotifyFetch(path, tokenRef, options, retryCount + 1);
}

async function spotifyFetch(path, tokenRef, options = {}, retryCount = 0) {
  let token = (tokenRef && tokenRef.current) ? tokenRef.current : getStoredToken();
  const log = resolveLogger(tokenRef, options);

  if (!token) {
    return null;
  }

  if (token.expires_at - Date.now() < 60_000) {
    if (retryCount >= 1) {
      log('Proactive token refresh failed repeatedly. Stopping request.');
      notifyAuthExpired();
      return null;
    }
    log('Session expiring in < 60s. Proactively refreshing token...');
    token = await refreshAccessTokenSafely(token, tokenRef, log);
    if (!token) {
      return null;
    }
  }

  const method = options.method || 'GET';
  const fetchOptions = {
    method: method,
    headers: {
      Authorization: `Bearer ${token.access_token}`,
      ...options.headers,
    },
  };
  if (options.body) {
    fetchOptions.body = options.body;
  }

  const response = await fetch(`https://api.spotify.com/v1${path}`, fetchOptions);
  const cleanPath = path.split('?')[0];
  log(`[Spotify API] ${method} ${cleanPath} - Status: ${response.status} (Attempt ${retryCount + 1})`);

  if (response.status === 401) {
    if (retryCount >= 1) {
      log('Token rejected even after refresh. Clearing expired session.');
      lastSpotifyError = { status: 401, method: method, path: cleanPath, message: 'Session expired' };
      notifyAuthExpired();
      return null;
    }
    log('Session expired (401). Reactively refreshing token and retrying...');
    const refreshed = await refreshAccessTokenSafely(token, tokenRef, log);
    if (!refreshed) {
      return null;
    }
    return spotifyFetch(path, tokenRef, options, retryCount + 1);
  }

  if (response.status === 429) {
    return handleRateLimitResponse(response, path, tokenRef, options, retryCount, log, cleanPath, method);
  }

  if (!response.ok) {
    const errorMessage = await extractErrorMessage(response);
    lastSpotifyError = { status: response.status, method: method, path: cleanPath, message: errorMessage };
    log(`[Spotify API Error] ${method} ${cleanPath} (${response.status}): ${errorMessage}`);
    return null;
  }

  lastSpotifyError = null;
  if (retryCount > 0) {
    clearRateLimitCooldown();
  }

  if (response.status === 204) {
    return { success: true };
  }
  try {
    return await response.json();
  } catch {
    return { success: true };
  }
}

/**
 * Fetches the authenticated user's top artists for a given Spotify time range.
 *
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=20] - Maximum artists to request.
 * @param {string} [timeRange='medium_term'] - Spotify time range (`short_term`, `medium_term`, `long_term`).
 * @returns {Promise<Array<object>>}
 */
export async function getTopArtists(tokenRef, limit = 20, timeRange = 'medium_term') {
  const cacheKey = `top_artists_${limit}_${timeRange}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await spotifyFetch(`/me/top/artists?limit=${limit}&time_range=${timeRange}`, tokenRef);
  const items = (data && data.items) ? data.items : [];
  if (items.length > 0) {
    setCachedValue(cacheKey, items, 120_000);
  }
  return items;
}

/**
 * Searches Spotify's artist catalog (used by Custom Blend seed picker).
 *
 * @param {string} artistName - Search query string.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<Array<object>>}
 */
export async function searchArtist(artistName, tokenRef) {
  const cleanName = String(artistName || '').toLowerCase().trim();
  if (!cleanName) {
    return [];
  }

  const cacheKey = `search_artist_${cleanName}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await spotifyFetch(`/search?q=${encodeURIComponent(artistName)}&type=artist&limit=5`, tokenRef);
  const items = (data && data.artists && data.artists.items) ? data.artists.items : [];
  if (items.length > 0) {
    setCachedValue(cacheKey, items, 300_000);
  }
  return items;
}

/**
 * Fetches the authenticated user's top tracks, optionally scoped to a Spotify time range.
 *
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=50] - Maximum tracks to request.
 * @param {string|null} [timeRange=null] - Optional Spotify time range (`short_term`, `medium_term`, `long_term`).
 * @returns {Promise<Array<object>>}
 */
export async function getTopTracks(tokenRef, limit = 50, timeRange = null) {
  const cacheKey = timeRange ? `top_tracks_${limit}_${timeRange}` : `top_tracks_${limit}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const query = timeRange ? `limit=${limit}&time_range=${timeRange}` : `limit=${limit}`;
  const data = await spotifyFetch(`/me/top/tracks?${query}`, tokenRef);
  const items = (data && data.items) ? data.items : [];
  if (items.length > 0) {
    setCachedValue(cacheKey, items, 120_000);
  }
  return items;
}

/**
 * Fetches the authenticated user's recently played tracks.
 *
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=50] - Maximum recently played items to request.
 * @returns {Promise<Array<object>>}
 */
export async function getRecentlyPlayed(tokenRef, limit = 50) {
  const cacheKey = `recently_played_${limit}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await spotifyFetch(`/me/player/recently-played?limit=${limit}`, tokenRef);
  const rawItems = (data && data.items) ? data.items : [];
  const tracks = [];
  for (const historyEntry of rawItems) {
    if (historyEntry && historyEntry.track) {
      tracks.push(historyEntry.track);
    }
  }
  if (tracks.length > 0) {
    setCachedValue(cacheKey, tracks, 60_000);
  }
  return tracks;
}

/**
 * Fetches the authenticated user's saved library tracks across up to `maxPages` pages of 50.
 *
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [maxPages=4] - Maximum number of 50-track pages to fetch.
 * @returns {Promise<Array<object>>}
 */
export async function getSavedTracks(tokenRef, maxPages = 4) {
  const cacheKey = `saved_tracks_${maxPages}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const tracks = [];
  for (let offset = 0; offset < maxPages * 50; offset += 50) {
    const data = await spotifyFetch(`/me/tracks?limit=50&offset=${offset}`, tokenRef);
    if (!data || !data.items || data.items.length === 0) {
      break;
    }
    for (const savedItem of data.items) {
      if (savedItem && savedItem.track) {
        tracks.push(savedItem.track);
      }
    }
    if (data.items.length < 50) {
      break;
    }
    if (offset + 50 < maxPages * 50) {
      await delay(100);
    }
  }

  if (tracks.length > 0) {
    setCachedValue(cacheKey, tracks, 120_000);
  }
  return tracks;
}

/**
 * Searches Spotify tracks attributed to an artist (limit clamped to 10 for Spotify 2026 Personal Tier).
 *
 * @param {string} artistName - Exact artist display name.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=10] - Maximum tracks to request (1–10).
 * @returns {Promise<Array<object>>}
 */
export async function getArtistTracksViaSearch(artistName, tokenRef, limit = 10) {
  const safeLimit = Math.min(Math.max(1, limit), 10);
  const sanitizedName = String(artistName || '').replace(/"/g, '').trim();
  if (!sanitizedName) {
    return [];
  }

  const cacheKey = `artist_tracks_${sanitizedName.toLowerCase()}_${safeLimit}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const query = encodeURIComponent(`"${sanitizedName}"`);
  const data = await spotifyFetch(`/search?q=artist:${query}&type=track&limit=${safeLimit}`, tokenRef);
  const items = (data && data.tracks && data.tracks.items) ? data.tracks.items : [];
  if (items.length > 0) {
    setCachedValue(cacheKey, items, 300_000);
  }
  return items;
}

/**
 * Searches public Spotify playlists matching a query (clamped to 10, stripping null entries).
 *
 * @param {string} query - Search query string.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=8] - Maximum playlists to request (1–10).
 * @returns {Promise<Array<object>>}
 */
export async function searchPlaylists(query, tokenRef, limit = 8) {
  const safeLimit = Math.min(Math.max(1, limit), 10);
  const cleanQuery = String(query || '').trim();
  if (!cleanQuery) {
    return [];
  }

  const cacheKey = `search_playlists_${cleanQuery.toLowerCase()}_${safeLimit}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await spotifyFetch(
    `/search?q=${encodeURIComponent(cleanQuery)}&type=playlist&limit=${safeLimit}`,
    tokenRef
  );
  const rawItems = (data && data.playlists && data.playlists.items) ? data.playlists.items : [];
  const playlists = [];
  for (const playlist of rawItems) {
    if (playlist && playlist.id) {
      playlists.push(playlist);
    }
  }

  if (playlists.length > 0) {
    setCachedValue(cacheKey, playlists, 300_000);
  }
  return playlists;
}

/**
 * Fetches track items from a Spotify playlist via the 2026 `/playlists/{id}/items` endpoint.
 *
 * @param {string} playlistId - Spotify playlist ID.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @param {number} [limit=40] - Maximum playlist items to fetch (1–50).
 * @returns {Promise<Array<object>>} Valid track objects containing an ID and artist list.
 */
export async function getPlaylistItems(playlistId, tokenRef, limit = 40) {
  if (!playlistId) {
    return [];
  }

  const safeLimit = Math.min(Math.max(1, limit), 50);
  const cacheKey = `playlist_items_${playlistId}_${safeLimit}`;
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const encodedId = encodeURIComponent(playlistId);
  const data = await spotifyFetch(`/playlists/${encodedId}/items?limit=${safeLimit}`, tokenRef);
  const rawEntries = (data && data.items) ? data.items : [];

  const tracks = [];
  for (const entry of rawEntries) {
    const track = entry ? entry.item : null;
    if (track && track.id && Array.isArray(track.artists) && track.artists.length > 0) {
      tracks.push(track);
    }
  }

  if (tracks.length > 0) {
    setCachedValue(cacheKey, tracks, 300_000);
  }
  return tracks;
}

/**
 * Fetches the authenticated Spotify user's profile via `GET /me`.
 *
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<object|null>}
 */
export async function getCurrentUserProfile(tokenRef) {
  const cacheKey = 'current_user_profile';
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await spotifyFetch('/me', tokenRef);
  if (data && data.id) {
    setCachedValue(cacheKey, data, 600_000);
    setCachedValue('current_user_id', data.id, 86_400_000);
    return data;
  }
  return null;
}

/**
 * Fetches the authenticated Spotify user's ID via `GET /me`.
 *
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<string|undefined>}
 */
export async function getCurrentUserId(tokenRef) {
  const cacheKey = 'current_user_id';
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await spotifyFetch('/me', tokenRef);
  const userId = data ? data.id : undefined;
  if (userId) {
    setCachedValue(cacheKey, userId, 86_400_000);
  }
  return userId;
}

/**
 * Fetches up to 50 playlists owned or followed by the authenticated user.
 *
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<Array<object>>}
 */
export async function getUserPlaylists(tokenRef) {
  const cacheKey = 'user_playlists';
  const cached = getCachedValue(cacheKey);
  if (cached) {
    return cached;
  }

  const data = await spotifyFetch('/me/playlists?limit=50', tokenRef);
  const items = (data && data.items) ? data.items : [];
  if (items.length > 0) {
    setCachedValue(cacheKey, items, 30_000);
  }
  return items;
}

/**
 * Creates a new public playlist for the authenticated user via `POST /me/playlists`.
 *
 * @param {string} name - Playlist title.
 * @param {string} description - Playlist description.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<object|null>}
 */
export async function createPlaylist(name, description, tokenRef) {
  const log = resolveLogger(tokenRef);
  log(`[Spotify API] Creating playlist: "${name}"...`);

  const created = await spotifyFetch('/me/playlists', tokenRef, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: name,
      description: description,
      public: true,
    }),
  });

  if (created && created.id) {
    deleteCachedValue('user_playlists');
  }
  return created;
}

/**
 * Updates metadata (name, description, or visibility) for an existing playlist.
 *
 * @param {string} playlistId - Spotify playlist ID.
 * @param {{ name?: string, description?: string, isPublic?: boolean }} details - Fields to update.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<object|null>}
 */
export async function updatePlaylistDetails(playlistId, details, tokenRef) {
  const payload = {};
  if (details.name !== undefined) {
    payload.name = details.name;
  }
  if (details.description !== undefined) {
    payload.description = details.description;
  }
  if (details.isPublic !== undefined) {
    payload.public = details.isPublic;
  }

  return spotifyFetch(`/playlists/${encodeURIComponent(playlistId)}`, tokenRef, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
}

/**
 * Appends track URIs to a playlist via `POST /playlists/{id}/items`.
 *
 * @param {string} playlistId - Spotify playlist ID.
 * @param {Array<string>} trackUris - Spotify track URIs to append.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<object|null>}
 */
export async function addTracksToPlaylist(playlistId, trackUris, tokenRef) {
  const log = resolveLogger(tokenRef);
  log(`[Spotify API] Adding ${trackUris.length} items to playlist...`);

  return spotifyFetch(`/playlists/${encodeURIComponent(playlistId)}/items`, tokenRef, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris: trackUris }),
  });
}

/**
 * Replaces all items in a playlist via `PUT /playlists/{id}/items`.
 *
 * @param {string} playlistId - Spotify playlist ID.
 * @param {Array<string>} trackUris - Replacement Spotify track URIs.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<object|null>}
 */
export async function replacePlaylistTracks(playlistId, trackUris, tokenRef) {
  const log = resolveLogger(tokenRef);
  log(`[Spotify API] Replacing items in playlist: ${playlistId}...`);

  return spotifyFetch(`/playlists/${encodeURIComponent(playlistId)}/items`, tokenRef, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uris: trackUris }),
  });
}

const MAX_LIBRARY_BATCH_SIZE = 40;

function normalizeSpotifyUris(uris) {
  const cleaned = [];
  const seen = new Set();
  if (!Array.isArray(uris)) {
    return cleaned;
  }
  for (const uri of uris) {
    const trimmed = String(uri || '').trim();
    if (trimmed && !seen.has(trimmed)) {
      seen.add(trimmed);
      cleaned.push(trimmed);
    }
  }
  return cleaned;
}

function invalidateSavedTracksCache() {
  deleteCachedValue('saved_tracks_1');
  deleteCachedValue('saved_tracks_4');
}

/**
 * Checks whether the given Spotify URIs are saved in the authenticated user's library
 * via the Spotify 2026 `GET /me/library/contains` endpoint (batched in chunks of 40).
 *
 * @param {Array<string>} uris - Spotify track URIs (e.g. `spotify:track:<id>`).
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<Record<string, boolean>|null>} Map of URI to saved boolean, or null on failure.
 */
export async function checkLibraryContains(uris, tokenRef) {
  const normalized = normalizeSpotifyUris(uris);
  if (normalized.length === 0) {
    return {};
  }

  const membership = {};
  for (let startIndex = 0; startIndex < normalized.length; startIndex += MAX_LIBRARY_BATCH_SIZE) {
    const batch = normalized.slice(startIndex, startIndex + MAX_LIBRARY_BATCH_SIZE);
    const encodedUris = encodeURIComponent(batch.join(','));
    const data = await spotifyFetch(`/me/library/contains?uris=${encodedUris}`, tokenRef);
    if (!Array.isArray(data)) {
      return null;
    }
    for (let itemIndex = 0; itemIndex < batch.length; itemIndex += 1) {
      membership[batch[itemIndex]] = Boolean(data[itemIndex]);
    }
  }
  return membership;
}

/**
 * Saves one or more Spotify URIs to the authenticated user's library (Liked Songs)
 * via the Spotify 2026 `PUT /me/library` endpoint.
 *
 * @param {Array<string>} uris - Spotify track URIs to save.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<{ success: boolean }|null>}
 */
export async function saveTracksToLibrary(uris, tokenRef) {
  const normalized = normalizeSpotifyUris(uris);
  if (normalized.length === 0) {
    return { success: true };
  }

  const log = resolveLogger(tokenRef);
  log(`[Spotify API] Saving ${normalized.length} item(s) to Liked Songs...`);

  for (let startIndex = 0; startIndex < normalized.length; startIndex += MAX_LIBRARY_BATCH_SIZE) {
    const batch = normalized.slice(startIndex, startIndex + MAX_LIBRARY_BATCH_SIZE);
    const encodedUris = encodeURIComponent(batch.join(','));
    const result = await spotifyFetch(`/me/library?uris=${encodedUris}`, tokenRef, {
      method: 'PUT',
    });
    if (!result) {
      return null;
    }
  }

  invalidateSavedTracksCache();
  return { success: true };
}

/**
 * Removes one or more Spotify URIs from the authenticated user's library (Liked Songs)
 * via the Spotify 2026 `DELETE /me/library` endpoint.
 *
 * @param {Array<string>} uris - Spotify track URIs to remove.
 * @param {object} tokenRef - Mutable Spotify token ref or logging proxy.
 * @returns {Promise<{ success: boolean }|null>}
 */
export async function removeTracksFromLibrary(uris, tokenRef) {
  const normalized = normalizeSpotifyUris(uris);
  if (normalized.length === 0) {
    return { success: true };
  }

  const log = resolveLogger(tokenRef);
  log(`[Spotify API] Removing ${normalized.length} item(s) from Liked Songs...`);

  for (let startIndex = 0; startIndex < normalized.length; startIndex += MAX_LIBRARY_BATCH_SIZE) {
    const batch = normalized.slice(startIndex, startIndex + MAX_LIBRARY_BATCH_SIZE);
    const encodedUris = encodeURIComponent(batch.join(','));
    const result = await spotifyFetch(`/me/library?uris=${encodedUris}`, tokenRef, {
      method: 'DELETE',
    });
    if (!result) {
      return null;
    }
  }

  invalidateSavedTracksCache();
  return { success: true };
}
