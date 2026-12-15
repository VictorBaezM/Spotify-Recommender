import { artistMatchesSeed } from './coListening';

const MAX_TRACKS_PER_ARTIST = 10;
const MIN_DIRECT_TRACKS_BEFORE_SEARCH = 5;

/**
 * Checks whether a candidate track belongs to the expected Spotify artist.
 *
 * @param {object} track - Spotify track object.
 * @param {object} targetArtist - Expected Spotify artist (`{ id?, name }`).
 * @returns {boolean}
 */
export function trackBelongsToArtist(track, targetArtist) {
  if (!track || !Array.isArray(track.artists) || track.artists.length === 0) {
    return false;
  }
  for (const trackArtist of track.artists) {
    if (artistMatchesSeed(trackArtist, targetArtist)) {
      return true;
    }
  }
  return false;
}

/**
 * Indexes verified playlist tracks by each artist's Spotify ID and normalized name.
 *
 * @param {Map<string, Array<object>>} indexMap - Accumulator map to update in place.
 * @param {Array<object>} tracks - Tracks collected from verified playlists.
 */
export function indexDirectTracksByArtist(indexMap, tracks) {
  for (const track of tracks) {
    if (!track || !track.id || !Array.isArray(track.artists)) {
      continue;
    }
    for (const artist of track.artists) {
      const artistKey = artist.id || (artist.name ? artist.name.toLowerCase() : '');
      if (!artistKey) {
        continue;
      }
      const bucket = indexMap.get(artistKey) ?? [];
      let alreadyIncluded = false;
      for (const existing of bucket) {
        if (existing.id === track.id) {
          alreadyIncluded = true;
          break;
        }
      }
      if (!alreadyIncluded) {
        bucket.push(track);
        indexMap.set(artistKey, bucket);
      }
    }
  }
}

function getDirectTracksForArtist(directTracksByArtistKey, artist) {
  if (artist.id && directTracksByArtistKey.has(artist.id)) {
    return directTracksByArtistKey.get(artist.id);
  }
  const lowerName = artist.name ? artist.name.toLowerCase() : '';
  if (lowerName && directTracksByArtistKey.has(lowerName)) {
    return directTracksByArtistKey.get(lowerName);
  }
  return [];
}

function filterTracksByArtist(rawTracks, artist) {
  const verified = [];
  for (const track of rawTracks) {
    if (trackBelongsToArtist(track, artist)) {
      verified.push(track);
    }
  }
  return verified.length > 0 ? verified : rawTracks;
}

/**
 * Collects deduplicated candidate tracks for the top co-listening artists,
 * combining verified playlist tracks with Spotify track search results.
 *
 * @param {Array<{ id?: string, name: string, score: number }>} artists - Candidate artists.
 * @param {Map<string, Array<object>>} directTracksByArtistKey - Tracks already collected from playlists.
 * @param {object} deps - Injected dependencies (`getArtistTracksViaSearch`, `delay`).
 * @param {object} callbacks - Progress, logging, and abort hooks.
 * @returns {Promise<Array<object>>} Deduplicated candidate tracks annotated with `_artistSimilarity`.
 */
export async function collectCandidateTracks(artists, directTracksByArtistKey, deps, callbacks) {
  const candidateTrackMap = new Map();
  const maxToFetch = Math.min(artists.length, 5);
  callbacks.log(`Step 2: Gathering tracks for ${maxToFetch} co-listening Spotify artists...`);

  for (let index = 0; index < maxToFetch; index += 1) {
    if (callbacks.shouldAbort()) {
      return [];
    }
    const progressPercent = Math.round((index / maxToFetch) * 100);
    callbacks.onProgress(progressPercent);

    const artist = artists[index];
    const directTracks = getDirectTracksForArtist(directTracksByArtistKey, artist);
    let searchedTracks = [];

    if (directTracks.length < MIN_DIRECT_TRACKS_BEFORE_SEARCH) {
      callbacks.log(`Step 2: Fetching tracks for "${artist.name}" ${index + 1}/${maxToFetch} (${progressPercent}%)`);
      try {
        const rawTracks = await deps.getArtistTracksViaSearch(artist.name, MAX_TRACKS_PER_ARTIST);
        if (callbacks.shouldAbort()) {
          return [];
        }
        if (Array.isArray(rawTracks) && rawTracks.length > 0) {
          searchedTracks = filterTracksByArtist(rawTracks, artist);
        }
      } catch (err) {
        callbacks.log(`Step 2 Error fetching tracks for "${artist.name}": ${err.message || err}`);
        if (err.message === 'RATE_LIMIT_EXCEEDED') {
          throw err;
        }
      }
      await deps.delay(400);
    }

    const combined = [...directTracks, ...searchedTracks].slice(0, MAX_TRACKS_PER_ARTIST);
    if (combined.length > 0) {
      callbacks.log(`Step 2 Match: Collected ${combined.length} tracks for "${artist.name}".`);
      for (const track of combined) {
        if (!track || !track.id) {
          continue;
        }
        const existing = candidateTrackMap.get(track.id);
        if (!existing || artist.score > existing._artistSimilarity) {
          candidateTrackMap.set(track.id, {
            ...track,
            _artistSimilarity: artist.score,
          });
        }
      }
    } else {
      callbacks.log(`Step 2 Match Failed: No tracks returned for artist "${artist.name}".`);
    }
  }

  return [...candidateTrackMap.values()];
}
