/**
 * Spotify-native co-listening discovery engine.
 * Finds artists that co-occur with seed artists in verified multi-artist Spotify
 * public playlists, with a track-collaboration fallback for niche artists.
 */

const MIN_DISTINCT_PLAYLIST_ARTISTS = 3;
const MAX_PLAYLISTS_TO_INSPECT = 6;
const TARGET_VERIFIED_PLAYLISTS = 2;
const COLLABORATOR_BASE_SCORE = 0.68;

/**
 * Normalizes an artist name for case-insensitive matching.
 *
 * @param {string} name - Raw artist name.
 * @returns {string} Trimmed lowercase artist name.
 */
function normalizeArtistName(name) {
  return String(name ?? '').trim().toLowerCase();
}

/**
 * Checks whether a Spotify track artist object corresponds to the given seed artist.
 *
 * @param {object} trackArtist - Artist object from a Spotify track.
 * @param {object} seedArtist - Seed artist object (`{ id?, name }`).
 * @returns {boolean} True if IDs match or normalized names match.
 */
export function artistMatchesSeed(trackArtist, seedArtist) {
  if (!trackArtist || !seedArtist) return false;
  if (seedArtist.id && trackArtist.id && trackArtist.id === seedArtist.id) {
    return true;
  }
  const seedName = normalizeArtistName(seedArtist.name);
  const candidateName = normalizeArtistName(trackArtist.name);
  return Boolean(seedName && candidateName && seedName === candidateName);
}

/**
 * Verifies that a playlist's tracks genuinely contain the seed artist and span
 * multiple distinct artists (filtering out false title matches and single-artist mixes).
 *
 * @param {Array<object>} tracks - Normalized track objects from a Spotify playlist.
 * @param {object} seedArtist - Seed artist (`{ id?, name }`).
 * @returns {boolean} True if the playlist is a valid multi-artist co-listening source.
 */
export function isVerifiedCoListeningPlaylist(tracks, seedArtist) {
  if (!Array.isArray(tracks) || tracks.length === 0) return false;

  let containsSeed = false;
  const distinctArtists = new Set();

  for (const track of tracks) {
    if (!Array.isArray(track?.artists)) continue;
    for (const artist of track.artists) {
      if (!artist?.name) continue;
      if (artistMatchesSeed(artist, seedArtist)) {
        containsSeed = true;
      }
      distinctArtists.add(artist.id || normalizeArtistName(artist.name));
    }
  }

  return containsSeed && distinctArtists.size >= MIN_DISTINCT_PLAYLIST_ARTISTS;
}

/**
 * Computes a bounded `(0.55, 1.0]` co-listening similarity score from frequency
 * and cross-playlist co-occurrence counts.
 *
 * @param {number} trackAppearances - Number of tracks by this artist in verified playlists.
 * @param {number} playlistAppearances - Number of distinct verified playlists containing this artist.
 * @returns {string} Fixed-precision numeric string compatible with `aggregateSimilarArtists`.
 */
function computeCoListeningScore(trackAppearances, playlistAppearances) {
  const weightedCount = trackAppearances + Math.max(0, playlistAppearances - 1) * 2;
  const score = Math.min(1, 0.56 + Math.log1p(weightedCount) * 0.16);
  return score.toFixed(4);
}

/**
 * Aggregates co-occurring artists and their tracks across verified playlists for one seed.
 *
 * @param {object} seedArtist - Seed artist (`{ id?, name }`).
 * @param {Array<Array<object>>} verifiedPlaylistTrackLists - Track arrays from verified playlists.
 * @param {number} [limit=15] - Maximum similar artists to return.
 * @returns {{ similarArtists: Array<{name: string, match: string, id?: string}>, directTracks: Array<object> }}
 */
export function extractCoArtistsFromPlaylists(seedArtist, verifiedPlaylistTrackLists, limit = 15) {
  const tally = new Map();
  const directTrackMap = new Map();

  for (const tracks of verifiedPlaylistTrackLists) {
    const seenInThisPlaylist = new Set();

    for (const track of tracks) {
      if (!Array.isArray(track?.artists)) continue;
      const trackIncludesSeed = track.artists.some(a => artistMatchesSeed(a, seedArtist));

      for (const artist of track.artists) {
        if (!artist?.name || artistMatchesSeed(artist, seedArtist)) continue;
        const key = artist.id || normalizeArtistName(artist.name);
        const existing = tally.get(key) ?? {
          name: artist.name,
          id: artist.id || undefined,
          trackCount: 0,
          playlistCount: 0,
        };
        existing.trackCount += 1;
        if (!seenInThisPlaylist.has(key)) {
          existing.playlistCount += 1;
          seenInThisPlaylist.add(key);
        }
        tally.set(key, existing);

        if (!trackIncludesSeed && track.id && !directTrackMap.has(track.id)) {
          directTrackMap.set(track.id, track);
        }
      }
    }
  }

  const similarArtists = [...tally.values()]
    .map(entry => ({
      name: entry.name,
      id: entry.id,
      match: computeCoListeningScore(entry.trackCount, entry.playlistCount),
    }))
    .sort((a, b) => parseFloat(b.match) - parseFloat(a.match))
    .slice(0, limit);

  return { similarArtists, directTracks: [...directTrackMap.values()] };
}

