import { useEffect, useState, useRef, useCallback } from 'react';
import { preloadSpotifyIframeApi } from './api/spotifyEmbedApi';
import { useSpotifyToken } from './hooks/useSpotifyToken';
import { usePipeline } from './hooks/usePipeline';
import { useRateLimitCooldown } from './hooks/useRateLimitCooldown';
import { usePlaylistSync } from './hooks/usePlaylistSync';
import { useToasts } from './hooks/useToasts';
import { useLikedTracks } from './hooks/useLikedTracks';
import { useUserPlaylists } from './hooks/useUserPlaylists';
import { LoginScreen } from './components/LoginScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { RecommendationGrid } from './components/RecommendationGrid';
import { ErrorBanner } from './components/ErrorBanner';
import { CustomArtistSelector } from './components/CustomArtistSelector';
import { AutoProfilePanel } from './components/AutoProfilePanel';
import { PreviewPlayerBar } from './components/PreviewPlayerBar';
import { PlaylistPickerModal } from './components/PlaylistPickerModal';
import { ToastContainer } from './components/ToastContainer';
import { AppSidebar } from './components/AppSidebar';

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
 * Root application shell coordinating Spotify authentication, persistent left sidebar
 * navigation (Auto Profile & Custom Blend), manual recommendation triggers,
 * custom native bottom preview player, one-click Liked Songs, and Playlist Picker.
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
  const { toasts, addToast, dismissToast } = useToasts();

  const {
    likedMap,
    pendingMap: pendingLikeMap,
    needsScopeUpgrade,
    toggleLike,
    likeTracksBatch,
  } = useLikedTracks(token, tokenRef, recommendations, addToast, login);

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
  const [loadedTimeRange, setLoadedTimeRange] = useState('medium_term');
  const [loadedMode, setLoadedMode] = useState('auto');
  const [activeView, setActiveView] = useState('auto');
  const [customArtists, setCustomArtists] = useState([]);
  const [dismissedWarnings, setDismissedWarnings] = useState([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [previewState, setPreviewState] = useState({
    track: null,
    queue: [],
    playNonce: 0,
    playAction: 'play',
  });
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [playlistPickerTracks, setPlaylistPickerTracks] = useState([]);

  const initializedTokenRef = useRef(null);

  useEffect(function preloadEmbedApiWhenLoggedIn() {
    if (token) {
      preloadSpotifyIframeApi();
    }
  }, [token]);

  // Run Auto Profile once on initial login only; subsequent runs are triggered manually by the user.
  useEffect(function runInitialAutoProfileOnce() {
    if (!token) {
      initializedTokenRef.current = null;
      return undefined;
    }
    if (initializedTokenRef.current === token.access_token) {
      return undefined;
    }
    initializedTokenRef.current = token.access_token;
    run('medium_term');
    return function cancelInitialPipelineOnUnmount() {
      abort();
    };
  }, [token, run, abort]);

  useEffect(function registerEscapeForMobileMenu() {
    if (!mobileMenuOpen || playlistPickerTracks.length > 0) {
      return undefined;
    }

    function handleMenuKeyDown(event) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    }

    window.addEventListener('keydown', handleMenuKeyDown);
    return function unregisterMenuEscape() {
      window.removeEventListener('keydown', handleMenuKeyDown);
    };
  }, [mobileMenuOpen, playlistPickerTracks.length]);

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

  function handleRunAutoProfile() {
    setDismissedWarnings([]);
    setLoadedMode('auto');
    setLoadedTimeRange(timeRange);
    run(timeRange, null);
  }

  function handleRunCustomBlend() {
    if (customArtists.length === 0) {
      return;
    }
    setDismissedWarnings([]);
    setLoadedMode('custom');
    run(timeRange, customArtists);
  }

  function handleRefreshCurrentMix() {
    if (activeView === 'custom' && customArtists.length > 0) {
      handleRunCustomBlend();
    } else {
      handleRunAutoProfile();
    }
  }

  function handleChangeTimeRange(nextRange) {
    setTimeRange(nextRange);
  }

  function handleSelectView(nextView) {
    if (nextView === activeView) {
      return;
    }
    setDismissedWarnings([]);
    if (nextView === 'custom' && step >= 0) {
      abort();
    }
    setActiveView(nextView);
  }

  function handleOpenMobileMenu() {
    setMobileMenuOpen(true);
  }

  function handleCloseMobileMenu() {
    setMobileMenuOpen(false);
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
  const activePreviewTrack = previewState.track;
  const activePreviewTrackId = activePreviewTrack ? activePreviewTrack.id : null;
  const previewQueueIndex = findTrackIndexInQueue(previewState.queue, activePreviewTrackId);
  const mainBottomPadding = activePreviewTrack ? 'pb-36 md:pb-28' : 'pb-12';

  return (
    <div className="min-h-screen text-gray-200 flex flex-col lg:flex-row">
      <AppSidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        isPipelineRunning={isPipelineRunning}
        hasRecommendations={recommendations.length > 0}
        exportedPlaylistId={exportedPlaylistId}
        isExporting={isExporting}
        onExportPlaylist={syncNow}
        onLogout={logout}
        hasDockedPlayer={Boolean(activePreviewTrack)}
        mobileOpen={mobileMenuOpen}
        onCloseMobile={handleCloseMobileMenu}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="lg:hidden sticky top-0 z-30 bg-[#0b0c0e]/90 backdrop-blur-xl border-b border-white/[0.07] px-4 py-3 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={handleOpenMobileMenu}
            aria-label="Open navigation menu"
            className="w-9 h-9 rounded-full bg-white/[0.06] hover:bg-white/12 text-neutral-200 flex items-center justify-center cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
            </svg>
          </button>

          <span className="text-sm font-bold text-white tracking-tight truncate">
            {activeView === 'custom' ? 'Custom Blend' : 'Auto Profile'}
          </span>

          <span className="w-9" aria-hidden="true"></span>
        </header>

        <main className={`flex-1 w-full max-w-5xl mx-auto px-4 sm:px-8 py-6 sm:py-9 space-y-6 ${mainBottomPadding}`}>
          {needsScopeUpgrade && (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 px-4 py-3.5 rounded-2xl border border-amber-500/30 bg-amber-950/25 text-amber-100 animate-fadeIn">
              <div className="text-xs sm:text-sm">
                <strong className="font-bold">Liked Songs permission needed:</strong> Reconnect your Spotify account once so you can save and remove Liked Songs directly here.
              </div>
              <button
                type="button"
                onClick={login}
                className="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold shrink-0 cursor-pointer transition-colors"
              >
                Reconnect Spotify
              </button>
            </div>
          )}

          {pipelineError && (
            <ErrorBanner
              error={pipelineError}
              onRetry={handleRefreshCurrentMix}
              onLogout={logout}
              cooldown={cooldown}
            />
          )}

          {activeView === 'auto' && !isPipelineRunning && (
            <AutoProfilePanel
              timeRange={timeRange}
              loadedTimeRange={loadedTimeRange}
              seedArtists={seedArtists}
              showSeedArtists={loadedMode === 'auto'}
              isPipelineRunning={isPipelineRunning}
              cooldown={cooldown}
              onChangeTimeRange={handleChangeTimeRange}
              onRunAutoProfile={handleRunAutoProfile}
            />
          )}

          {activeView === 'custom' && !isPipelineRunning && (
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
                  onClick={handleRunCustomBlend}
                  disabled={cooldown > 0 || customArtists.length === 0}
                  className={getCustomActionButtonClasses(cooldown, customArtists.length)}
                >
                  {getCustomActionLabel(cooldown, customArtists.length, recommendations.length)}
                </button>
              </div>
            </section>
          )}

          {isPipelineRunning && (
            <div className="py-4 space-y-4">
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
          )}

          {!isPipelineRunning && recommendations.length > 0 && (
            <div className="animate-fadeIn w-full">
              <RecommendationGrid
                recommendations={recommendations}
                mode={loadedMode}
                timeRange={loadedTimeRange}
                warnings={visibleWarnings}
                onDismissWarning={handleDismissWarning}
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

          {!isPipelineRunning && recommendations.length === 0 && activeView === 'auto' && !pipelineError && (
            <div className="rounded-2xl border border-dashed border-white/[0.08] py-12 px-6 text-center space-y-1.5">
              <p className="text-sm font-semibold text-neutral-300">No recommendations loaded yet</p>
              <p className="text-xs text-neutral-500">
                Choose a timeframe above and click <strong className="text-neutral-300">Find New Songs</strong> to start discovering unheard tracks.
              </p>
            </div>
          )}
        </main>
      </div>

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
        disableEscape={playlistPickerTracks.length > 0 || mobileMenuOpen}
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
    </div>
  );
}

export default App;
