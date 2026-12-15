import { LASTFM_API_KEY } from '../config';

let lastLastfmError = null;

/**
 * Returns the most recent Last.fm API error metadata, or null if the last call succeeded.
 *
 * @returns {{ status: number, code: number|null, message: string, isProRequired: boolean } | null}
 */
export function getLastLastfmError() {
  return lastLastfmError;
}

/**
 * Resets the tracked Last.fm error state.
 */
export function clearLastLastfmError() {
  lastLastfmError = null;
}

async function parseJsonSafe(res) {
  try {
    if (typeof res?.json === 'function') {
      return await res.json();
    }
  } catch {
    // Non-JSON or empty response body
  }
  return null;
}

async function lastfmFetch(params) {
  const url = new URL('https://ws.audioscrobbler.com/2.0/');
  Object.entries({ ...params, api_key: LASTFM_API_KEY, format: 'json' })
    .forEach(([k, v]) => url.searchParams.set(k, v));

  const res = await fetch(url);
  const data = await parseJsonSafe(res);

  if (!res.ok || data?.error) {
    const code = typeof data?.error === 'number' ? data.error : null;
    const message = data?.message || res.statusText || `HTTP ${res.status}`;
    const isProRequired = res.status === 403 && (code === 33 || /pro required/i.test(message));
    lastLastfmError = { status: res.status, code, message, isProRequired };
    return null;
  }

  lastLastfmError = null;
  return data;
}

/**
 * Optional fallback: fetches similar artists from Last.fm (requires Last.fm Pro API key as of 2026).
 *
 * @param {string} artistName - Artist name to query.
 * @param {number} [limit=15] - Maximum similar artists to request.
 * @returns {Promise<Array<{ name: string, match: string }>>}
 */
export async function getSimilarArtists(artistName, limit = 15) {
  const data = await lastfmFetch({ method: 'artist.getSimilar', artist: artistName, limit });
  return data?.similarartists?.artist ?? [];
}
