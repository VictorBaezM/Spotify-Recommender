import { useEffect, useRef, useState } from 'react';
import { loadSpotifyIframeApi } from '../api/spotifyEmbedApi';

function getTrackUri(track) {
  if (!track) {
    return null;
  }
  if (track.uri) {
    return track.uri;
  }
  if (track.id) {
    return `spotify:track:${track.id}`;
  }
  return null;
}

function getArtistLabel(track) {
  if (!track || !Array.isArray(track.artists) || track.artists.length === 0) {
    return 'Unknown Artist';
  }
  const names = [];
  for (const artist of track.artists) {
    if (artist && artist.name) {
      names.push(artist.name);
    }
  }
  return names.length > 0 ? names.join(', ') : 'Unknown Artist';
}

/**
 * Streamlined sticky bottom preview dock powered by Spotify's official Embed IFrame API
 * so clicking any track plays immediately, with symmetrical Previous/Next controls flanking
 * the native Spotify player and zero redundant buttons.
 *
 * @param {{
 *   track: object|null,
 *   playNonce: number,
 *   playAction: 'play' | 'toggle',
 *   queueIndex: number,
 *   queueLength: number,
 *   disableEscape?: boolean,
 *   onPlaybackStateChange?: Function,
 *   onPrevious: Function,
 *   onNext: Function,
 *   onClose: Function,
 * }} props
 */
