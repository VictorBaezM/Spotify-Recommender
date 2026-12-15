/**
 * Aggregates similar/co-listening artists across all seed artists, excluding seeds,
 * deduplicating by normalized name (preserving highest similarity score and optional
 * Spotify artist ID), filtering scores > 0.5, and returning the top 40 candidates.
 *
 * @param {Array<string>} topArtistNames - Seed artist names to exclude from candidates.
 * @param {Map<string, Array<{name: string, match: string|number, id?: string}>>} similarResultsMap
 * @returns {Array<{name: string, score: number, id?: string}>}
 */
export function aggregateSimilarArtists(topArtistNames, similarResultsMap) {
  const merged = new Map(); // normalizedName → { name, score, id? }
  const topNamesNorm = new Set(topArtistNames.map(n => n.toLowerCase()));

  for (const [, similar] of similarResultsMap) {
    for (const s of similar) {
      if (!s?.name) continue;
      const key = s.name.toLowerCase();
      if (topNamesNorm.has(key)) continue; // Skip artists user already knows
      const score = parseFloat(s.match);
      if (Number.isNaN(score)) continue;
      const prev = merged.get(key);
      if (!prev || prev.score < score) {
        const entry = { name: s.name, score };
        if (s.id || prev?.id) {
          entry.id = s.id || prev.id;
        }
        merged.set(key, entry);
      } else if (!prev.id && s.id) {
        prev.id = s.id;
      }
    }
  }

  return [...merged.values()]
    .filter(a => a.score > 0.5)
    .sort((a, b) => b.score - a.score)
    .slice(0, 40);
}
