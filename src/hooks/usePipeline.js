import { useRef, useState, useCallback } from 'react';
import {
  getTopArtists,
  searchArtist,
  searchPlaylists,
  getPlaylistItems,
  getArtistTracksViaSearch,
  getTopTracks,
  getRecentlyPlayed,
  getSavedTracks,
  getTracksDetails,
  getLastSpotifyError,
  clearLastSpotifyError,
} from '../api/spotify';
import { getSimilarArtists, getLastLastfmError, clearLastLastfmError } from '../api/lastfm';
import { findSpotifyCoListeningArtists } from '../pipeline/coListening';
import { aggregateSimilarArtists } from '../pipeline/aggregate';
import { isAcceptableMatch, artistMatchScore } from '../pipeline/fuzzyMatch';
import { buildExclusionSet, filterCandidateTracks } from '../pipeline/filter';
import { scoreTrack, rankTracks } from '../pipeline/rank';
import { LASTFM_API_KEY } from '../config';

const delay = ms => new Promise(r => setTimeout(r, ms));

export const PIPELINE_STEPS = [
  'Fetching your top artists',
  'Discovering co-listening artists on Spotify',
  'Resolving artists on Spotify',
  'Fetching candidate tracks',
  'Building your listening history',
  'Filtering heard tracks',
  'Ranking recommendations',
];

function getNextTimeRange(tried) {
  const order = ['medium_term', 'long_term', 'short_term'];
  for (const range of order) {
    if (!tried.has(range)) {
      return range;
    }
  }
  return null;
}

function formatRangeName(range) {
  const names = {
    medium_term: 'Medium Term',
    long_term: 'Long Term',
    short_term: 'Short Term',
  };
  return names[range] ?? range;
}

