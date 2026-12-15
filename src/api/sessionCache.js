const CACHE_PREFIX = 'spotify_cache_';
const DEFAULT_TTL_MS = 300_000;

/**
 * Reads a non-expired value from sessionStorage cache.
 *
 * @param {string} cacheKey - Unprefixed cache identifier.
 * @returns {*} Cached value, or null when missing or expired.
 */
export function getCachedValue(cacheKey) {
  try {
    const rawEntry = sessionStorage.getItem(CACHE_PREFIX + cacheKey);
    if (!rawEntry) {
      return null;
    }
    const parsedEntry = JSON.parse(rawEntry);
    const isExpired = Date.now() - parsedEntry.timestamp > parsedEntry.ttl;
    if (isExpired) {
      sessionStorage.removeItem(CACHE_PREFIX + cacheKey);
      return null;
    }
    return parsedEntry.data;
  } catch {
    return null;
  }
}

/**
 * Stores a value in sessionStorage cache with a time-to-live duration.
 *
 * @param {string} cacheKey - Unprefixed cache identifier.
 * @param {*} data - JSON-serializable payload to cache.
 * @param {number} [ttlMs=300000] - Entry lifetime in milliseconds.
 */
export function setCachedValue(cacheKey, data, ttlMs = DEFAULT_TTL_MS) {
  const record = {
    data: data,
    timestamp: Date.now(),
    ttl: ttlMs,
  };
  try {
    sessionStorage.setItem(CACHE_PREFIX + cacheKey, JSON.stringify(record));
  } catch {
    // Ignore storage quota or unavailability errors
  }
}

/**
 * Removes a single entry from sessionStorage cache.
 *
 * @param {string} cacheKey - Unprefixed cache identifier.
 */
export function deleteCachedValue(cacheKey) {
  try {
    sessionStorage.removeItem(CACHE_PREFIX + cacheKey);
  } catch {
    // Ignore storage unavailability
  }
}

/**
 * Clears all Spotify API cache entries from sessionStorage.
 */
export function clearAllCachedValues() {
  try {
    const keysToRemove = [];
    for (let index = 0; index < sessionStorage.length; index += 1) {
      const storageKey = sessionStorage.key(index);
      if (storageKey && storageKey.startsWith(CACHE_PREFIX)) {
        keysToRemove.push(storageKey);
      }
    }
    for (const storageKey of keysToRemove) {
      sessionStorage.removeItem(storageKey);
    }
  } catch {
    // Ignore storage unavailability
  }
}