export function PreviewPlayerBar({
  track,
  playNonce,
  playAction,
  queueIndex,
  queueLength,
  disableEscape = false,
  onPlaybackStateChange,
  onPrevious,
  onNext,
  onClose,
}) {
  const hostRef = useRef(null);
  const controllerRef = useRef(null);
  const controllerReadyRef = useRef(false);
  const loadedUriRef = useRef(null);
  const pendingCommandRef = useRef(null);
  const onPlaybackChangeRef = useRef(onPlaybackStateChange);
  const [useStaticFallback, setUseStaticFallback] = useState(false);

  useEffect(function syncPlaybackCallbackRef() {
    onPlaybackChangeRef.current = onPlaybackStateChange;
  }, [onPlaybackStateChange]);

  useEffect(function registerEscapeToClosePlayer() {
    if (!track || disableEscape) {
      return undefined;
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return function unregisterEscapeToClosePlayer() {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [track, disableEscape, onClose]);

  const trackUri = getTrackUri(track);
  const isTrackActive = Boolean(trackUri);

  // Create and manage the Spotify EmbedController lifecycle while the dock is open
  useEffect(function manageEmbedControllerLifecycle() {
    if (!isTrackActive) {
      if (controllerRef.current) {
        try {
          controllerRef.current.destroy();
        } catch {
          // Ignore controller teardown errors
        }
        controllerRef.current = null;
      }
      controllerReadyRef.current = false;
      loadedUriRef.current = null;
      pendingCommandRef.current = null;
      if (typeof onPlaybackChangeRef.current === 'function') {
        onPlaybackChangeRef.current(false);
      }
      return undefined;
    }

    let cancelled = false;

    async function mountController() {
      const iframeApi = await loadSpotifyIframeApi();
      if (cancelled) {
        return;
      }
      if (!iframeApi || !hostRef.current) {
        setUseStaticFallback(true);
        return;
      }

      setUseStaticFallback(false);

      // Mount into a fresh child node so Spotify's DOM replacement never breaks React's container ref
      const mountTarget = document.createElement('div');
      hostRef.current.innerHTML = '';
      hostRef.current.appendChild(mountTarget);

      const initialUri = pendingCommandRef.current ? pendingCommandRef.current.uri : trackUri;
      loadedUriRef.current = initialUri;

      iframeApi.createController(
        mountTarget,
        {
          width: '100%',
          height: 80,
          uri: initialUri,
          theme: '0',
        },
        function handleControllerCreated(embedController) {
          if (cancelled) {
            try {
              embedController.destroy();
            } catch {
              // Ignore
            }
            return;
          }

          controllerRef.current = embedController;

          embedController.addListener('ready', function handleControllerReady() {
            if (cancelled) {
              return;
            }
            controllerReadyRef.current = true;
            const pending = pendingCommandRef.current;
            pendingCommandRef.current = null;

            if (pending && pending.uri && pending.uri !== loadedUriRef.current) {
              loadedUriRef.current = pending.uri;
              embedController.loadUri(pending.uri);
            }
            if (!pending || pending.action === 'play') {
              embedController.play();
            } else if (pending.action === 'toggle') {
              embedController.togglePlay();
            }
          });

          embedController.addListener('playback_update', function handlePlaybackUpdate(event) {
            if (cancelled || !event || !event.data) {
              return;
            }
            const isPlayingNow = !event.data.isPaused;
            if (typeof onPlaybackChangeRef.current === 'function') {
              onPlaybackChangeRef.current(isPlayingNow);
            }
          });
        }
      );
    }

    mountController();

    return function destroyEmbedController() {
      cancelled = true;
      if (controllerRef.current) {
        try {
          controllerRef.current.destroy();
        } catch {
          // Ignore teardown errors
        }
        controllerRef.current = null;
      }
      controllerReadyRef.current = false;
      loadedUriRef.current = null;
      pendingCommandRef.current = null;
    };
    // Intentionally tied only to open/closed dock lifecycle; track switches use loadUri() below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTrackActive]);

  // Execute play / track switch / togglePlay commands on the active controller
  useEffect(function dispatchPlaybackCommand() {
    if (!trackUri) {
      return;
    }

    const controller = controllerRef.current;
    if (!controller || !controllerReadyRef.current) {
      pendingCommandRef.current = { uri: trackUri, action: playAction };
      return;
    }

    if (loadedUriRef.current !== trackUri) {
      loadedUriRef.current = trackUri;
      controller.loadUri(trackUri);
      controller.play();
      return;
    }

    if (playAction === 'toggle') {
      controller.togglePlay();
    } else {
      controller.play();
    }
  }, [trackUri, playNonce, playAction]);

  if (!track) {
    return null;
  }

  const trackName = track.name || 'Unknown Track';
  const artistName = getArtistLabel(track);
  const canNavigate = queueLength > 1;

  return (
    <aside
      aria-label="Track preview player"
      className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#0d0f13]/95 backdrop-blur-2xl shadow-[0_-12px_40px_rgba(0,0,0,0.65)] animate-slideUp"
    >
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-2.5 flex items-center justify-center gap-3">
        <button
          type="button"
          onClick={onPrevious}
          disabled={!canNavigate}
          className="hidden sm:flex w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 text-neutral-200 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed items-center justify-center transition-all cursor-pointer shrink-0"
          aria-label="Preview previous track"
          title="Previous track"
        >
          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
            <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
          </svg>
        </button>

        <div className="flex-1 min-w-0 max-w-2xl">
          <div className="rounded-xl overflow-hidden bg-[#16191e] border border-white/10 h-[80px]">
            {useStaticFallback ? (
              <iframe
                key={track.id}
                src={`https://open.spotify.com/embed/track/${track.id}?utm_source=generator&theme=0`}
                width="100%"
                height="80"
                frameBorder="0"
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                title={`${trackName} by ${artistName}`}
                className="block w-full h-[80px]"
              />
            ) : (
              <div
                ref={hostRef}
                aria-label={`${trackName} by ${artistName}`}
                className="w-full h-[80px]"
              />
            )}
          </div>

          <div className="flex sm:hidden items-center justify-between pt-2 px-1">
            <button
              type="button"
              onClick={onPrevious}
              disabled={!canNavigate}
              className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs font-semibold text-neutral-200 disabled:opacity-35 cursor-pointer"
              aria-label="Preview previous track (mobile)"
            >
              ⏮ Prev
            </button>
            {queueLength > 0 && queueIndex >= 0 && (
              <span className="text-[11px] font-mono text-neutral-400">
                {queueIndex + 1} / {queueLength}
              </span>
            )}
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onNext}
                disabled={!canNavigate}
                className="px-3 py-1 rounded-full bg-white/[0.06] border border-white/10 text-xs font-semibold text-neutral-200 disabled:opacity-35 cursor-pointer"
                aria-label="Preview next track (mobile)"
              >
                Next ⏭
              </button>
              <button
                type="button"
                onClick={onClose}
                className="w-7 h-7 rounded-full bg-white/[0.06] text-neutral-300 flex items-center justify-center text-xs font-bold cursor-pointer"
                aria-label={`Close preview for ${trackName} (mobile)`}
              >
                ✕
              </button>
            </div>
          </div>
        </div>

        <button
          type="button"
          onClick={onNext}
          disabled={!canNavigate}
          className="hidden sm:flex w-10 h-10 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 text-neutral-200 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed items-center justify-center transition-all cursor-pointer shrink-0"
          aria-label="Preview next track"
          title="Next track"
        >
          <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
            <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
          </svg>
        </button>

        <div className="hidden sm:flex items-center gap-2 pl-1 shrink-0">
          {queueLength > 0 && queueIndex >= 0 && (
            <span className="text-[11px] font-mono text-neutral-400 tabular-nums min-w-[3.25rem] text-center">
              {queueIndex + 1} / {queueLength}
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/15 text-neutral-400 hover:text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer"
            aria-label={`Close preview for ${trackName}`}
            title="Close preview (Esc)"
          >
            ✕
          </button>
        </div>
      </div>
    </aside>
  );
}
