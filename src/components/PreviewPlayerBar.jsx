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

function getTrackArtwork(track) {
  const images = track && track.album && Array.isArray(track.album.images) ? track.album.images : [];
  if (images[1] && images[1].url) {
    return images[1].url;
  }
  if (images[0] && images[0].url) {
    return images[0].url;
  }
  return null;
}

function formatTimeMs(milliseconds) {
  if (typeof milliseconds !== 'number' || Number.isNaN(milliseconds) || milliseconds < 0) {
    return '0:00';
  }
  const totalSeconds = Math.floor(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/**
 * Custom-designed bottom web player matching the app's circular-disc studio aesthetic,
 * driven under the hood by Spotify's official Embed IFrame API (`play`, `togglePlay`,
 * `loadUri`, `seek`, and live `playback_update` events). Integrates track artwork,
 * Prev/Play-Pause/Next transport, scrubbable progress bar, Liked Songs heart,
 * Playlist Picker trigger, and Open-in-Spotify link into one cohesive player bar.
 *
 * @param {{
 *   track: object|null,
 *   playNonce: number,
 *   playAction: 'play' | 'toggle',
 *   queueIndex: number,
 *   queueLength: number,
 *   isLiked: boolean,
 *   isLikePending: boolean,
 *   disableEscape?: boolean,
 *   onPlaybackStateChange?: Function,
 *   onToggleLike: Function,
 *   onOpenPlaylistPicker: Function,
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
  isLiked,
  isLikePending,
  disableEscape = false,
  onPlaybackStateChange,
  onToggleLike,
  onOpenPlaylistPicker,
  onPrevious,
  onNext,
  onClose,
}) {
  const engineHostRef = useRef(null);
  const controllerRef = useRef(null);
  const controllerReadyRef = useRef(false);
  const loadedUriRef = useRef(null);
  const pendingCommandRef = useRef(null);
  const onPlaybackChangeRef = useRef(onPlaybackStateChange);
  const activeTrackIdRef = useRef(track ? track.id : null);

  const [playback, setPlayback] = useState({
    trackId: null,
    isPlaying: false,
    isBuffering: true,
    positionMs: 0,
    durationMs: 0,
  });

  useEffect(function syncActiveTrackIdRef() {
    activeTrackIdRef.current = track ? track.id : null;
  }, [track]);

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

  const trackId = track ? track.id : null;
  const trackUri = getTrackUri(track);
  const isTrackActive = Boolean(trackUri);

  // Mount and tear down the headless Spotify EmbedController audio engine
  useEffect(function manageAudioEngineLifecycle() {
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

    async function mountAudioEngine() {
      const iframeApi = await loadSpotifyIframeApi();
      if (cancelled || !iframeApi || !engineHostRef.current) {
        if (!cancelled) {
          setPlayback(function markFallbackReady(previous) {
            return {
              ...previous,
              isBuffering: false,
            };
          });
        }
        return;
      }

      const mountTarget = document.createElement('div');
      engineHostRef.current.innerHTML = '';
      engineHostRef.current.appendChild(mountTarget);

      const initialUri = pendingCommandRef.current ? pendingCommandRef.current.uri : trackUri;
      loadedUriRef.current = initialUri;

      iframeApi.createController(
        mountTarget,
        {
          width: 300,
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

          embedController.addListener('ready', function handleEngineReady() {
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
            const data = event.data;
            const isPlayingNow = !data.isPaused;
            const nextDuration = typeof data.duration === 'number' && data.duration > 0 ? data.duration : 0;
            const nextPosition = typeof data.position === 'number' && data.position >= 0 ? data.position : 0;

            setPlayback(function applyPlaybackUpdate() {
              return {
                trackId: activeTrackIdRef.current,
                isPlaying: isPlayingNow,
                isBuffering: Boolean(data.isBuffering),
                positionMs: nextPosition,
                durationMs: nextDuration,
              };
            });

            if (typeof onPlaybackChangeRef.current === 'function') {
              onPlaybackChangeRef.current(isPlayingNow);
            }
          });
        }
      );
    }

    mountAudioEngine();

    return function destroyAudioEngine() {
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
    // Intentionally scoped to open/close dock lifecycle; track switches use loadUri() below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isTrackActive]);

  // Execute track load, play, or togglePlay commands on the active engine
  useEffect(function dispatchEngineCommand() {
    if (!trackUri || !trackId) {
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
  }, [trackId, trackUri, playNonce, playAction]);

  if (!track) {
    return null;
  }

  const trackName = track.name || 'Unknown Track';
  const artistName = getArtistLabel(track);
  const albumArt = getTrackArtwork(track);
  const spotifyUrl = track.external_urls && track.external_urls.spotify ? track.external_urls.spotify : null;
  const canNavigate = queueLength > 1;

  const isPlaybackForTrack = playback.trackId === trackId;
  const isPlaying = isPlaybackForTrack && playback.isPlaying;
  const isBuffering = isPlaybackForTrack ? (playback.isBuffering && !isPlaying) : false;
  const durationMs = (isPlaybackForTrack && playback.durationMs > 0) ? playback.durationMs : (track.duration_ms || 30000);
  const rawPositionMs = isPlaybackForTrack ? playback.positionMs : 0;
  const clampedPositionMs = Math.min(rawPositionMs, durationMs);
  const progressPercent = durationMs > 0 ? Math.min(100, (clampedPositionMs / durationMs) * 100) : 0;
  const isShortPreview = isPlaybackForTrack && playback.durationMs > 0 && playback.durationMs <= 35000;

  function handlePlayPauseClick() {
    const controller = controllerRef.current;
    if (!controller || !controllerReadyRef.current) {
      return;
    }
    controller.togglePlay();
  }

  function handleSeekChange(event) {
    const nextMs = Number(event.target.value);
    if (Number.isNaN(nextMs)) {
      return;
    }
    setPlayback(function setOptimisticPosition(previous) {
      return {
        ...previous,
        trackId: trackId,
        positionMs: nextMs,
      };
    });
    const controller = controllerRef.current;
    if (controller && controllerReadyRef.current && typeof controller.seek === 'function') {
      controller.seek(Math.floor(nextMs / 1000));
    }
  }

  function handleLikeClick() {
    onToggleLike(track);
  }

  function handlePlaylistClick() {
    onOpenPlaylistPicker([track]);
  }

  const heartTone = isLiked
    ? 'text-emerald-400 bg-emerald-500/12 hover:bg-emerald-500/20'
    : 'text-neutral-400 hover:text-white hover:bg-white/[0.08]';

  return (
    <>
      {/* Hidden off-layer Spotify Embed IFrame API audio engine (kept at 300x80 so Chrome never throttles playback) */}
      <div
        ref={engineHostRef}
        aria-hidden="true"
        className="fixed bottom-0 right-0 w-[300px] h-[80px] opacity-0 pointer-events-none -z-10 overflow-hidden"
      />

      <aside
        aria-label="Track preview player"
        className="fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#0d0f13]/95 backdrop-blur-2xl shadow-[0_-14px_44px_rgba(0,0,0,0.72)] animate-slideUp"
      >
        <div className="max-w-6xl mx-auto px-4 sm:px-6 py-3 grid grid-cols-1 md:grid-cols-12 items-center gap-3 md:gap-4">
          {/* Left Zone: Circular Album Cover + Track Metadata */}
          <div className="md:col-span-4 flex items-center justify-between md:justify-start gap-3 min-w-0">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <div
                className={`relative w-12 h-12 rounded-full overflow-hidden bg-neutral-900 shrink-0 transition-all duration-300 ${
                  isPlaying ? 'ring-2 ring-emerald-400/80 shadow-lg shadow-emerald-500/15' : 'ring-1 ring-white/15'
                }`}
              >
                {albumArt ? (
                  <img src={albumArt} alt={trackName} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-neutral-500 text-base">♫</div>
                )}
              </div>

              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2 min-w-0">
                  <p className="text-sm font-bold text-white truncate leading-snug">{trackName}</p>
                  {isShortPreview && (
                    <span className="hidden sm:inline-block px-1.5 py-0.5 rounded-full bg-white/[0.07] text-[9px] font-mono uppercase tracking-wider text-neutral-400 shrink-0">
                      Preview
                    </span>
                  )}
                </div>
                <p className="text-xs text-neutral-400 truncate mt-0.5">{artistName}</p>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="md:hidden w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer shrink-0"
              aria-label={`Close preview for ${trackName} (mobile)`}
            >
              ✕
            </button>
          </div>

          {/* Center Zone: Integrated Prev / Play-Pause / Next + Scrubbable Progress Bar */}
          <div className="md:col-span-5 flex flex-col items-center gap-1.5 w-full">
            <div className="flex items-center justify-center gap-4">
              <button
                type="button"
                onClick={onPrevious}
                disabled={!canNavigate}
                className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                aria-label="Preview previous track"
                title="Previous track"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M6 6h2v12H6zm3.5 6l8.5 6V6z" />
                </svg>
              </button>

              <button
                type="button"
                onClick={handlePlayPauseClick}
                aria-label={isPlaying ? `Pause ${trackName}` : `Play ${trackName}`}
                title={isPlaying ? 'Pause' : 'Play'}
                className="w-9 h-9 rounded-full bg-white hover:bg-neutral-200 text-neutral-950 flex items-center justify-center shadow-md transition-transform hover:scale-105 active:scale-95 cursor-pointer"
              >
                {isBuffering ? (
                  <span className="w-4 h-4 border-2 border-neutral-950/25 border-t-neutral-950 rounded-full animate-spin"></span>
                ) : isPlaying ? (
                  <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                    <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                  </svg>
                ) : (
                  <svg className="w-4 h-4 fill-current ml-0.5" viewBox="0 0 24 24">
                    <path d="M8 5v14l11-7z" />
                  </svg>
                )}
              </button>

              <button
                type="button"
                onClick={onNext}
                disabled={!canNavigate}
                className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-300 hover:text-white disabled:opacity-30 disabled:cursor-not-allowed flex items-center justify-center transition-all active:scale-95 cursor-pointer"
                aria-label="Preview next track"
                title="Next track"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M6 18l8.5-6L6 6v12zM16 6v12h2V6h-2z" />
                </svg>
              </button>
            </div>

            <div className="w-full flex items-center gap-2.5">
              <span className="text-[10px] font-mono text-neutral-400 tabular-nums w-8 text-right shrink-0">
                {formatTimeMs(clampedPositionMs)}
              </span>

              <div className="relative flex-1 h-4 flex items-center group/scrubber">
                <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
                  <div
                    className="h-full rounded-full bg-white group-hover/scrubber:bg-emerald-400 transition-colors"
                    style={{ width: `${progressPercent}%` }}
                  ></div>
                </div>
                <input
                  id="preview-player-seek"
                  name="preview-player-seek"
                  type="range"
                  min={0}
                  max={durationMs}
                  step={1000}
                  value={clampedPositionMs}
                  onChange={handleSeekChange}
                  aria-label="Seek track position"
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                />
              </div>

              <span className="text-[10px] font-mono text-neutral-400 tabular-nums w-8 shrink-0">
                {formatTimeMs(durationMs)}
              </span>
            </div>
          </div>

          {/* Right Zone: Queue Counter + Like / Playlist / Open in Spotify / Close */}
          <div className="md:col-span-3 flex items-center justify-between md:justify-end gap-1.5 shrink-0">
            {queueLength > 0 && queueIndex >= 0 && (
              <span className="text-[11px] font-mono text-neutral-500 tabular-nums mr-1">
                {queueIndex + 1} / {queueLength}
              </span>
            )}

            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={handleLikeClick}
                disabled={isLikePending}
                aria-pressed={isLiked}
                aria-label={isLiked ? `Remove ${trackName} from Liked Songs` : `Save ${trackName} to Liked Songs`}
                title={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
                className={`w-8 h-8 rounded-full flex items-center justify-center transition-all active:scale-95 cursor-pointer disabled:opacity-50 ${heartTone}`}
              >
                <svg
                  className={`w-4 h-4 ${isLiked ? 'fill-emerald-400 stroke-emerald-400 animate-heartPop' : 'fill-none stroke-current'}`}
                  viewBox="0 0 24 24"
                  strokeWidth="2"
                >
                  <path strokeLinecap="round" strokeLinejoin="round" d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
                </svg>
              </button>

              <button
                type="button"
                onClick={handlePlaylistClick}
                aria-label={`Add ${trackName} to a playlist`}
                title="Add to playlist"
                className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-neutral-300 hover:text-white flex items-center justify-center transition-all active:scale-95 cursor-pointer"
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
              </button>

              {spotifyUrl && (
                <a
                  href={spotifyUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`Open ${trackName} on Spotify`}
                  title="Open full track in Spotify"
                  className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
                >
                  <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                  </svg>
                </a>
              )}

              <button
                type="button"
                onClick={onClose}
                className="hidden md:flex w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white items-center justify-center text-xs font-bold transition-colors cursor-pointer ml-1"
                aria-label={`Close preview for ${trackName}`}
                title="Close player (Esc)"
              >
                ✕
              </button>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
