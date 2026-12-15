import { generateCodeVerifier, generateCodeChallenge } from './pkce';
import { SPOTIFY_CLIENT_ID, REDIRECT_URI, SCOPES } from '../config';

const PKCE_VERIFIER_KEY = 'pkce_verifier';
const OAUTH_STATE_KEY = 'spotify_oauth_state';
const TOKEN_KEY = 'spotify_token';

let inFlightExchangeCode = null;
let inFlightExchangePromise = null;

function generateOAuthState() {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);

  const hexParts = [];
  for (const byteValue of bytes) {
    hexParts.push(byteValue.toString(16).padStart(2, '0'));
  }
  return hexParts.join('');
}

/**
 * Generates PKCE verifier/state in sessionStorage and returns the Spotify authorization URL.
 *
 * @returns {Promise<string>} Fully formed Spotify OAuth authorize URL.
 */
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
    state: state,
    code_challenge_method: 'S256',
    code_challenge: challenge,
  });
  return `https://accounts.spotify.com/authorize?${params}`;
}

/**
 * Redirects the browser to Spotify's official OAuth PKCE login portal.
 *
 * @returns {Promise<void>}
 */
export async function redirectToSpotifyLogin() {
  const authorizeUrl = await getSpotifyLoginUrl();
  window.location.href = authorizeUrl;
}

async function performCodeExchange(code, returnedState) {
  const expectedState = sessionStorage.getItem(OAUTH_STATE_KEY);
  if (expectedState && returnedState !== expectedState) {
    sessionStorage.removeItem(PKCE_VERIFIER_KEY);
    sessionStorage.removeItem(OAUTH_STATE_KEY);
    throw new Error('OAuth state mismatch — please try logging in again.');
  }

  const verifier = sessionStorage.getItem(PKCE_VERIFIER_KEY);
  if (!verifier) {
    throw new Error('PKCE verifier missing — restart login');
  }

  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'authorization_code',
      code: code,
      redirect_uri: REDIRECT_URI,
      client_id: SPOTIFY_CLIENT_ID,
      code_verifier: verifier,
    }),
  });

  if (!response.ok) {
    let detail = '';
    try {
      if (typeof response.json === 'function') {
        const errorBody = await response.json();
        const description = (errorBody && (errorBody.error_description || errorBody.error)) || '';
        if (description) {
          detail = ` (${description})`;
        }
      }
    } catch {
      // Non-JSON or empty error response
    }
    throw new Error(`Token exchange failed: ${response.status}${detail}`);
  }

  const token = await response.json();
  token.expires_at = Date.now() + token.expires_in * 1000;
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(token));
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);
  return token;
}

/**
 * Exchanges an OAuth authorization code for a Spotify access/refresh token pair.
 * Deduplicates concurrent exchanges for the same single-use code (e.g. React StrictMode).
 *
 * @param {string} code - Authorization code returned by Spotify.
 * @param {string|null} [returnedState=null] - OAuth state returned in callback URL.
 * @returns {Promise<object>} Stored Spotify token object with `expires_at`.
 */
export async function exchangeCodeForToken(code, returnedState = null) {
  if (inFlightExchangePromise && inFlightExchangeCode === code) {
    return inFlightExchangePromise;
  }

  inFlightExchangeCode = code;
  const exchangePromise = performCodeExchange(code, returnedState);
  inFlightExchangePromise = exchangePromise;

  try {
    return await exchangePromise;
  } finally {
    if (inFlightExchangePromise === exchangePromise) {
      inFlightExchangeCode = null;
      inFlightExchangePromise = null;
    }
  }
}

/**
 * Refreshes an expiring Spotify access token using its stored refresh token.
 *
 * @param {object} token - Current Spotify token object.
 * @returns {Promise<object>} Updated token object persisted to sessionStorage.
 */
export async function refreshToken(token) {
  const response = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'refresh_token',
      refresh_token: token.refresh_token,
      client_id: SPOTIFY_CLIENT_ID,
    }),
  });

  if (!response.ok) {
    throw new Error('Token refresh failed');
  }

  const refreshed = await response.json();
  refreshed.expires_at = Date.now() + refreshed.expires_in * 1000;
  refreshed.refresh_token = refreshed.refresh_token ?? token.refresh_token;
  sessionStorage.setItem(TOKEN_KEY, JSON.stringify(refreshed));
  return refreshed;
}

/**
 * Reads the persisted Spotify token from sessionStorage.
 *
 * @returns {object|null}
 */
export function getStoredToken() {
  try {
    return JSON.parse(sessionStorage.getItem(TOKEN_KEY));
  } catch {
    return null;
  }
}

/**
 * Clears all stored OAuth tokens, verifiers, and state from sessionStorage.
 */
export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
  sessionStorage.removeItem(PKCE_VERIFIER_KEY);
  sessionStorage.removeItem(OAUTH_STATE_KEY);
}
