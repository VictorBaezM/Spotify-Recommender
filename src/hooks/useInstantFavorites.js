import { useState, useEffect } from 'react';
import { getTopTracks, getRecentlyPlayed } from '../api/spotify';

const STARTUP_STAGGER_MS = 1000;
const MAX_INSTANT_TRACKS = 10;

function mergeUniqueTracks(topTracks, recentTracks) {
  const merged = new Map();
  for (const track of topTracks) {
    if (track && track.id) {
      merged.set(track.id, track);
    }
  }
  for (const track of recentTracks) {
    if (track && track.id && !merged.has(track.id)) {
      merged.set(track.id, track);
    }
  }
  return [...merged.values()].slice(0, MAX_INSTANT_TRACKS);
}

/**
 * Loads the user's heavy-rotation Spotify tracks after a brief stagger
 * so the Instant Favorites sidebar populates without competing with pipeline startup.
 *
 * @param {object|null} token - Active Spotify OAuth token.
 * @param {object} tokenRef - Mutable Spotify token ref.
 * @returns {{ tracks: Array<object>, loading: boolean }}
 */
export function useInstantFavorites(token, tokenRef) {
  const [instantState, setInstantState] = useState({ tokenKey: null, tracks: [] });

  useEffect(function loadInstantFavorites() {
    if (!token) {
      return undefined;
    }

    let cancelled = false;
    const currentTokenKey = token.access_token;

    const timerId = setTimeout(async function fetchFavorites() {
      const results = await Promise.allSettled([
        getTopTracks(tokenRef, 15),
        getRecentlyPlayed(tokenRef, 15),
      ]);
      if (cancelled) {
        return;
      }

      const topTracks = results[0].status === 'fulfilled' ? results[0].value : [];
      const recentTracks = results[1].status === 'fulfilled' ? results[1].value : [];

      setInstantState({
        tokenKey: currentTokenKey,
        tracks: mergeUniqueTracks(topTracks, recentTracks),
      });
    }, STARTUP_STAGGER_MS);

    return function cleanupFavoritesTimer() {
      cancelled = true;
      clearTimeout(timerId);
    };
  }, [token, tokenRef]);

  const isLoadedForToken = Boolean(token && instantState.tokenKey === token.access_token);

  return {
    tracks: isLoadedForToken ? instantState.tracks : [],
    loading: Boolean(token) && !isLoadedForToken,
  };
}
