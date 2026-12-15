import { useState, useEffect, useRef, useCallback } from 'react';
import {
  getStoredToken,
  exchangeCodeForToken,
  clearToken,
  redirectToSpotifyLogin,
} from '../auth/spotifyAuth';
import { clearCache, AUTH_EXPIRED_EVENT } from '../api/spotify';

function stripOAuthParamsFromUrl() {
  const url = new URL(window.location.href);
  url.searchParams.delete('code');
  url.searchParams.delete('state');
  url.searchParams.delete('error');
  url.searchParams.delete('ubi');
  window.history.replaceState({}, document.title, url.pathname + url.search);
}

/**
 * Manages Spotify OAuth PKCE session initialization, callback exchange,
 * automatic expiration recovery, login redirect, and logout.
 *
 * @returns {{ token: object|null, tokenRef: object, loading: boolean, error: string|null, login: Function, logout: Function }}
 */
export function useSpotifyToken() {
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const tokenRef = useRef(null);

  useEffect(function initializeSpotifySession() {
    let active = true;

    async function loadOrExchangeToken() {
      const params = new URLSearchParams(window.location.search);
      const oauthError = params.get('error');
      const code = params.get('code');
      const state = params.get('state');

      try {
        const stored = getStoredToken();
        if (stored) {
          if (code || oauthError) {
            stripOAuthParamsFromUrl();
          }
          if (!active) {
            return;
          }
          setToken(stored);
          tokenRef.current = stored;
          return;
        }

        if (oauthError) {
          stripOAuthParamsFromUrl();
          if (!active) {
            return;
          }
          if (oauthError === 'access_denied') {
            setError('Spotify authorization was cancelled. Connect again when ready.');
          } else {
            setError(`Spotify authentication error: ${oauthError}`);
          }
          return;
        }

        if (code) {
          const exchanged = await exchangeCodeForToken(code, state);
          stripOAuthParamsFromUrl();
          if (!active) {
            return;
          }
          setToken(exchanged);
          tokenRef.current = exchanged;
        }
      } catch (err) {
        if (code || oauthError) {
          stripOAuthParamsFromUrl();
        }
        console.error('Failed to initialize token:', err);
        if (active) {
          setError(err.message || 'Authentication failed');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    loadOrExchangeToken();
    return function cleanupSessionInit() {
      active = false;
    };
  }, []);

  useEffect(function listenForAuthExpiration() {
    function handleAuthExpired() {
      clearCache();
      setToken(null);
      tokenRef.current = null;
      setError('Your Spotify session expired. Please reconnect with Spotify to continue.');
    }

    window.addEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    return function removeAuthExpiredListener() {
      window.removeEventListener(AUTH_EXPIRED_EVENT, handleAuthExpired);
    };
  }, []);

  const login = useCallback(function triggerSpotifyLogin() {
    redirectToSpotifyLogin();
  }, []);

  const logout = useCallback(function triggerSpotifyLogout() {
    clearCache();
    clearToken();
    setToken(null);
    tokenRef.current = null;
    window.location.href = import.meta.env.BASE_URL || '/';
  }, []);

  return {
    token: token,
    tokenRef: tokenRef,
    loading: loading,
    error: error,
    login: login,
    logout: logout,
  };
}
