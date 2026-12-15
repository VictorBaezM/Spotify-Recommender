/**
 * Spotify-native co-listening discovery engine.
 * Finds artists that co-occur with seed artists in verified multi-artist Spotify
 * public playlists, with a track-collaboration fallback for niche artists.
 */

const MIN_DISTINCT_PLAYLIST_ARTISTS = 3;
const MAX_PLAYLISTS_TO_INSPECT = 6;
const TARGET_VERIFIED_PLAYLISTS = 2;
const COLLABORATOR_BASE_SCORE = 0.68;

function defaultDelay(milliseconds) {
  return new Promise(function waitTimeout(resolve) {
    setTimeout(resolve, milliseconds);
  });
}

function neverAbort() {
  return false;
}

function normalizeArtistName(name) {
  return String(name ?? '').trim().toLowerCase();
}

function compareSimilarByMatchDesc(firstArtist, secondArtist) {
  return parseFloat(secondArtist.match) - parseFloat(firstArtist.match);
}

function trackIncludesSeedArtist(track, seedArtist) {
  if (!track || !Array.isArray(track.artists)) {
    return false;
  }
  for (const trackArtist of track.artists) {
    if (artistMatchesSeed(trackArtist, seedArtist)) {
      return true;
    }
  }
  return false;
}

/**
 * Checks whether a Spotify track artist object corresponds to the given seed artist.
 *
 * @param {object} trackArtist - Artist object from a Spotify track.
 * @param {object} seedArtist - Seed artist object (`{ id?, name }`).
 * @returns {boolean} True if IDs match or normalized names match.
 */
export function artistMatchesSeed(trackArtist, seedArtist) {
  if (!trackArtist || !seedArtist) {
    return false;
  }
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
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return false;
  }

  let containsSeed = false;
  const distinctArtists = new Set();

  for (const track of tracks) {
    if (!track || !Array.isArray(track.artists)) {
      continue;
    }
    for (const artist of track.artists) {
      if (!artist || !artist.name) {
        continue;
      }
      if (artistMatchesSeed(artist, seedArtist)) {
        containsSeed = true;
      }
      distinctArtists.add(artist.id || normalizeArtistName(artist.name));
    }
  }

  return containsSeed && distinctArtists.size >= MIN_DISTINCT_PLAYLIST_ARTISTS;
}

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
      if (!track || !Array.isArray(track.artists)) {
        continue;
      }
      const trackIncludesSeed = trackIncludesSeedArtist(track, seedArtist);

      for (const artist of track.artists) {
        if (!artist || !artist.name || artistMatchesSeed(artist, seedArtist)) {
          continue;
        }

        const artistKey = artist.id || normalizeArtistName(artist.name);
        const existing = tally.get(artistKey) ?? {
          name: artist.name,
          id: artist.id || undefined,
          trackCount: 0,
          playlistCount: 0,
        };
        existing.trackCount += 1;
        if (!seenInThisPlaylist.has(artistKey)) {
          existing.playlistCount += 1;
          seenInThisPlaylist.add(artistKey);
        }
        tally.set(artistKey, existing);

        if (!trackIncludesSeed && track.id && !directTrackMap.has(track.id)) {
          directTrackMap.set(track.id, track);
        }
      }
    }
  }

  const similarArtists = [];
  for (const entry of tally.values()) {
    similarArtists.push({
      name: entry.name,
      id: entry.id,
      match: computeCoListeningScore(entry.trackCount, entry.playlistCount),
    });
  }

  similarArtists.sort(compareSimilarByMatchDesc);
  return {
    similarArtists: similarArtists.slice(0, limit),
    directTracks: [...directTrackMap.values()],
  };
}

/**
 * Extracts collaborating or co-featured artists from a seed artist's tracks
 * when no verified multi-artist playlists are available.
 *
 * @param {object} seedArtist - Seed artist (`{ id?, name }`).
 * @param {Array<object>} tracks - Tracks returned for the seed artist.
 * @param {number} [limit=10] - Maximum collaborator artists to return.
 * @returns {Array<{name: string, match: string, id?: string}>}
 */
export function extractCollaboratorsFromTracks(seedArtist, tracks, limit = 10) {
  if (!Array.isArray(tracks) || tracks.length === 0) {
    return [];
  }

  const collaborators = new Map();
  for (const track of tracks) {
    if (!trackIncludesSeedArtist(track, seedArtist)) {
      continue;
    }

    for (const artist of track.artists) {
      if (!artist || !artist.name || artistMatchesSeed(artist, seedArtist)) {
        continue;
      }
      const artistKey = artist.id || normalizeArtistName(artist.name);
      if (!collaborators.has(artistKey)) {
        collaborators.set(artistKey, {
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
 * @param {object} [options] - Tuning and cancellation controls.
 * @returns {Promise<{ similarArtists: Array<object>, directTracks: Array<object>, source: string }>}
 */
export async function findSpotifyCoListeningArtists(seedArtist, deps, options = {}) {
  const searchPlaylistsFn = deps.searchPlaylists;
  const getPlaylistItemsFn = deps.getPlaylistItems;
  const getArtistTracksFn = deps.getArtistTracksViaSearch;
  const waitMs = deps.delay || defaultDelay;

  const shouldAbort = options.shouldAbort || neverAbort;
  const maxPlaylists = options.maxPlaylistsToInspect || MAX_PLAYLISTS_TO_INSPECT;
  const targetVerified = options.targetVerifiedPlaylists || TARGET_VERIFIED_PLAYLISTS;

  const playlists = await searchPlaylistsFn(seedArtist.name, maxPlaylists);
  if (shouldAbort()) {
    return { similarArtists: [], directTracks: [], source: 'aborted' };
  }

  const verifiedTrackLists = [];
  const candidatesToCheck = (playlists || []).slice(0, maxPlaylists);
  for (const playlist of candidatesToCheck) {
    if (shouldAbort() || verifiedTrackLists.length >= targetVerified) {
      break;
    }
    const tracks = await getPlaylistItemsFn(playlist.id, 40);
    if (shouldAbort()) {
      return { similarArtists: [], directTracks: [], source: 'aborted' };
    }
    if (isVerifiedCoListeningPlaylist(tracks, seedArtist)) {
      verifiedTrackLists.push(tracks);
    }
    await waitMs(120);
  }

  if (verifiedTrackLists.length > 0) {
    const extracted = extractCoArtistsFromPlaylists(seedArtist, verifiedTrackLists);
    if (extracted.similarArtists.length > 0) {
      return {
        similarArtists: extracted.similarArtists,
        directTracks: extracted.directTracks,
        source: 'spotify_playlists',
      };
    }
  }

  if (typeof getArtistTracksFn === 'function') {
    const seedTracks = await getArtistTracksFn(seedArtist.name, 10);
    if (shouldAbort()) {
      return { similarArtists: [], directTracks: [], source: 'aborted' };
    }
    const collaborators = extractCollaboratorsFromTracks(seedArtist, seedTracks);
    if (collaborators.length > 0) {
      return {
        similarArtists: collaborators,
        directTracks: [],
        source: 'spotify_collaborations',
      };
    }
  }

  return { similarArtists: [], directTracks: [], source: 'none' };
}
