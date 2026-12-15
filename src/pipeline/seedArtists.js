/**
 * Seed artist selection, time-range progression, and listening-history recovery helpers.
 */

const TIME_RANGE_ORDER = ['medium_term', 'long_term', 'short_term'];

const TIME_RANGE_LABELS = {
  medium_term: 'Medium Term',
  long_term: 'Long Term',
  short_term: 'Short Term',
};

/**
 * Returns the next untried Spotify time range, or null if all ranges were tried.
 *
 * @param {Set<string>} triedRanges - Time ranges already attempted in this run.
 * @returns {string|null}
 */
export function getNextTimeRange(triedRanges) {
  for (const range of TIME_RANGE_ORDER) {
    if (!triedRanges.has(range)) {
      return range;
    }
  }
  return null;
}

/**
 * Formats a Spotify time-range key into a human-readable label.
 *
 * @param {string} timeRange - Spotify time range identifier.
 * @returns {string}
 */
export function formatTimeRangeLabel(timeRange) {
  return TIME_RANGE_LABELS[timeRange] ?? timeRange;
}

/**
 * Selects up to `maxCount` random elements using an unbiased Fisher-Yates shuffle.
 *
 * @param {Array<object>} items - Full list of candidate seed artists.
 * @param {number} [maxCount=5] - Maximum items to select.
 * @returns {Array<object>}
 */
export function selectRandomSeeds(items, maxCount = 5) {
  const copy = [...items];
  for (let index = copy.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    const temp = copy[index];
    copy[index] = copy[swapIndex];
    copy[swapIndex] = temp;
  }
  return copy.slice(0, maxCount);
}

/**
 * Extracts unique artist stubs from multiple listening-history track arrays.
 *
 * @param {Array<Array<object>>} trackLists - Arrays of Spotify track objects.
 * @returns {Array<{ id: string, name: string }>}
 */
export function extractArtistsFromTracks(trackLists) {
  const uniqueArtists = new Map();

  for (const trackList of trackLists) {
    if (!Array.isArray(trackList)) {
      continue;
    }
    for (const track of trackList) {
      if (!track || !Array.isArray(track.artists)) {
        continue;
      }
      for (const artist of track.artists) {
        if (artist && artist.name && !uniqueArtists.has(artist.name)) {
          uniqueArtists.set(artist.name, {
            id: artist.id || '',
            name: artist.name,
          });
        }
      }
    }
  }

  return [...uniqueArtists.values()];
}

/**
 * Extracts fulfilled array values from `Promise.allSettled` results.
 *
 * @param {Array<PromiseSettledResult<Array<object>>>} settledResults
 * @returns {Array<Array<object>>}
 */
export function unwrapSettledArrays(settledResults) {
  const arrays = [];
  for (const result of settledResults) {
    if (result.status === 'fulfilled' && Array.isArray(result.value)) {
      arrays.push(result.value);
    } else {
      arrays.push([]);
    }
  }
  return arrays;
}
