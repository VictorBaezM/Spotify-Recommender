function compareTracksByScoreDesc(firstTrack, secondTrack) {
  return (secondTrack._score ?? 0) - (firstTrack._score ?? 0);
}

/**
 * Computes a bounded `[0, 1]` recommendation score from the artist's co-listening similarity.
 *
 * @param {object} _track - Candidate Spotify track object.
 * @param {number} artistSimilarity - Raw similarity score in `[0, 1]`.
 * @returns {number} Bounded track recommendation score.
 */
export function scoreTrack(_track, artistSimilarity) {
  return Math.max(0, Math.min(1, artistSimilarity));
}

/**
 * Returns the highest-scoring candidate tracks up to `limit`, without mutating the input array.
 *
 * @param {Array<object>} candidateTracks - Scored candidate tracks.
 * @param {number} [limit=25] - Maximum number of recommendations to return.
 * @returns {Array<object>}
 */
export function rankTracks(candidateTracks, limit = 25) {
  const sorted = [...candidateTracks];
  sorted.sort(compareTracksByScoreDesc);
  return sorted.slice(0, limit);
}