/**
 * Extracts collaborating/co-featured artists from a seed artist's own tracks
 * as a fallback when no verified multi-artist playlists exist.
 *
 * @param {object} seedArtist - Seed artist (`{ id?, name }`).
 * @param {Array<object>} tracks - Tracks returned for the seed artist.
 * @param {number} [limit=10] - Maximum collaborator artists to return.
 * @returns {Array<{name: string, match: string, id?: string}>}
 */
export function extractCollaboratorsFromTracks(seedArtist, tracks, limit = 10) {
  if (!Array.isArray(tracks) || tracks.length === 0) return [];

  const collaborators = new Map();
  for (const track of tracks) {
    if (!Array.isArray(track?.artists)) continue;
    const hasSeed = track.artists.some(a => artistMatchesSeed(a, seedArtist));
    if (!hasSeed) continue;

    for (const artist of track.artists) {
      if (!artist?.name || artistMatchesSeed(artist, seedArtist)) continue;
      const key = artist.id || normalizeArtistName(artist.name);
      if (!collaborators.has(key)) {
        collaborators.set(key, {
          name: artist.name,
          id: artist.id || undefined,
          match: COLLABORATOR_BASE_SCORE.toFixed(4),
        });
      }
    }
  }

  return [...collaborators.values()].slice(0, limit);
}

/**
 * Discovers co-listening artists for a single Spotify seed artist using verified
 * public playlist co-occurrence, falling back to track collaborations if needed.
 *
 * @param {object} seedArtist - Seed artist (`{ id?, name }`).
 * @param {object} deps - Injected API and timing dependencies.
 * @param {Function} deps.searchPlaylists - `(query, limit) => Promise<Playlist[]>`
 * @param {Function} deps.getPlaylistItems - `(playlistId, limit) => Promise<Track[]>`
 * @param {Function} deps.getArtistTracksViaSearch - `(artistName, limit) => Promise<Track[]>`
 * @param {Function} [deps.delay] - `(ms) => Promise<void>`
 * @param {object} [options] - Tuning and cancellation controls.
 * @param {Function} [options.shouldAbort] - Returns true if the caller cancelled the run.
 * @param {number} [options.maxPlaylistsToInspect=6] - Max search hits to inspect per seed.
 * @param {number} [options.targetVerifiedPlaylists=2] - Stop early once this many playlists verify.
 * @returns {Promise<{ similarArtists: Array<object>, directTracks: Array<object>, source: string }>}
 */
export async function findSpotifyCoListeningArtists(seedArtist, deps, options = {}) {
  const {
    searchPlaylists,
    getPlaylistItems,
    getArtistTracksViaSearch,
    delay = (ms) => new Promise(r => setTimeout(r, ms)),
  } = deps;
  const {
    shouldAbort = () => false,
    maxPlaylistsToInspect = MAX_PLAYLISTS_TO_INSPECT,
    targetVerifiedPlaylists = TARGET_VERIFIED_PLAYLISTS,
  } = options;

  const playlists = await searchPlaylists(seedArtist.name, maxPlaylistsToInspect);
  if (shouldAbort()) return { similarArtists: [], directTracks: [], source: 'aborted' };

  const verifiedTrackLists = [];
  for (const playlist of (playlists ?? []).slice(0, maxPlaylistsToInspect)) {
    if (shouldAbort() || verifiedTrackLists.length >= targetVerifiedPlaylists) break;
    const tracks = await getPlaylistItems(playlist.id, 40);
    if (shouldAbort()) return { similarArtists: [], directTracks: [], source: 'aborted' };
    if (isVerifiedCoListeningPlaylist(tracks, seedArtist)) {
      verifiedTrackLists.push(tracks);
    }
    await delay(120);
  }

  if (verifiedTrackLists.length > 0) {
    const extracted = extractCoArtistsFromPlaylists(seedArtist, verifiedTrackLists);
    if (extracted.similarArtists.length > 0) {
      return { ...extracted, source: 'spotify_playlists' };
    }
  }

  if (typeof getArtistTracksViaSearch === 'function') {
    const seedTracks = await getArtistTracksViaSearch(seedArtist.name, 10);
    if (shouldAbort()) return { similarArtists: [], directTracks: [], source: 'aborted' };
    const collaborators = extractCollaboratorsFromTracks(seedArtist, seedTracks);
    if (collaborators.length > 0) {
      return { similarArtists: collaborators, directTracks: [], source: 'spotify_collaborations' };
    }
  }

  return { similarArtists: [], directTracks: [], source: 'none' };
}
