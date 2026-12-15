const MIN_SIMILARITY_THRESHOLD = 0.5;
const MAX_AGGREGATED_CANDIDATES = 40;

function compareCandidatesByScoreDesc(firstCandidate, secondCandidate) {
  return secondCandidate.score - firstCandidate.score;
}

/**
 * Aggregates co-listening artists across all seed artists, excluding seeds,
 * deduplicating by normalized name (preserving highest score and Spotify artist ID),
 * filtering scores > 0.5, and returning up to 40 top candidates.
 *
 * @param {Array<string>} seedArtistNames - Seed artist names to exclude from candidates.
 * @param {Map<string, Array<{name: string, match: string|number, id?: string}>>} similarResultsMap
 * @returns {Array<{name: string, score: number, id?: string}>}
 */
export function aggregateSimilarArtists(seedArtistNames, similarResultsMap) {
  const merged = new Map();
  const normalizedSeeds = new Set();

  for (const seedName of seedArtistNames) {
    normalizedSeeds.add(String(seedName).toLowerCase());
  }

  for (const similarList of similarResultsMap.values()) {
    for (const candidate of similarList) {
      if (!candidate || !candidate.name) {
        continue;
      }
      const key = candidate.name.toLowerCase();
      if (normalizedSeeds.has(key)) {
        continue;
      }

      const score = parseFloat(candidate.match);
      if (Number.isNaN(score)) {
        continue;
      }

      const existing = merged.get(key);
      if (!existing || existing.score < score) {
        const entry = { name: candidate.name, score: score };
        if (candidate.id || (existing && existing.id)) {
          entry.id = candidate.id || existing.id;
        }
        merged.set(key, entry);
      } else if (!existing.id && candidate.id) {
        existing.id = candidate.id;
      }
    }
  }

  const qualified = [];
  for (const candidate of merged.values()) {
    if (candidate.score > MIN_SIMILARITY_THRESHOLD) {
      qualified.push(candidate);
    }
  }

  qualified.sort(compareCandidatesByScoreDesc);
  return qualified.slice(0, MAX_AGGREGATED_CANDIDATES);
}
