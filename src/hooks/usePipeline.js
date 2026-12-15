import { useRef, useState, useCallback } from 'react';
import {
  delay,
  getTopArtists,
  searchPlaylists,
  getPlaylistItems,
  getArtistTracksViaSearch,
  getTopTracks,
  getRecentlyPlayed,
  getSavedTracks,
  getLastSpotifyError,
  clearLastSpotifyError,
} from '../api/spotify';
import { findSpotifyCoListeningArtists } from '../pipeline/coListening';
import { aggregateSimilarArtists } from '../pipeline/aggregate';
import { buildExclusionSet, filterCandidateTracks } from '../pipeline/filter';
import { scoreTrack, rankTracks } from '../pipeline/rank';
import {
  getNextTimeRange,
  formatTimeRangeLabel,
  selectRandomSeeds,
  extractArtistsFromTracks,
  unwrapSettledArrays,
} from '../pipeline/seedArtists';
import {
  indexDirectTracksByArtist,
  collectCandidateTracks,
} from '../pipeline/candidateTracks';

export const PIPELINE_STEPS = [
  'Fetching your top artists',
  'Discovering co-listening artists on Spotify',
  'Fetching candidate tracks',
  'Building your listening history',
  'Filtering heard tracks',
  'Ranking recommendations',
];

function createTokenContext(tokenRef, onLog) {
  return {
    get current() {
      return tokenRef.current;
    },
    set current(nextToken) {
      tokenRef.current = nextToken;
    },
    onLog: onLog,
  };
}

function scoreCandidateTracks(tracks) {
  const scored = [];
  for (const track of tracks) {
    scored.push({
      ...track,
      _score: scoreTrack(track, track._artistSimilarity),
    });
  }
  return scored;
}

function formatSeedArtistNames(artists) {
  const names = [];
  for (const artist of artists) {
    names.push(`"${artist.name}"`);
  }
  return names.join(', ');
}

function extractSeedNames(artists) {
  const names = [];
  for (const artist of artists) {
    names.push(artist.name);
  }
  return names;
}

/**
 * Orchestrates the 6-step Spotify-native co-listening recommendation pipeline.
 *
 * @param {object} tokenRef - React ref holding the active Spotify OAuth token.
 * @returns {object} Pipeline runner, abort handler, progress state, recommendations, warnings, and logs.
 */
