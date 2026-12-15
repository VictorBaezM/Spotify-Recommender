import { useEffect, useState, useMemo, useCallback } from 'react';
import { preloadSpotifyIframeApi } from './api/spotifyEmbedApi';
import { useSpotifyToken } from './hooks/useSpotifyToken';
import { usePipeline } from './hooks/usePipeline';
import { useRateLimitCooldown } from './hooks/useRateLimitCooldown';
import { usePlaylistSync } from './hooks/usePlaylistSync';
import { useInstantFavorites } from './hooks/useInstantFavorites';
import { useToasts } from './hooks/useToasts';
import { useLikedTracks } from './hooks/useLikedTracks';
import { useUserPlaylists } from './hooks/useUserPlaylists';
import { LoginScreen } from './components/LoginScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { RecommendationGrid } from './components/RecommendationGrid';
import { ErrorBanner } from './components/ErrorBanner';
import { InstantFavorites } from './components/InstantFavorites';
import { CustomArtistSelector } from './components/CustomArtistSelector';
import { PreviewPlayerBar } from './components/PreviewPlayerBar';
import { PlaylistPickerModal } from './components/PlaylistPickerModal';
import { ToastContainer } from './components/ToastContainer';

function formatCooldownText(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  return `Cooldown: ${minutes}:${remainder}`;
}

function getCustomActionLabel(cooldown, selectedCount, recommendationCount) {
  if (cooldown > 0) {
    return formatCooldownText(cooldown);
  }
  if (selectedCount === 0) {
    return 'Select at least 1 artist';
  }
  if (recommendationCount > 0) {
    return 'Update Custom Blend';
  }
  return 'Generate Recommendations';
}

function getCustomActionButtonClasses(cooldown, selectedCount) {
  const baseClasses = 'px-7 py-3 rounded-full font-bold text-xs uppercase tracking-wider transition-all duration-200 flex items-center justify-center gap-2';
  if (cooldown > 0 || selectedCount === 0) {
    return `${baseClasses} bg-white/[0.06] border border-white/10 text-neutral-500 cursor-not-allowed select-none`;
  }
  return `${baseClasses} bg-emerald-500 hover:bg-emerald-400 text-neutral-950 hover:scale-[1.02] active:scale-[0.98] shadow-lg shadow-emerald-500/15 cursor-pointer`;
}

function getVisibleWarnings(warnings, syncError, dismissedWarnings) {
  const combined = syncError ? [...warnings, syncError] : warnings;
  const visible = [];
  for (const warningText of combined) {
    if (!dismissedWarnings.includes(warningText)) {
      visible.push(warningText);
    }
  }
  return visible;
}

function findTrackIndexInQueue(queue, trackId) {
  if (!Array.isArray(queue) || !trackId) {
    return -1;
  }
  for (let index = 0; index < queue.length; index += 1) {
    if (queue[index] && queue[index].id === trackId) {
      return index;
    }
  }
  return -1;
}

/**
 * Root application component coordinating Spotify authentication, Auto Profile vs. Custom Blend
 * discovery, unified docked preview playback, one-click Liked Songs, playlist picker curation,
 * and Heavy Rotation companion listening.
 */
