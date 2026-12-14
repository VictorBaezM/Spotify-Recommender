export function scoreTrack(track, artistSimilarity) {
  if (typeof track?.popularity === 'number') {
    const pop = track.popularity / 100;
    return (artistSimilarity * 0.7) + (pop * 0.3);
  }
  // Spotify 2026 Personal Tier omits popularity fields; preserve authentic similarity score
  return Math.max(0, Math.min(1, artistSimilarity));
}

export function rankTracks(candidateTracks, limit = 25) {
  return [...candidateTracks]
    .sort((a, b) => (b._score ?? 0) - (a._score ?? 0))
    .slice(0, limit);
}
