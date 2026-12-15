const SPOTIFY_IFRAME_API_SRC = 'https://open.spotify.com/embed/iframe-api/v1';

let cachedApiPromise = null;
let resolvedIframeApi = null;

function isTestEnvironment() {
  if (typeof navigator === 'undefined') {
    return true;
  }
  return Boolean(navigator.userAgent && navigator.userAgent.includes('jsdom'));
}

/**
 * Loads Spotify's official Embed IFrame API script once and resolves with the
 * `IFrameAPI` factory used to programmatically control playback (`play`, `togglePlay`, `loadUri`).
 * Returns `null` in non-browser or jsdom test environments so callers can fall back cleanly.
 *
 * @returns {Promise<object|null>}
 */
export function loadSpotifyIframeApi() {
  if (resolvedIframeApi) {
    return Promise.resolve(resolvedIframeApi);
  }
  if (typeof window === 'undefined' || typeof document === 'undefined' || isTestEnvironment()) {
    return Promise.resolve(null);
  }
  if (cachedApiPromise) {
    return cachedApiPromise;
  }

  cachedApiPromise = new Promise(function initSpotifyIframeApi(resolve) {
    const previousReady = window.onSpotifyIframeApiReady;

    window.onSpotifyIframeApiReady = function handleSpotifyIframeApiReady(IFrameAPI) {
      resolvedIframeApi = IFrameAPI;
      if (typeof previousReady === 'function') {
        try {
          previousReady(IFrameAPI);
        } catch {
          // Ignore third-party callback errors
        }
      }
      resolve(IFrameAPI);
    };

    const existingScript = document.querySelector(`script[src="${SPOTIFY_IFRAME_API_SRC}"]`);
    if (!existingScript) {
      const script = document.createElement('script');
      script.src = SPOTIFY_IFRAME_API_SRC;
      script.async = true;
      script.onerror = function handleScriptLoadError() {
        cachedApiPromise = null;
        resolve(null);
      };
      document.head.appendChild(script);
    }
  });

  return cachedApiPromise;
}

/**
 * Preloads the Spotify Embed IFrame API script in the background so the first
 * track play click can create a controller immediately without script-load latency.
 */
export function preloadSpotifyIframeApi() {
  loadSpotifyIframeApi();
}