function App() {
  const { token, tokenRef, loading: tokenLoading, error: tokenError, login, logout } = useSpotifyToken();
  const {
    run,
    abort,
    step,
    progress,
    recommendations,
    seedArtists,
    error: pipelineError,
    warnings,
    logs,
    PIPELINE_STEPS,
  } = usePipeline(tokenRef);
  const cooldown = useRateLimitCooldown();
  const { exportedPlaylistId, isExporting, syncError, syncNow } = usePlaylistSync(
    token,
    tokenRef,
    recommendations,
    seedArtists
  );
  const { tracks: instantTracks, loading: instantLoading } = useInstantFavorites(token, tokenRef);
  const { toasts, addToast, dismissToast } = useToasts();

  const allDisplayedTracks = useMemo(function combineDisplayedTracks() {
    return [...recommendations, ...instantTracks];
  }, [recommendations, instantTracks]);

  const {
    likedMap,
    pendingMap: pendingLikeMap,
    needsScopeUpgrade,
    toggleLike,
    likeTracksBatch,
  } = useLikedTracks(token, tokenRef, allDisplayedTracks, addToast, login);

  const {
    playlists: userPlaylists,
    loading: playlistsLoading,
    savingPlaylistId,
    isCreating: isCreatingPlaylist,
    addedTrackMap,
    loadPlaylists,
    addTracksToExistingPlaylist,
    createAndPopulatePlaylist,
  } = useUserPlaylists(token, tokenRef, addToast);

  const [timeRange, setTimeRange] = useState('medium_term');
  const [mode, setMode] = useState('auto');
  const [customArtists, setCustomArtists] = useState([]);
  const [dismissedWarnings, setDismissedWarnings] = useState([]);
  const [favoritesOpen, setFavoritesOpen] = useState(false);

  const [previewState, setPreviewState] = useState({
    track: null,
    queue: [],
    playNonce: 0,
    playAction: 'play',
  });
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [playlistPickerTracks, setPlaylistPickerTracks] = useState([]);

  useEffect(function preloadEmbedApiWhenLoggedIn() {
    if (token) {
      preloadSpotifyIframeApi();
    }
  }, [token]);

  useEffect(function runAutoPipeline() {
    if (token && mode === 'auto') {
      run(timeRange);
    }
    return function cancelActivePipeline() {
      abort();
    };
  }, [token, timeRange, mode, run, abort]);

  useEffect(function registerEscapeToCloseFavoritesDrawer() {
    if (!favoritesOpen || playlistPickerTracks.length > 0) {
      return undefined;
    }

    function handleDrawerKeyDown(event) {
      if (event.key === 'Escape') {
        setFavoritesOpen(false);
      }
    }

    window.addEventListener('keydown', handleDrawerKeyDown);
    return function unregisterDrawerEscape() {
      window.removeEventListener('keydown', handleDrawerKeyDown);
    };
  }, [favoritesOpen, playlistPickerTracks.length]);

  function handleAddCustomArtist(artist) {
    setCustomArtists(function addIfNew(previous) {
      if (previous.length >= 5) {
        return previous;
      }
      for (const existing of previous) {
        if (existing.id === artist.id) {
          return previous;
        }
      }
      return [...previous, artist];
    });
  }

  function handleRemoveCustomArtist(artistId) {
    setCustomArtists(function filterRemoved(previous) {
      const remaining = [];
      for (const artist of previous) {
        if (artist.id !== artistId) {
          remaining.push(artist);
        }
      }
      return remaining;
    });
  }

  function handleDismissWarning(warningToDismiss) {
    setDismissedWarnings(function appendDismissed(previous) {
      if (previous.includes(warningToDismiss)) {
        return previous;
      }
      return [...previous, warningToDismiss];
    });
  }

  function handleRetry() {
    setDismissedWarnings([]);
    const seeds = mode === 'custom' ? customArtists : null;
    run(timeRange, seeds);
  }

  function handleChangeTimeRange(nextRange) {
    setDismissedWarnings([]);
    setTimeRange(nextRange);
  }

  function handleSwitchMode(nextMode) {
    if (nextMode === mode) {
      return;
    }
    setDismissedWarnings([]);
    if (nextMode === 'custom') {
      abort();
    }
    setMode(nextMode);
  }

  function handleSelectAutoMode() {
    handleSwitchMode('auto');
  }

  function handleSelectCustomMode() {
    handleSwitchMode('custom');
  }

  function handleToggleFavoritesDrawer() {
    setFavoritesOpen(function flipDrawer(previous) {
      return !previous;
    });
  }

  function handleCloseFavoritesDrawer() {
    setFavoritesOpen(false);
  }

  const handlePreviewTrack = useCallback(function openTrackInDockedPlayer(track, queue) {
    if (!track || !track.id) {
      return;
    }
    setPreviewState(function updatePreviewTarget(previous) {
      const isSameTrack = Boolean(previous.track && previous.track.id === track.id);
      return {
        track: track,
        queue: Array.isArray(queue) && queue.length > 0 ? queue : [track],
        playNonce: previous.playNonce + 1,
        playAction: isSameTrack ? 'toggle' : 'play',
      };
    });
  }, []);

  const handleClosePreview = useCallback(function closeDockedPlayer() {
    setPreviewState({ track: null, queue: [], playNonce: 0, playAction: 'play' });
    setIsPreviewPlaying(false);
  }, []);

  const handlePreviousPreview = useCallback(function previewPreviousTrack() {
    setPreviewState(function moveBackward(previous) {
      if (!previous.track || previous.queue.length <= 1) {
        return previous;
      }
      const currentIndex = findTrackIndexInQueue(previous.queue, previous.track.id);
      const nextIndex = currentIndex <= 0 ? previous.queue.length - 1 : currentIndex - 1;
      return {
        ...previous,
        track: previous.queue[nextIndex],
        playNonce: previous.playNonce + 1,
        playAction: 'play',
      };
    });
  }, []);

  const handleNextPreview = useCallback(function previewNextTrack() {
    setPreviewState(function moveForward(previous) {
      if (!previous.track || previous.queue.length <= 1) {
        return previous;
      }
      const currentIndex = findTrackIndexInQueue(previous.queue, previous.track.id);
      const nextIndex = (currentIndex + 1) % previous.queue.length;
      return {
        ...previous,
        track: previous.queue[nextIndex],
        playNonce: previous.playNonce + 1,
        playAction: 'play',
      };
    });
  }, []);

  const handleOpenPlaylistPicker = useCallback(function openPickerForTracks(tracksToAdd) {
    if (Array.isArray(tracksToAdd) && tracksToAdd.length > 0) {
      setPlaylistPickerTracks(tracksToAdd);
    }
  }, []);

  const handleClosePlaylistPicker = useCallback(function closePickerModal() {
    setPlaylistPickerTracks([]);
  }, []);

  if (tokenLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen text-gray-200">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin"></div>
          <p className="text-xs uppercase tracking-widest text-neutral-400 font-semibold font-mono animate-pulse">
            Connecting to Spotify...
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="min-h-screen text-gray-200 py-12">
        <LoginScreen onLogin={login} error={tokenError} />
      </div>
    );
  }

  const isPipelineRunning = step >= 0;
  const visibleWarnings = getVisibleWarnings(warnings, syncError, dismissedWarnings);
  const autoButtonClass = mode === 'auto'
    ? 'bg-emerald-500 text-neutral-950 shadow-sm'
    : 'text-neutral-400 hover:text-white';
  const customButtonClass = mode === 'custom'
    ? 'bg-emerald-500 text-neutral-950 shadow-sm'
    : 'text-neutral-400 hover:text-white';

  const activePreviewTrack = previewState.track;
  const activePreviewTrackId = activePreviewTrack ? activePreviewTrack.id : null;
  const previewQueueIndex = findTrackIndexInQueue(previewState.queue, activePreviewTrackId);
  const mainBottomPadding = activePreviewTrack ? 'pb-40 lg:pb-32' : 'pb-12';

  return (
    <div className="min-h-screen text-gray-200 flex flex-col">
      <header className="sticky top-0 z-30 bg-[#0b0c0e]/85 backdrop-blur-xl border-b border-white/[0.07] py-3.5 px-4 sm:px-6 lg:px-10">
        <div className="max-w-6xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 rounded-full bg-emerald-500 text-neutral-950 font-extrabold text-base flex items-center justify-center shadow-md shadow-emerald-500/20">
              ♫
            </span>
            <span className="text-base sm:text-lg font-extrabold text-white tracking-tight">
              Spotify Recommender
            </span>
          </div>

          <div className="inline-flex rounded-xl p-1 bg-[#14171c] border border-white/10" role="group" aria-label="Discovery Mode">
            <button
              type="button"
              onClick={handleSelectAutoMode}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${autoButtonClass}`}
            >
              Auto Profile
            </button>
            <button
              type="button"
              onClick={handleSelectCustomMode}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-all cursor-pointer ${customButtonClass}`}
            >
              Custom Blend
            </button>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleToggleFavoritesDrawer}
              aria-expanded={favoritesOpen}
              className={`px-3 py-1.5 rounded-full text-xs font-semibold border transition-all flex items-center gap-1.5 cursor-pointer ${
                favoritesOpen
                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                  : 'bg-white/[0.04] hover:bg-white/10 border-white/10 text-neutral-200 hover:text-white'
              }`}
            >
              <span className="text-emerald-400">⚡</span>
              <span className="hidden sm:inline">Heavy Rotation</span>
              {instantTracks.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-full bg-white/10 font-mono text-[10px] text-neutral-300">
                  {instantTracks.length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={logout}
              className="px-3.5 py-1.5 text-xs font-semibold rounded-full border border-white/10 hover:border-white/25 bg-white/[0.04] hover:bg-white/10 text-neutral-300 hover:text-white transition-all cursor-pointer"
              aria-label="Log out of Spotify"
            >
              Log Out
            </button>
          </div>
        </div>
      </header>

      <main className={`flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 ${mainBottomPadding}`}>
        {needsScopeUpgrade && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border border-amber-500/30 bg-amber-950/25 text-amber-100 animate-fadeIn">
            <div className="text-xs sm:text-sm">
              <strong className="font-bold">Liked Songs permission needed:</strong> Reconnect your Spotify account once so you can save and remove Liked Songs directly here.
            </div>
            <button
              type="button"
              onClick={login}
              className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold shrink-0 cursor-pointer transition-colors"
            >
              Reconnect Spotify
            </button>
          </div>
        )}

        {pipelineError && (
          <ErrorBanner
            error={pipelineError}
            onRetry={handleRetry}
            onLogout={logout}
            cooldown={cooldown}
          />
        )}

        {mode === 'custom' && !isPipelineRunning && (
          <section className="w-full bg-[#13161b] border border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-xl space-y-5">
            <CustomArtistSelector
              tokenRef={tokenRef}
              selectedArtists={customArtists}
              onAddArtist={handleAddCustomArtist}
              onRemoveArtist={handleRemoveCustomArtist}
            />
            <div className="flex justify-end pt-3 border-t border-white/[0.07]">
              <button
                type="button"
                onClick={handleRetry}
                disabled={cooldown > 0 || customArtists.length === 0}
                className={getCustomActionButtonClasses(cooldown, customArtists.length)}
              >
                {getCustomActionLabel(cooldown, customArtists.length, recommendations.length)}
              </button>
            </div>
          </section>
        )}

        {isPipelineRunning && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-7 space-y-4">
              <LoadingScreen step={step} progress={progress} steps={PIPELINE_STEPS} logs={logs} />
              <div className="flex justify-center">
                <button
                  type="button"
                  onClick={abort}
                  className="px-4 py-2 text-xs font-semibold rounded-full border border-red-500/30 hover:border-red-400 bg-red-950/20 hover:bg-red-950/40 text-red-300 transition-all cursor-pointer"
                  aria-label="Cancel recommendation engine"
                >
                  Cancel Analysis
                </button>
              </div>
            </div>
            <div className="lg:col-span-5">
              <InstantFavorites
                tracks={instantTracks}
                loading={instantLoading}
                activePreviewTrackId={activePreviewTrackId}
                isPreviewPlaying={isPreviewPlaying}
                likedMap={likedMap}
                pendingLikeMap={pendingLikeMap}
                onPreviewTrack={handlePreviewTrack}
                onToggleLike={toggleLike}
                onOpenPlaylistPicker={handleOpenPlaylistPicker}
                subtitle="Listen to your recent favorites while your fresh recommendations load."
              />
            </div>
          </div>
        )}

        {!isPipelineRunning && recommendations.length > 0 && (
          <div className="space-y-4 animate-fadeIn w-full">
            <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
              <div className="space-y-1">
                <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                  {mode === 'custom' ? 'Custom Blend Recommendations' : 'Recommended For You'}
                </h1>
                <p className="text-xs sm:text-sm text-neutral-400">
                  Click any song to preview in the player bar below, tap the heart to save to Liked Songs, or add tracks to any playlist.
                </p>
              </div>
              <span className="text-xs font-mono text-neutral-400 shrink-0">
                {recommendations.length} fresh tracks
              </span>
            </div>

            <RecommendationGrid
              recommendations={recommendations}
              seedArtists={seedArtists}
              mode={mode}
              warnings={visibleWarnings}
              onDismissWarning={handleDismissWarning}
              timeRange={timeRange}
              onChangeTimeRange={handleChangeTimeRange}
              isPipelineRunning={isPipelineRunning}
              onRefresh={handleRetry}
              exportedPlaylistId={exportedPlaylistId}
              isExporting={isExporting}
              onExportPlaylist={syncNow}
              activePreviewTrackId={activePreviewTrackId}
              isPreviewPlaying={isPreviewPlaying}
              onPreviewTrack={handlePreviewTrack}
              likedMap={likedMap}
              pendingLikeMap={pendingLikeMap}
              onToggleLike={toggleLike}
              onLikeTracksBatch={likeTracksBatch}
              onOpenPlaylistPicker={handleOpenPlaylistPicker}
            />
          </div>
        )}

        {!isPipelineRunning && recommendations.length === 0 && mode === 'auto' && !pipelineError && (
          <div className="max-w-xl mx-auto bg-[#13161b] border border-white/[0.08] rounded-2xl p-6 sm:p-8 shadow-xl space-y-6 text-center">
            <div className="w-12 h-12 rounded-2xl bg-emerald-500/15 border border-emerald-500/25 text-emerald-400 text-2xl flex items-center justify-center mx-auto">
              ♫
            </div>
            <div className="space-y-2">
              <h2 className="text-lg font-bold text-white">Ready to Discover Unheard Music</h2>
              <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed">
                We scan your top Spotify artists, find closely linked artists across public co-listening playlists, and filter out tracks you&apos;ve already heard.
              </p>
            </div>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={handleRetry}
                disabled={cooldown > 0}
                className={getCustomActionButtonClasses(cooldown, 1)}
              >
                {cooldown > 0 ? formatCooldownText(cooldown) : 'Start Recommendation Analysis'}
              </button>
            </div>
          </div>
        )}
      </main>

      {favoritesOpen && (
        <div
          className="fixed inset-0 z-[45] bg-black/60 backdrop-blur-xs flex justify-end animate-fadeIn"
          onClick={handleCloseFavoritesDrawer}
        >
          <div
            role="dialog"
            aria-label="Heavy Rotation drawer"
            onClick={function stopPropagation(event) {
              event.stopPropagation();
            }}
            className="w-full max-w-md h-full bg-[#0f1115] border-l border-white/10 p-5 overflow-y-auto shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10">
              <span className="text-xs font-mono uppercase tracking-wider text-neutral-400">
                Quick Listening
              </span>
              <button
                type="button"
                onClick={handleCloseFavoritesDrawer}
                className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/15 text-neutral-300 hover:text-white flex items-center justify-center text-xs font-bold cursor-pointer"
                aria-label="Close Heavy Rotation drawer"
              >
                ✕
              </button>
            </div>
            <InstantFavorites
              tracks={instantTracks}
              loading={instantLoading}
              activePreviewTrackId={activePreviewTrackId}
              isPreviewPlaying={isPreviewPlaying}
              likedMap={likedMap}
              pendingLikeMap={pendingLikeMap}
              onPreviewTrack={handlePreviewTrack}
              onToggleLike={toggleLike}
              onOpenPlaylistPicker={handleOpenPlaylistPicker}
            />
          </div>
        </div>
      )}

      <PlaylistPickerModal
        isOpen={playlistPickerTracks.length > 0}
        targetTracks={playlistPickerTracks}
        seedArtists={seedArtists}
        playlists={userPlaylists}
        loading={playlistsLoading}
        savingPlaylistId={savingPlaylistId}
        isCreating={isCreatingPlaylist}
        addedTrackMap={addedTrackMap}
        onLoadPlaylists={loadPlaylists}
        onAddToPlaylist={addTracksToExistingPlaylist}
        onCreatePlaylist={createAndPopulatePlaylist}
        onClose={handleClosePlaylistPicker}
      />

      <PreviewPlayerBar
        track={activePreviewTrack}
        playNonce={previewState.playNonce}
        playAction={previewState.playAction}
        queueIndex={previewQueueIndex}
        queueLength={previewState.queue.length}
        isLiked={Boolean(activePreviewTrackId && likedMap[activePreviewTrackId])}
        isLikePending={Boolean(activePreviewTrackId && pendingLikeMap[activePreviewTrackId])}
        disableEscape={playlistPickerTracks.length > 0 || favoritesOpen}
        onPlaybackStateChange={setIsPreviewPlaying}
        onToggleLike={toggleLike}
        onOpenPlaylistPicker={handleOpenPlaylistPicker}
        onPrevious={handlePreviousPreview}
        onNext={handleNextPreview}
        onClose={handleClosePreview}
      />

      <ToastContainer
        toasts={toasts}
        onDismiss={dismissToast}
        hasDockedPlayer={Boolean(activePreviewTrack)}
      />

      <footer className="py-5 border-t border-white/[0.06] text-center text-[11px] text-neutral-500 font-medium">
        Fully client-side Spotify co-listening discovery · Your session stays in your browser
      </footer>
    </div>
  );
}

export default App;
