/**
 * Builds a Set of Spotify track IDs representing the user's known listening history.
 *
 * @param {Array<object>} topTracks - User's top Spotify tracks.
 * @param {Array<object>} recentTracks - User's recently played tracks.
 * @param {Array<object>} savedTracks - User's saved library tracks.
 * @returns {Set<string>} Set of heard Spotify track IDs.
 */
export function buildExclusionSet(topTracks, recentTracks, savedTracks) {
  const heardTrackIds = new Set();
  const trackLists = [topTracks, recentTracks, savedTracks];

  for (const trackList of trackLists) {
    if (!Array.isArray(trackList)) {
      continue;
    }
    for (const track of trackList) {
      if (track && track.id) {
        heardTrackIds.add(track.id);
      }
    }
  }

  return heardTrackIds;
}

/**
 * Filters out tracks that lack a valid ID or already exist in the user's exclusion set.
 *
 * @param {Array<object>} candidateTracks - Candidate tracks to filter.
 * @param {Set<string>} exclusionSet - Set of already-heard track IDs.
 * @returns {Array<object>} Unheard candidate tracks.
 */
export function filterCandidateTracks(candidateTracks, exclusionSet) {
  const unheardTracks = [];

  for (const track of candidateTracks) {
    if (track && track.id && !exclusionSet.has(track.id)) {
      unheardTracks.push(track);
    }
  }

  return unheardTracks;
}