function shuffleFisherYates(list) {
  const copy = [...list];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function trackBelongsToArtist(track, resolvedArtist) {
  if (!track?.artists?.length) return false;
  return track.artists.some(
    a =>
      (resolvedArtist.id && a.id === resolvedArtist.id) ||
      artistMatchScore(resolvedArtist.name, a.name) >= 0.8
  );
}

export function usePipeline(tokenRef) {
  const [step, setStep] = useState(-1);        // Current pipeline step index
  const [progress, setProgress] = useState(0); // 0–100 within current step
  const [recommendations, setRecommendations] = useState([]);
  const [seedArtists, setSeedArtists] = useState([]);
  const [error, setError] = useState(null);    // { message, recoverable, fallback }
  const [warnings, setWarnings] = useState([]); // Non-fatal degradation notices
  const [logs, setLogs] = useState([]);        // Real-time scrolling diagnostics
  const abortRef = useRef(false);
  const runIdRef = useRef(0);

  const addWarning = useCallback((msg) => {
    setWarnings(w => (w.includes(msg) ? w : [...w, msg]));
  }, []);

  const addLog = useCallback((msg) => {
    const time = new Date().toLocaleTimeString();
    setLogs(prev => [...prev, `[${time}] ${msg}`]);
    console.log(`[${time}] ${msg}`);
  }, []);

  const run = useCallback(async (initialTimeRange = 'medium_term', customArtists = null) => {
    runIdRef.current += 1;
    const currentRunId = runIdRef.current;

    abortRef.current = false;
    setError(null);
    setWarnings([]);
    setRecommendations([]);
    setSeedArtists([]);
    setLogs([]);
    setStep(0);
    setProgress(0);

    // Non-mutating proxy around tokenRef so spotifyFetch gets logging and keeps tokenRef.current synced
    const apiTokenContext = {
      get current() {
        return tokenRef.current;
      },
      set current(nextToken) {
        tokenRef.current = nextToken;
      },
      onLog: addLog,
    };

    const isCustomMode = Boolean(customArtists && customArtists.length > 0);
    let currentTimeRange = initialTimeRange;
    const triedRanges = new Set([currentTimeRange]);
    let cachedExclusionSet = null;

    addLog(
      isCustomMode
        ? `Pipeline triggered in Custom Blend mode (${customArtists.length} seed artists).`
        : `Pipeline triggered on time-range: ${formatRangeName(currentTimeRange)}.`
    );

    while (true) {
      if (currentRunId !== runIdRef.current || abortRef.current) return;
      try {
        // STEP 0: Top Artists (or Custom Artists if provided)
        setStep(0);
        setProgress(0);

        let topArtists = [];
        if (isCustomMode) {
          addLog(`Step 0 (Custom Selection): Using ${customArtists.length} user-selected seed artists...`);
          topArtists = customArtists;
        } else {
          clearLastSpotifyError();
          addLog(`Step 0: Scanning your top artists for ${formatRangeName(currentTimeRange)}...`);
          topArtists = await getTopArtists(apiTokenContext, 20, currentTimeRange);
          if (currentRunId !== runIdRef.current || abortRef.current) return;

          const topArtistsErr = getLastSpotifyError();
          if ((!topArtists || !topArtists.length) && topArtistsErr?.status === 403) {
            const detail = topArtistsErr.message || 'Access denied by Spotify API.';
            addLog(`Step 0 Error: Spotify returned 403 Forbidden (${detail}).`);
            setError({
              message: `Spotify denied access (403: ${detail}). Try logging out and reconnecting, or confirm your Spotify account is whitelisted in the Developer Dashboard.`,
              recoverable: true,
              fallback: 'retry',
            });
            setStep(-1);
            return;
          }

          // RECOVERY: If top artists is empty, extract artists from top/recent/saved tracks
          if (!topArtists || !topArtists.length) {
            addLog('Step 0: Spotify top artists list returned empty. Recovering from listening history tracks...');
            try {
              const [tracks1, tracks2, tracks3] = await Promise.allSettled([
                getTopTracks(apiTokenContext, 30),
                getRecentlyPlayed(apiTokenContext, 30),
                getSavedTracks(apiTokenContext, 1),
              ]).then(results => results.map(r => (r.status === 'fulfilled' ? r.value : [])));

              const uniqueArtists = new Map();
              const processTrack = (t) => {
                if (t?.artists?.length > 0) {
                  t.artists.forEach(art => {
                    if (art.name && !uniqueArtists.has(art.name)) {
                      uniqueArtists.set(art.name, { name: art.name, id: art.id || '' });
                    }
                  });
                }
              };

              tracks1.forEach(processTrack);
              tracks2.forEach(processTrack);
              tracks3.forEach(processTrack);

              const extractedArtists = Array.from(uniqueArtists.values());
              if (extractedArtists.length > 0) {
                topArtists = extractedArtists;
                addLog(`Step 0 Success: Extracted ${topArtists.length} unique artists from your listening history tracks.`);
              }
            } catch (err) {
              console.error('Failed to extract artists from tracks:', err);
              addLog(`Step 0 Error: Failed to extract artists from tracks: ${err.message || err}`);
            }
          }
        }

        if (!topArtists || !topArtists.length) {
          if (isCustomMode) {
            setError({
              message: 'Your selected custom artists are invalid. Please try different ones!',
              recoverable: true,
            });
            setStep(-1);
            return;
          }

          const nextRange = getNextTimeRange(triedRanges);
          if (nextRange) {
            const prevRange = currentTimeRange;
            currentTimeRange = nextRange;
            triedRanges.add(currentTimeRange);
            addWarning(`No listening history in ${formatRangeName(prevRange)}. Automatically scanning ${formatRangeName(nextRange)}...`);
            addLog(`Step 0: No listening history in ${formatRangeName(prevRange)}. Cycling to ${formatRangeName(nextRange)}...`);
            continue;
          }

          setError({
            message: 'No listening history found on your Spotify account. Please listen to some music on Spotify and try again!',
            recoverable: false,
          });
          setStep(-1);
          return;
        }

        addLog(`Step 0 Success: Retrieved ${topArtists.length} seed artists.`);

        if (isCustomMode) {
          topArtists = customArtists.slice(0, 5);
        } else if (topArtists.length > 5) {
          addLog('Step 0 Optimization: Selecting 5 random artists from your top roster to optimize API budget and maximize variety.');
          topArtists = shuffleFisherYates(topArtists).slice(0, 5);
        }

        addLog(`Step 0 Selected: ${topArtists.map(a => `"${a.name}"`).join(', ')}`);
        setSeedArtists(topArtists);

        // STEP 1: Spotify-native co-listening discovery (with optional Last.fm Pro fallback)
        setStep(1);
        setProgress(0);
        addLog('Step 1: Discovering co-listening artists via verified Spotify public playlists...');
        const similarResultsMap = new Map();
        const directTracksByArtistKey = new Map();

        const shouldAbort = () => currentRunId !== runIdRef.current || abortRef.current;
        const coListeningDeps = {
          searchPlaylists: (query, limit) => searchPlaylists(query, apiTokenContext, limit),
          getPlaylistItems: (playlistId, limit) => getPlaylistItems(playlistId, apiTokenContext, limit),
          getArtistTracksViaSearch: (name, limit) => getArtistTracksViaSearch(name, apiTokenContext, limit),
          delay,
        };

        for (let i = 0; i < topArtists.length; i++) {
          if (shouldAbort()) return;
          const progressPercent = Math.round((i / topArtists.length) * 100);
          setProgress(progressPercent);
          addLog(`Step 1: Scanning co-listening playlists for "${topArtists[i].name}" (${progressPercent}%)`);
          try {
            const { similarArtists, directTracks, source } = await findSpotifyCoListeningArtists(
              topArtists[i],
              coListeningDeps,
              { shouldAbort }
            );
            if (shouldAbort()) return;
            if (similarArtists.length > 0) {
              similarResultsMap.set(topArtists[i].name, similarArtists);
              addLog(`Step 1 Match (${source}): Found ${similarArtists.length} co-listening artists for "${topArtists[i].name}".`);
            }
            for (const track of directTracks) {
              for (const artist of track.artists ?? []) {
                const key = artist.id || artist.name?.toLowerCase();
                if (!key) continue;
                const bucket = directTracksByArtistKey.get(key) ?? [];
                if (!bucket.some(t => t.id === track.id)) {
                  bucket.push(track);
                  directTracksByArtistKey.set(key, bucket);
                }
              }
            }
          } catch (err) {
            addLog(`Step 1: Spotify co-listening query failed for "${topArtists[i].name}": ${err.message || err}`);
            if (err.message === 'RATE_LIMIT_EXCEEDED') {
              throw err;
            }
          }
          await delay(150);
        }

        // Optional Last.fm fallback only if Spotify co-listening returned zero artists and a key is configured
        const isLastfmPlaceholder = !LASTFM_API_KEY || LASTFM_API_KEY === 'your_lastfm_key_here';
        if (similarResultsMap.size === 0 && !isLastfmPlaceholder) {
          clearLastLastfmError();
          addLog('Step 1 Fallback: Checking optional Last.fm similarity API...');
          for (let i = 0; i < topArtists.length; i++) {
            if (shouldAbort()) return;
            try {
              const similar = await getSimilarArtists(topArtists[i].name);
              if (shouldAbort()) return;
              if (similar && similar.length > 0) {
                similarResultsMap.set(topArtists[i].name, similar);
              } else {
                const lfmErr = getLastLastfmError();
                if (lfmErr?.isProRequired) {
                  addLog('Step 1 Fallback: Last.fm API requires a Pro subscription (HTTP 403). Skipping remaining Last.fm queries.');
                  break;
                }
              }
            } catch (err) {
              addLog(`Step 1 Fallback: Last.fm query failed for "${topArtists[i].name}": ${err.message || err}`);
            }
            await delay(150);
          }
        }

        let candidates = [];
        if (similarResultsMap.size > 0) {
          candidates = aggregateSimilarArtists(
            topArtists.map(a => a.name),
            similarResultsMap
          );
        }

        if (candidates.length === 0) {
          if (isCustomMode) {
            setError({
              message: 'Could not find co-listening artists on Spotify for your selected custom artists. Try adding or swapping artists!',
              recoverable: true,
            });
            setStep(-1);
            return;
          }

          const nextRange = getNextTimeRange(triedRanges);
          if (nextRange) {
            const prevRange = currentTimeRange;
            currentTimeRange = nextRange;
            triedRanges.add(currentTimeRange);
            addWarning(`No co-listening matches found in ${formatRangeName(prevRange)}. Automatically scanning ${formatRangeName(nextRange)}...`);
            addLog(`Step 1: No co-listening artists found in ${formatRangeName(prevRange)}. Cycling to ${formatRangeName(nextRange)}...`);
            continue;
          }

          setError({
            message: 'Could not find co-listening artists for your listening profile on Spotify. Please try again or try Custom Blend!',
            recoverable: true,
          });
          setStep(-1);
          return;
        }

        addLog(`Step 1 Success: Aggregated ${candidates.length} unique co-listening artist candidates.`);

        // STEP 2: Resolve candidate artists -> Spotify IDs (direct pass-through when already verified from Spotify)
        setStep(2);
        setProgress(0);
        const resolved = [];
        const maxToResolve = Math.min(candidates.length, 6);
        addLog(`Step 2: Resolving top ${maxToResolve} candidate artists to Spotify catalog IDs...`);
        for (let i = 0; i < maxToResolve; i++) {
          if (shouldAbort()) return;
          const progressPercent = Math.round((i / maxToResolve) * 100);
          setProgress(progressPercent);
          const candidate = candidates[i];

          if (candidate.id) {
            addLog(`Step 2 Direct Match: "${candidate.name}" already verified on Spotify (${progressPercent}%)`);
            resolved.push({ id: candidate.id, name: candidate.name, _lastfmScore: candidate.score });
            continue;
          }

          addLog(`Step 2: Resolving similar artist ${i + 1}/${maxToResolve}: "${candidate.name}" (${progressPercent}%)`);
          try {
            const results = await searchArtist(candidate.name, apiTokenContext);
            if (shouldAbort()) return;
            await delay(600);

            if (results && results.length > 0) {
              const best = results
                .map(a => ({ ...a, _matchScore: artistMatchScore(candidate.name, a.name) }))
                .sort((a, b) => b._matchScore - a._matchScore)[0];

              if (best && isAcceptableMatch(candidate.name, best)) {
                addLog(`Step 2 Match: "${candidate.name}" -> "${best.name}" (Confidence: ${Math.round(best._matchScore * 100)}%)`);
                resolved.push({ ...best, _lastfmScore: candidate.score });
              } else {
                addLog(`Step 2 Match Rejected: "${candidate.name}". Best match "${best?.name}" has low fuzzy confidence.`);
              }
            } else {
              addLog(`Step 2 Match Failed: No search results returned for artist "${candidate.name}".`);
            }
          } catch (err) {
            addLog(`Step 2 Error resolving "${candidate.name}": ${err.message || err}`);
            if (err.message === 'RATE_LIMIT_EXCEEDED') {
              throw err;
            }
          }
        }

        if (resolved.length < 5 && resolved.length > 0) {
          addWarning(`Only ${resolved.length} artists could be matched to Spotify. Recommendations may be limited.`);
        }
        if (resolved.length === 0) {
          if (isCustomMode) {
            setError({
              message: 'Could not match any similar artists to the Spotify catalog for your custom seeds. Try different artists!',
              recoverable: true,
            });
            setStep(-1);
            return;
          }
          const nextRange = getNextTimeRange(triedRanges);
          if (nextRange) {
            const prevRange = currentTimeRange;
            currentTimeRange = nextRange;
            triedRanges.add(currentTimeRange);
            addWarning(`No similar artists matched on Spotify for ${formatRangeName(prevRange)}. Automatically scanning ${formatRangeName(nextRange)}...`);
            addLog(`Step 2: No catalog matches on Spotify for ${formatRangeName(prevRange)}. Cycling to ${formatRangeName(nextRange)}...`);
            continue;
          }

          setError({
            message: 'Could not match any similar artists to the Spotify catalog. Please try a different time range!',
            recoverable: true,
          });
          setStep(-1);
          return;
        }

        addLog(`Step 2 Success: Resolved ${resolved.length}/${maxToResolve} artists.`);

        // STEP 3: Fetch candidate tracks via Search + co-listening playlist tracks
        setStep(3);
        setProgress(0);
        const candidateTrackMap = new Map();
        const maxToFetch = Math.min(resolved.length, 5);
        addLog(`Step 3: Gathering tracks for ${maxToFetch} resolved Spotify artists...`);
        for (let i = 0; i < maxToFetch; i++) {
          if (shouldAbort()) return;
          const progressPercent = Math.round((i / maxToFetch) * 100);
          setProgress(progressPercent);
          const artist = resolved[i];
          const directTracks =
            directTracksByArtistKey.get(artist.id) ??
            directTracksByArtistKey.get(artist.name.toLowerCase()) ??
            [];

          let fetchedTracks = [];
          if (directTracks.length < 5) {
            addLog(`Step 3: Fetching tracks for "${artist.name}" ${i + 1}/${maxToFetch} (${progressPercent}%)`);
            try {
              const rawTracks = await getArtistTracksViaSearch(artist.name, apiTokenContext, 10);
              if (shouldAbort()) return;
              if (rawTracks && rawTracks.length > 0) {
                const verifiedTracks = rawTracks.filter(t => trackBelongsToArtist(t, artist));
                fetchedTracks = verifiedTracks.length > 0 ? verifiedTracks : rawTracks;
              }
            } catch (err) {
              addLog(`Step 3 Error fetching tracks for "${artist.name}": ${err.message || err}`);
              if (err.message === 'RATE_LIMIT_EXCEEDED') {
                throw err;
              }
            }
            await delay(400);
          }

          const combinedTracks = [...directTracks, ...fetchedTracks];
          if (combinedTracks.length > 0) {
            addLog(`Step 3 Match: Collected ${Math.min(combinedTracks.length, 10)} tracks for "${artist.name}".`);
            combinedTracks.slice(0, 10).forEach(t => {
              if (!t?.id) return;
              const existing = candidateTrackMap.get(t.id);
              if (!existing || artist._lastfmScore > existing._artistSimilarity) {
                candidateTrackMap.set(t.id, { ...t, _artistSimilarity: artist._lastfmScore });
              }
            });
          } else {
            addLog(`Step 3 Match Failed: No tracks returned for artist "${artist.name}".`);
          }
        }

        const candidateTracks = Array.from(candidateTrackMap.values());

        if (candidateTracks.length === 0) {
          setError({
            message: 'Could not fetch any tracks for the matched artists on Spotify. Please try again!',
            recoverable: true,
          });
          setStep(-1);
          return;
        }

        addLog(`Step 3 Success: Fetched ${candidateTracks.length} unique candidate tracks.`);

        // Best-effort batch popularity hydration (only for tracks missing numeric popularity)
        const idsNeedingPopularity = candidateTracks
          .filter(t => typeof t.popularity !== 'number' && t.id)
          .map(t => t.id);

        if (idsNeedingPopularity.length > 0) {
          addLog('Step 3 Hydration: Checking track popularity scores via batch Spotify API...');
          try {
            const fullTracks = await getTracksDetails(idsNeedingPopularity, apiTokenContext);
            if (currentRunId !== runIdRef.current || abortRef.current) return;
            if (fullTracks && fullTracks.length > 0) {
              const popularityMap = new Map(
                fullTracks
                  .filter(t => t && typeof t.popularity === 'number')
                  .map(t => [t.id, t.popularity])
              );
              candidateTracks.forEach(t => {
                if (popularityMap.has(t.id)) {
                  t.popularity = popularityMap.get(t.id);
                }
              });
              addLog(`Step 3 Hydration Success: Hydrated popularity for ${popularityMap.size} tracks.`);
            }
          } catch (err) {
            addLog(`Step 3 Hydration Warning: Skipped popularity hydration: ${err.message || err}`);
          }
        }

        // STEP 4: Build exclusion set (Cached across range retries)
        setStep(4);
        setProgress(0);
        if (currentRunId !== runIdRef.current || abortRef.current) return;
        addLog('Step 4: Compiling listening history exclusion set to prevent duplicates...');
        if (!cachedExclusionSet) {
          const [topTracks, recentTracks, savedTracks] = await Promise.allSettled([
            getTopTracks(apiTokenContext),
            getRecentlyPlayed(apiTokenContext),
            getSavedTracks(apiTokenContext),
          ]).then(results => results.map(r => (r.status === 'fulfilled' ? r.value : [])));

          if (currentRunId !== runIdRef.current || abortRef.current) return;
          if (!topTracks.length && !recentTracks.length) {
            addWarning('Could not fetch your listening history fully. Some heard tracks may appear in recommendations.');
            addLog('Step 4 Warning: User listening history profiles returned empty.');
          }
          cachedExclusionSet = buildExclusionSet(topTracks, recentTracks, savedTracks);
        } else {
          addLog('Step 4: Using cached listening history exclusion set.');
        }

        addLog(`Step 4 Success: Excluded ${cachedExclusionSet.size} already heard tracks.`);

        // STEP 5: Filter
        setStep(5);
        setProgress(0);
        if (currentRunId !== runIdRef.current || abortRef.current) return;
        addLog('Step 5: Filtering listening history exclusion set from candidates...');
        const fresh = filterCandidateTracks(candidateTracks, cachedExclusionSet);
        addLog(`Step 5 Success: Retained ${fresh.length}/${candidateTracks.length} unheard tracks.`);

        if (fresh.length === 0) {
          if (isCustomMode) {
            addWarning("You've already heard all generated candidates for these custom artists! Showing them anyway.");
            addLog('Step 5 Warning: User has heard all custom artist candidates. Disabling filter.');

            setStep(6);
            setProgress(0);
            const scored = candidateTracks.map(t => ({ ...t, _score: scoreTrack(t, t._artistSimilarity) }));
            const ranked = rankTracks(scored, 25);
            setRecommendations(ranked);
            setStep(-1);
            return;
          }
          const nextRange = getNextTimeRange(triedRanges);
          if (nextRange) {
            const prevRange = currentTimeRange;
            currentTimeRange = nextRange;
            triedRanges.add(currentTimeRange);
            addWarning(`Heard everything in ${formatRangeName(prevRange)}! Automatically scanning ${formatRangeName(nextRange)}...`);
            addLog(`Step 5: Already heard everything in ${formatRangeName(prevRange)}. Scanning ${formatRangeName(nextRange)}...`);
            continue;
          }

          addWarning("You've already heard all generated candidates! Showing them anyway.");
          addLog('Step 5 Warning: User has heard all compiled candidates. Disabling filter to prevent empty recommendations.');

          setStep(6);
          setProgress(0);
          const scored = candidateTracks.map(t => ({ ...t, _score: scoreTrack(t, t._artistSimilarity) }));
          const ranked = rankTracks(scored, 25);
          setRecommendations(ranked);
          setStep(-1);
          return;
        }

        // STEP 6: Score + rank
        setStep(6);
        setProgress(0);
        if (currentRunId !== runIdRef.current || abortRef.current) return;
        addLog('Step 6: Ranking and scoring recommendations...');
        const scored = fresh.map(t => ({ ...t, _score: scoreTrack(t, t._artistSimilarity) }));
        const ranked = rankTracks(scored, 25);

        setRecommendations(ranked);
        setStep(-1);
        addLog(`Pipeline finished successfully! Generated ${ranked.length} custom recommendations.`);
        return;
      } catch (err) {
        console.error('Pipeline error:', err);
        addLog(`Pipeline failed with exception: ${err.message || err}`);
        if (err.message === 'RATE_LIMIT_EXCEEDED') {
          setError({
            message: 'Spotify API rate limits were exceeded due to high traffic. Please wait a minute and click retry.',
            recoverable: true,
            fallback: 'retry',
          });
        } else {
          setError({
            message: 'Something went wrong while building your recommendations. Please try again.',
            recoverable: true,
            fallback: 'retry',
          });
        }
        setStep(-1);
        return;
      }
    }
  }, [tokenRef, addLog, addWarning]);

  const abort = useCallback(() => {
    runIdRef.current += 1;
    abortRef.current = true;
    setStep(-1);
  }, []);

  return { run, abort, step, progress, recommendations, seedArtists, error, warnings, logs, PIPELINE_STEPS };
}
