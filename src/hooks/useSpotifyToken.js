import { useState, useEffect, useRef } from 'react';
import { getStoredToken, exchangeCodeForToken, clearToken, redirectToSpotifyLogin, getSpotifyLoginUrl } from '../auth/spotifyAuth';
import { clearCache } from '../api/spotify';

export function useSpotifyToken() {
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [loginUrl, setLoginUrl] = useState('');
  const tokenRef = useRef(null);

  // Initialize stored token or complete OAuth PKCE callback before ever precomputing a new login URL
  useEffect(() => {
    let active = true;

    async function initToken() {
      try {
        const stored = getStoredToken();
        if (stored) {
          if (!active) return;
          setToken(stored);
          tokenRef.current = stored;
          return;
        }

        const params = new URLSearchParams(window.location.search);
        const oauthError = params.get('error');
        const code = params.get('code');
        const state = params.get('state');

        if (oauthError) {
          const url = new URL(window.location.href);
          url.searchParams.delete('error');
          url.searchParams.delete('state');
          window.history.replaceState({}, document.title, url.pathname + url.search);
          if (!active) return;
          setError(
            oauthError === 'access_denied'
              ? 'Spotify authorization was cancelled. Connect again when ready.'
              : `Spotify authentication error: ${oauthError}`
          );
          return;
        }

        if (code) {
          const exchanged = await exchangeCodeForToken(code, state);
          if (!active) return;
          setToken(exchanged);
          tokenRef.current = exchanged;
          const url = new URL(window.location.href);
          url.searchParams.delete('code');
          url.searchParams.delete('state');
          window.history.replaceState({}, document.title, url.pathname + url.search);
        }
      } catch (err) {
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

    initToken();
    return () => {
      active = false;
    };
  }, []);

  // Precompute PKCE login URL only after init finishes and no token exists (prevents verifier overwrite race)
  useEffect(() => {
    if (loading || token) return;
    let active = true;

    getSpotifyLoginUrl()
      .then((url) => {
        if (active) setLoginUrl(url);
      })
      .catch((err) => {
        console.error('Failed to precompute Spotify login URL:', err);
      });

    return () => {
      active = false;
    };
  }, [loading, token]);

  const login = () => {
    if (loginUrl) {
      window.location.href = loginUrl;
    } else {
      redirectToSpotifyLogin();
    }
  };

  const logout = () => {
    clearCache();
    clearToken();
    setToken(null);
    tokenRef.current = null;
    window.location.href = import.meta.env.BASE_URL || '/';
  };

  return { token, tokenRef, loading, error, login, logout };
}