export function usePipeline(tokenRef) {
  const [step, setStep] = useState(-1);
  const [progress, setProgress] = useState(0);
  const [recommendations, setRecommendations] = useState([]);
  const [seedArtists, setSeedArtists] = useState([]);
  const [error, setError] = useState(null);
  const [warnings, setWarnings] = useState([]);
  const [logs, setLogs] = useState([]);

  const abortRef = useRef(false);
  const runIdRef = useRef(0);

  const addWarning = useCallback(function appendWarning(message) {
    setWarnings(function updateWarnings(previous) {
      return previous.includes(message) ? previous : [...previous, message];
    });
  }, []);

  const addLog = useCallback(function appendLog(message) {
    const timestamp = new Date().toLocaleTimeString();
    const formatted = `[${timestamp}] ${message}`;
    setLogs(function updateLogs(previous) {
      return [...previous, formatted];
    });
    console.log(formatted);
  }, []);

  const run = useCallback(async function runPipeline(initialTimeRange = 'medium_term', customArtists = null) {
    runIdRef.current += 1;
    const currentRunId = runIdRef.current;

    function shouldAbort() {
      return currentRunId !== runIdRef.current || abortRef.current;
    }

    abortRef.current = false;
    setError(null);
    setWarnings([]);
    setRecommendations([]);
    setSeedArtists([]);
    setLogs([]);
    setStep(0);
    setProgress(0);

    const apiTokenContext = createTokenContext(tokenRef, addLog);
    const isCustomMode = Boolean(customArtists && customArtists.length > 0);
    let currentTimeRange = initialTimeRange;
    const triedRanges = new Set([currentTimeRange]);
    let cachedExclusionSet = null;

    if (isCustomMode) {
      addLog(`Pipeline triggered in Custom Blend mode (${customArtists.length} seed artists).`);
    } else {
      addLog(`Pipeline triggered on time-range: ${formatTimeRangeLabel(currentTimeRange)}.`);
    }

    const coListeningDeps = {
      searchPlaylists: function runSearchPlaylists(query, limit) {
        return searchPlaylists(query, apiTokenContext, limit);
      },
      getPlaylistItems: function runGetPlaylistItems(playlistId, limit) {
        return getPlaylistItems(playlistId, apiTokenContext, limit);
      },
      getArtistTracksViaSearch: function runGetArtistTracks(name, limit) {
        return getArtistTracksViaSearch(name, apiTokenContext, limit);
      },
      delay: delay,
    };

    const candidateTrackDeps = {
      getArtistTracksViaSearch: coListeningDeps.getArtistTracksViaSearch,
      delay: delay,
    };

    while (true) {
      if (shouldAbort()) {
        return;
      }

      try {
        // STEP 0: Retrieve seed artists
        setStep(0);
        setProgress(0);
        let topArtists = [];

        if (isCustomMode) {
          addLog(`Step 0 (Custom Selection): Using ${customArtists.length} user-selected seed artists...`);
          topArtists = customArtists;
        } else {
          clearLastSpotifyError();
          addLog(`Step 0: Scanning your top artists for ${formatTimeRangeLabel(currentTimeRange)}...`);
          topArtists = await getTopArtists(apiTokenContext, 20, currentTimeRange);
          if (shouldAbort()) {
            return;
          }

          const topArtistsError = getLastSpotifyError();
          if ((!topArtists || topArtists.length === 0) && topArtistsError && topArtistsError.status === 403) {
            const detail = topArtistsError.message || 'Access denied by Spotify API.';
            addLog(`Step 0 Error: Spotify returned 403 Forbidden (${detail}).`);
            setError({
              message: `Spotify denied access (403: ${detail}). Try logging out and reconnecting, or confirm your Spotify account is whitelisted in the Developer Dashboard.`,
              recoverable: true,
            });
            setStep(-1);
            return;
          }

          if (!topArtists || topArtists.length === 0) {
            addLog('Step 0: Spotify top artists list returned empty. Recovering from listening history tracks...');
            const settledHistory = await Promise.allSettled([
              getTopTracks(apiTokenContext, 30),
              getRecentlyPlayed(apiTokenContext, 30),
              getSavedTracks(apiTokenContext, 1),
            ]);
            if (shouldAbort()) {
              return;
            }
            topArtists = extractArtistsFromTracks(unwrapSettledArrays(settledHistory));
            if (topArtists.length > 0) {
              addLog(`Step 0 Success: Extracted ${topArtists.length} unique artists from your listening history tracks.`);
            }
          }
        }

        if (!topArtists || topArtists.length === 0) {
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
            const previousRange = currentTimeRange;
            currentTimeRange = nextRange;
            triedRanges.add(currentTimeRange);
            addWarning(`No listening history in ${formatTimeRangeLabel(previousRange)}. Automatically scanning ${formatTimeRangeLabel(nextRange)}...`);
            addLog(`Step 0: No listening history in ${formatTimeRangeLabel(previousRange)}. Cycling to ${formatTimeRangeLabel(nextRange)}...`);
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
          addLog('Step 0 Optimization: Selecting 5 random artists from your top roster to maximize variety.');
          topArtists = selectRandomSeeds(topArtists, 5);
        }

        addLog(`Step 0 Selected: ${formatSeedArtistNames(topArtists)}`);
        setSeedArtists(topArtists);

        // STEP 1: Discover co-listening artists on Spotify
        setStep(1);
        setProgress(0);
        addLog('Step 1: Discovering co-listening artists via verified Spotify public playlists...');
        const similarResultsMap = new Map();
        const directTracksByArtistKey = new Map();

        for (let index = 0; index < topArtists.length; index += 1) {
          if (shouldAbort()) {
            return;
          }
          const progressPercent = Math.round((index / topArtists.length) * 100);
          setProgress(progressPercent);
          addLog(`Step 1: Scanning co-listening playlists for "${topArtists[index].name}" (${progressPercent}%)`);

          try {
            const discovery = await findSpotifyCoListeningArtists(
              topArtists[index],
              coListeningDeps,
              { shouldAbort: shouldAbort }
            );
            if (shouldAbort()) {
              return;
            }
            if (discovery.similarArtists.length > 0) {
              similarResultsMap.set(topArtists[index].name, discovery.similarArtists);
              addLog(`Step 1 Match (${discovery.source}): Found ${discovery.similarArtists.length} co-listening artists for "${topArtists[index].name}".`);
            }
            indexDirectTracksByArtist(directTracksByArtistKey, discovery.directTracks);
          } catch (err) {
            addLog(`Step 1 Error for "${topArtists[index].name}": ${err.message || err}`);
            if (err.message === 'RATE_LIMIT_EXCEEDED') {
              throw err;
            }
          }
          await delay(150);
        }

        const candidates = similarResultsMap.size > 0
          ? aggregateSimilarArtists(extractSeedNames(topArtists), similarResultsMap)
          : [];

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
            const previousRange = currentTimeRange;
            currentTimeRange = nextRange;
            triedRanges.add(currentTimeRange);
            addWarning(`No co-listening matches found in ${formatTimeRangeLabel(previousRange)}. Automatically scanning ${formatTimeRangeLabel(nextRange)}...`);
            addLog(`Step 1: No co-listening artists found in ${formatTimeRangeLabel(previousRange)}. Cycling to ${formatTimeRangeLabel(nextRange)}...`);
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

        // STEP 2: Collect candidate tracks
        setStep(2);
        setProgress(0);
        const candidateTracks = await collectCandidateTracks(
          candidates,
          directTracksByArtistKey,
          candidateTrackDeps,
          {
            shouldAbort: shouldAbort,
            onProgress: setProgress,
            log: addLog,
          }
        );
        if (shouldAbort()) {
          return;
        }

        if (candidateTracks.length === 0) {
          setError({
            message: 'Could not fetch any tracks for the matched artists on Spotify. Please try again!',
            recoverable: true,
          });
          setStep(-1);
          return;
        }

        addLog(`Step 2 Success: Collected ${candidateTracks.length} unique candidate tracks.`);

        // STEP 3: Build listening-history exclusion set
        setStep(3);
        setProgress(0);
        addLog('Step 3: Compiling listening history exclusion set to prevent duplicates...');
        if (!cachedExclusionSet) {
          const settledHistory = await Promise.allSettled([
            getTopTracks(apiTokenContext),
            getRecentlyPlayed(apiTokenContext),
            getSavedTracks(apiTokenContext),
          ]);
          if (shouldAbort()) {
            return;
          }
          const [topTracks, recentTracks, savedTracks] = unwrapSettledArrays(settledHistory);
          if (topTracks.length === 0 && recentTracks.length === 0) {
            addWarning('Could not fetch your listening history fully. Some heard tracks may appear in recommendations.');
            addLog('Step 3 Warning: User listening history returned empty.');
          }
          cachedExclusionSet = buildExclusionSet(topTracks, recentTracks, savedTracks);
        } else {
          addLog('Step 3: Using cached listening history exclusion set.');
        }

        addLog(`Step 3 Success: Excluded ${cachedExclusionSet.size} already heard tracks.`);

        // STEP 4: Filter already-heard tracks
        setStep(4);
        setProgress(0);
        addLog('Step 4: Filtering listening history exclusion set from candidates...');
        const freshTracks = filterCandidateTracks(candidateTracks, cachedExclusionSet);
        addLog(`Step 4 Success: Retained ${freshTracks.length}/${candidateTracks.length} unheard tracks.`);

        let tracksToRank = freshTracks;
        if (freshTracks.length === 0) {
          if (!isCustomMode) {
            const nextRange = getNextTimeRange(triedRanges);
            if (nextRange) {
              const previousRange = currentTimeRange;
              currentTimeRange = nextRange;
              triedRanges.add(currentTimeRange);
              addWarning(`Heard everything in ${formatTimeRangeLabel(previousRange)}! Automatically scanning ${formatTimeRangeLabel(nextRange)}...`);
              addLog(`Step 4: Already heard everything in ${formatTimeRangeLabel(previousRange)}. Scanning ${formatTimeRangeLabel(nextRange)}...`);
              continue;
            }
          }
          addWarning("You've already heard all generated candidates! Showing them anyway.");
          addLog('Step 4 Warning: User has heard all compiled candidates. Showing unfiltered tracks.');
          tracksToRank = candidateTracks;
        }

        // STEP 5: Score and rank recommendations
        setStep(5);
        setProgress(0);
        addLog('Step 5: Ranking and scoring recommendations...');
        const rankedTracks = rankTracks(scoreCandidateTracks(tracksToRank), 25);

        setRecommendations(rankedTracks);
        setStep(-1);
        addLog(`Pipeline finished successfully! Generated ${rankedTracks.length} custom recommendations.`);
        return;
      } catch (err) {
        console.error('Pipeline error:', err);
        addLog(`Pipeline failed with exception: ${err.message || err}`);
        if (err.message === 'RATE_LIMIT_EXCEEDED') {
          setError({
            message: 'Spotify API rate limits were exceeded due to high traffic. Please wait a minute and click retry.',
            recoverable: true,
          });
        } else {
          setError({
            message: 'Something went wrong while building your recommendations. Please try again.',
            recoverable: true,
          });
        }
        setStep(-1);
        return;
      }
    }
  }, [tokenRef, addLog, addWarning]);

  const abort = useCallback(function abortPipeline() {
    runIdRef.current += 1;
    abortRef.current = true;
    setStep(-1);
  }, []);

  return {
    run: run,
    abort: abort,
    step: step,
    progress: progress,
    recommendations: recommendations,
    seedArtists: seedArtists,
    error: error,
    warnings: warnings,
    logs: logs,
    PIPELINE_STEPS: PIPELINE_STEPS,
  };
}
