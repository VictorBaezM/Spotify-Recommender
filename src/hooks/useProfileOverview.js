import { useState, useEffect } from 'react';
import { getCurrentUserProfile, getTopArtists, getTopTracks } from '../api/spotify';

const EMPTY_DATA = {
  topArtists: [],
  topTracks: [],
};

/**
 * Lazily loads the authenticated user's Spotify account profile plus their top artists
 * and top tracks per timeframe (`short_term`, `medium_term`, `long_term`) when the
 * Profile Overview view is active, caching each period in memory.
 *
 * @param {object|null} token - Active Spotify OAuth token.
 * @param {object} tokenRef - Mutable Spotify token ref.
 * @param {boolean} isActive - Whether the Profile Overview view is currently visible.
 * @param {string} period - Active Spotify period (`short_term`, `medium_term`, `long_term`).
 * @returns {{ profile: object|null, topArtists: Array<object>, topTracks: Array<object>, loading: boolean }}
 */
export function useProfileOverview(token, tokenRef, isActive, period) {
  const currentTokenKey = token ? token.access_token : null;
  const [state, setState] = useState({
    tokenKey: null,
    profile: null,
    periods: {},
  });

  const isCurrentSession = Boolean(currentTokenKey && state.tokenKey === currentTokenKey);
  const profile = isCurrentSession ? state.profile : null;
  const activePeriodData = isCurrentSession && state.periods[period] ? state.periods[period] : null;
  const needsProfile = !profile;

  useEffect(function loadProfileAndPeriodData() {
    if (!isActive || !currentTokenKey || activePeriodData) {
      return undefined;
    }

    let cancelled = false;

    async function fetchOverview() {
      const requests = [
        getTopArtists(tokenRef, 20, period),
        getTopTracks(tokenRef, 20, period),
      ];
      if (needsProfile) {
        requests.push(getCurrentUserProfile(tokenRef));
      }

      const results = await Promise.allSettled(requests);
      if (cancelled) {
        return;
      }

      const artists = results[0].status === 'fulfilled' && Array.isArray(results[0].value) ? results[0].value : [];
      const tracks = results[1].status === 'fulfilled' && Array.isArray(results[1].value) ? results[1].value : [];
      const fetchedProfile = results[2] && results[2].status === 'fulfilled' ? results[2].value : null;

      setState(function storeOverviewData(previous) {
        const baseProfile = previous.tokenKey === currentTokenKey ? previous.profile : null;
        const basePeriods = previous.tokenKey === currentTokenKey ? previous.periods : {};
        return {
          tokenKey: currentTokenKey,
          profile: fetchedProfile || baseProfile,
          periods: {
            ...basePeriods,
            [period]: {
              topArtists: artists,
              topTracks: tracks,
            },
          },
        };
      });
    }

    fetchOverview();
    return function cancelOverviewFetch() {
      cancelled = true;
    };
  }, [isActive, currentTokenKey, period, activePeriodData, needsProfile, tokenRef]);

  const currentData = activePeriodData || EMPTY_DATA;

  return {
    profile: profile,
    topArtists: currentData.topArtists,
    topTracks: currentData.topTracks,
    loading: Boolean(isActive && currentTokenKey && !activePeriodData),
  };
}
