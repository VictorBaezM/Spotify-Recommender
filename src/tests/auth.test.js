import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor, act } from '@testing-library/react';
import { generateCodeVerifier, generateCodeChallenge } from '../auth/pkce';
import {
  getSpotifyLoginUrl,
  exchangeCodeForToken,
  refreshToken,
  getStoredToken,
  clearToken,
} from '../auth/spotifyAuth';
import { useSpotifyToken } from '../hooks/useSpotifyToken';

vi.mock('../config', () => ({
  SPOTIFY_CLIENT_ID: 'test-client-id',
  REDIRECT_URI: 'http://127.0.0.1:5173/',
  SCOPES: 'user-top-read playlist-modify-public',
}));

describe('PKCE & Spotify Auth', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    global.fetch = vi.fn();
    window.history.replaceState({}, '', '/');
  });

  it('generates URL-safe PKCE verifier and S256 challenge', async () => {
    const verifier = generateCodeVerifier();
    const challenge = await generateCodeChallenge(verifier);
    expect(verifier).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(challenge).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(verifier.length).toBeGreaterThanOrEqual(43);
  });

  it('builds authorize URL with PKCE challenge and OAuth state', async () => {
    const url = new URL(await getSpotifyLoginUrl());
    expect(url.origin + url.pathname).toBe('https://accounts.spotify.com/authorize');
    expect(url.searchParams.get('client_id')).toBe('test-client-id');
    expect(url.searchParams.get('code_challenge_method')).toBe('S256');
    expect(url.searchParams.get('state')).toBe(sessionStorage.getItem('spotify_oauth_state'));
    expect(sessionStorage.getItem('pkce_verifier')).toBeTruthy();
  });

  it('rejects token exchange on OAuth state mismatch', async () => {
    sessionStorage.setItem('pkce_verifier', 'verifier-123');
    sessionStorage.setItem('spotify_oauth_state', 'expected-state');

    await expect(exchangeCodeForToken('auth-code', 'wrong-state')).rejects.toThrow('OAuth state mismatch');
    expect(fetch).not.toHaveBeenCalled();
  });

  it('exchanges code for token and cleans up PKCE/state storage', async () => {
    sessionStorage.setItem('pkce_verifier', 'verifier-123');
    sessionStorage.setItem('spotify_oauth_state', 'valid-state');

    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'abc', refresh_token: 'ref', expires_in: 3600 }),
    });

    const token = await exchangeCodeForToken('auth-code', 'valid-state');
    expect(token.access_token).toBe('abc');
    expect(getStoredToken().access_token).toBe('abc');
    expect(sessionStorage.getItem('pkce_verifier')).toBeNull();
    expect(sessionStorage.getItem('spotify_oauth_state')).toBeNull();
  });

  it('deduplicates concurrent code exchanges for the same OAuth code (React StrictMode safe)', async () => {
    sessionStorage.setItem('pkce_verifier', 'verifier-strict');
    sessionStorage.setItem('spotify_oauth_state', 'state-strict');

    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'strict-tok', refresh_token: 'ref', expires_in: 3600 }),
    });

    const [firstToken, secondToken] = await Promise.all([
      exchangeCodeForToken('single-use-code', 'state-strict'),
      exchangeCodeForToken('single-use-code', 'state-strict'),
    ]);

    expect(firstToken.access_token).toBe('strict-tok');
    expect(secondToken.access_token).toBe('strict-tok');
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('refreshes token preserving existing refresh_token if omitted by Spotify', async () => {
    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'new-abc', expires_in: 3600 }),
    });

    const refreshed = await refreshToken({ access_token: 'old', refresh_token: 'keep-me' });
    expect(refreshed.access_token).toBe('new-abc');
    expect(refreshed.refresh_token).toBe('keep-me');
    clearToken();
    expect(getStoredToken()).toBeNull();
  });

  it('useSpotifyToken exchanges callback code without overwriting pkce_verifier', async () => {
    sessionStorage.setItem('pkce_verifier', 'original-verifier');
    sessionStorage.setItem('spotify_oauth_state', 'state-xyz');
    window.history.replaceState({}, '', '/?code=callback-code&state=state-xyz');

    fetch.mockResolvedValueOnce({
      ok: true,
      json: async () => ({ access_token: 'exchanged-token', refresh_token: 'ref', expires_in: 3600 }),
    });

    const { result } = renderHook(() => useSpotifyToken());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.token?.access_token).toBe('exchanged-token');

    // Confirm original verifier (not overwritten) was sent to Spotify token endpoint
    const [, fetchInit] = fetch.mock.calls[0];
    expect(fetchInit.body.get('code_verifier')).toBe('original-verifier');
    expect(window.location.search).toBe('');
  });

  it('useSpotifyToken surfaces user-friendly message on ?error=access_denied', async () => {
    window.history.replaceState({}, '', '/?error=access_denied&state=abc');

    const { result } = renderHook(() => useSpotifyToken());

    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.token).toBeNull();
    expect(result.current.error).toContain('cancelled');
    expect(window.location.search).toBe('');
  });

  it('useSpotifyToken cleans consumed ?code= from URL on exchange failure and recovers on auth_expired event', async () => {
    sessionStorage.setItem('pkce_verifier', 'original-verifier');
    sessionStorage.setItem('spotify_oauth_state', 'state-xyz');
    window.history.replaceState({}, '', '/?code=bad-code&state=state-xyz');

    fetch.mockResolvedValueOnce({ ok: false, status: 400 });

    const { result } = renderHook(() => useSpotifyToken());
    await waitFor(() => expect(result.current.loading).toBe(false));
    expect(result.current.error).toContain('Token exchange failed');
    expect(window.location.search).toBe('');
  });

  it('useSpotifyToken logout clears stored token', async () => {
    sessionStorage.setItem('spotify_token', JSON.stringify({ access_token: 'tok', expires_at: Date.now() + 3600000 }));
    const { result } = renderHook(() => useSpotifyToken());

    await waitFor(() => expect(result.current.token?.access_token).toBe('tok'));

    act(() => {
      window.dispatchEvent(new Event('spotify_auth_expired'));
    });
    expect(result.current.token).toBeNull();
    expect(result.current.error).toContain('session expired');

    act(() => {
      result.current.logout();
    });
    expect(getStoredToken()).toBeNull();
  });
});
