import { generateCodeVerifier, generateCodeChallenge } from './pkce';
import { SPOTIFY_CLIENT_ID, REDIRECT_URI, SCOPES } from '../config';

const PKCE_VERIFIER_KEY = 'pkce_verifier';
const OAUTH_STATE_KEY = 'spotify_oauth_state';
const TOKEN_KEY = 'spotify_token';

function generateOAuthState() {
  const array = new Uint8Array(16);
  crypto.getRandomValues(array);
  return Array.from(array, b => b.toString(16).padStart(2, '0')).join('');
}

export async function getSpotifyLoginUrl() {
  const verifier = generateCodeVerifier();
  const challenge = await generateCodeChallenge(verifier);
  const state = generateOAuthState();

  sessionStorage.setItem(PKCE_VERIFIER_KEY, verifier);
  sessionStorage.setItem(OAUTH_STATE_KEY, state);

  const params = new URLSearchParams({
    client_id: SPOTIFY_CLIENT_ID,
    response_type: 'code',
    redirect_uri: REDIRECT_URI,
    scope: SCOPES,
    state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });
  return `https://accounts.spotify.com/authorize?${params}`;
}

export async function redirectToSpotifyLogin() {
  const url = await getSpotifyLoginUrl();
  window.location.href = url;
}

export async function exchangeCodeForToken(code, returnedState = null) {
  const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  if (expectedState && returnedState !== expectedState) {
    sessionStorage.removeItem(PKCE_VERIFIER_KEY);
    sessionStorage.removeItem(OAUTH_STATE_KEY);
    throw new Error('OAuth state mismatch — please try logging in again.');
  }

  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
  if (!verifier) throw new Error('PKCE verifier missing — restart login');

  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI,
      client_id: SPOTIFY_CLIENT_ID,
      code_verifier: verifier,
    }),
  });

  if (!res.ok) throw new Error(`Token exchange failed: ${res.status}`);
  const token = await res.json();
  token.expires_at = Date.now() + token.expires_in * 1000;
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);
  return token;
}

export async function refreshToken(token) {
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: token.refresh_token,
      client_id: SPOTIFY_CLIENT_ID,
    }),
  });
  if (!res.ok) throw new Error('Token refresh failed');
  const refreshed = await res.json();
  refreshed.expires_at = Date.now() + refreshed.expires_in * 1000;
  refreshed.refresh_token = refreshed.refresh_token ?? token.refresh_token;
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(refreshed));
  return refreshed;
}

export function getStoredToken() {
  try {
    return JSON.parse(sessionStorage.getItem(TOKEN_KEY));
  } catch {
    return null;
  }
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);
}
