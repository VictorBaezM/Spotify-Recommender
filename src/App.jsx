import { useEffect, useState, useRef, useCallback, useMemo } from 'react';
import { preloadSpotifyIframeApi } from './api/spotifyEmbedApi';
import { useSpotifyToken } from './hooks/useSpotifyToken';
import { usePipeline } from './hooks/usePipeline';
import { useRateLimitCooldown } from './hooks/useRateLimitCooldown';
import { usePlaylistSync } from './hooks/usePlaylistSync';
import { useToasts } from './hooks/useToasts';
import { useLikedTracks } from './hooks/useLikedTracks';
import { useUserPlaylists } from './hooks/useUserPlaylists';
import { useProfileOverview } from './hooks/useProfileOverview';
import { LoginScreen } from './components/LoginScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { RecommendationGrid } from './components/RecommendationGrid';
import { ProfileOverview } from './components/ProfileOverview';
import { ErrorBanner } from './components/ErrorBanner';
import { PreviewPlayerBar } from './components/PreviewPlayerBar';
import { PlaylistPickerModal } from './components/PlaylistPickerModal';
import { RunConfigModal } from './components/RunConfigModal';
import { ToastContainer } from './components/ToastContainer';
import { AppSidebar } from './components/AppSidebar';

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

function getMobileViewTitle(activeView) {
  if (activeView === 'custom') {
    return 'Custom Blend';
  }
  if (activeView === 'profile') {
    return 'Profile Overview';
  }
  return 'Auto Profile';
}

function renderQueuedArtistChip(artist) {
  return (
    <span
      key={artist.id}
      className="px-3 py-1 rounded-full text-xs font-semibold bg-emerald-500/12 text-emerald-300 border border-emerald-500/25"
    >
      {artist.name}
    </span>
  );
}

/**
 * Root application shell coordinating Spotify authentication, minimal left sidebar
 * navigation (Auto Profile, Custom Blend, Profile Overview), independent view batches,
 * unified configure-and-confirm run submenu, custom bottom player, Liked Songs, and Playlist Picker.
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

  const [timeRange, setTimeRange] = useState('medium_term');
  const [loadedTimeRange, setLoadedTimeRange] = useState('medium_term');
  const [loadedMode, setLoadedMode] = useState('auto');
  const [activeView, setActiveView] = useState('auto');
  const [profilePeriod, setProfilePeriod] = useState('medium_term');
  const [customArtists, setCustomArtists] = useState([]);
  const [savedBatches, setSavedBatches] = useState({ auto: null, custom: null });
  const [dismissedWarnings, setDismissedWarnings] = useState([]);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [runMenuOpen, setRunMenuOpen] = useState(false);

  const [previewState, setPreviewState] = useState({
    track: null,
    queue: [],
    playNonce: 0,
    playAction: 'play',
  });
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const [playlistPickerTracks, setPlaylistPickerTracks] = useState([]);

  const {
    profile: userProfile,
    topArtists: profileTopArtists,
    topTracks: profileTopTracks,
    loading: profileLoading,
  } = useProfileOverview(token, tokenRef, activeView === 'profile', profilePeriod);

  const visibleTracksForLibraryCheck = useMemo(function combineTracksForLikeHydration() {
    if (activeView === 'profile') {
      return [...recommendations, ...profileTopTracks];
    }
    return recommendations;
  }, [activeView, recommendations, profileTopTracks]);

  const {
    likedMap,
    pendingMap: pendingLikeMap,
    needsScopeUpgrade,
    toggleLike,
    likeTracksBatch,
  } = useLikedTracks(token, tokenRef, visibleTracksForLibraryCheck, addToast, login);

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

  const initializedTokenRef = useRef(null);

  useEffect(function preloadEmbedApiWhenLoggedIn() {
    if (token) {
      preloadSpotifyIframeApi();
    }
  }, [token]);

  // Run Auto Profile once on initial login only; subsequent runs use the New Mix / New Blend submenu.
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
    if (!mobileMenuOpen || playlistPickerTracks.length > 0 || runMenuOpen) {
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
  }, [mobileMenuOpen, playlistPickerTracks.length, runMenuOpen]);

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
      return [...previous, { id: artist.id, name: artist.name, images: artist.images }];
    });
  }

  function handleAddArtistFromProfile(artist) {
    handleAddCustomArtist(artist);
    addToast({
      type: 'success',
      message: `Added "${artist.name}" to your Custom Blend seeds`,
      action: {
        label: 'Open Custom Blend',
        onClick: function jumpToCustomBlend() {
          setActiveView('custom');
        },
      },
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

  function snapshotCurrentBatchIfPresent() {
    if (recommendations.length === 0) {
      return;
    }
    const snapshot = {
      tracks: recommendations,
      seedArtists: seedArtists,
      timeRange: loadedTimeRange,
    };
    setSavedBatches(function persistModeBatch(previous) {
      return {
        ...previous,
        [loadedMode]: snapshot,
      };
    });
  }

  function handleConfirmConfiguredRun() {
    setRunMenuOpen(false);
    setDismissedWarnings([]);
    snapshotCurrentBatchIfPresent();

    if (activeView === 'custom') {
      if (customArtists.length === 0) {
        return;
      }
      setLoadedMode('custom');
      run(timeRange, customArtists);
    } else {
      setLoadedMode('auto');
      setLoadedTimeRange(timeRange);
      run(timeRange, null);
    }
  }

  function handleRetryPipeline() {
    setDismissedWarnings([]);
    if (loadedMode === 'custom' && customArtists.length > 0) {
      run(timeRange, customArtists);
    } else {
      run(timeRange, null);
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
    setActiveView(nextView);
  }

  function handleOpenRunMenu() {
    setRunMenuOpen(true);
  }

  function handleCloseRunMenu() {
    setRunMenuOpen(false);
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
  const isRunningForActiveView = isPipelineRunning && loadedMode === activeView;
  const visibleWarnings = getVisibleWarnings(warnings, syncError, dismissedWarnings);
  const activePreviewTrack = previewState.track;
  const activePreviewTrackId = activePreviewTrack ? activePreviewTrack.id : null;
  const previewQueueIndex = findTrackIndexInQueue(previewState.queue, activePreviewTrackId);
  const mainBottomPadding = activePreviewTrack ? 'pb-36 md:pb-28' : 'pb-12';
  const hasTopOverlay = playlistPickerTracks.length > 0 || runMenuOpen || mobileMenuOpen;

  // Keep Auto Profile and Custom Blend tracklists strictly separate per view
  let viewTracks = [];
  let viewSeedArtists = [];
  let viewTimeRange = loadedTimeRange;
  if (activeView === 'auto') {
    if (loadedMode === 'auto') {
      viewTracks = recommendations;
      viewSeedArtists = seedArtists;
      viewTimeRange = loadedTimeRange;
    } else if (savedBatches.auto) {
      viewTracks = savedBatches.auto.tracks;
      viewSeedArtists = savedBatches.auto.seedArtists;
      viewTimeRange = savedBatches.auto.timeRange;
    }
  } else if (activeView === 'custom') {
    if (loadedMode === 'custom') {
      viewTracks = recommendations;
      viewSeedArtists = seedArtists;
    } else if (savedBatches.custom) {
      viewTracks = savedBatches.custom.tracks;
      viewSeedArtists = savedBatches.custom.seedArtists;
    }
  }

  const runMenuMode = activeView === 'custom' ? 'custom' : 'auto';

  return (
    <div className="min-h-screen text-gray-200 flex flex-col lg:flex-row">
      <AppSidebar
        activeView={activeView}
        onSelectView={handleSelectView}
        customArtistCount={customArtists.length}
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
            {getMobileViewTitle(activeView)}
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

          {activeView === 'profile' ? (
            <ProfileOverview
              profile={userProfile}
              topArtists={profileTopArtists}
              topTracks={profileTopTracks}
              period={profilePeriod}
              loading={profileLoading}
              onChangePeriod={setProfilePeriod}
              customArtists={customArtists}
              onAddArtistToBlend={handleAddArtistFromProfile}
              activePreviewTrackId={activePreviewTrackId}
              isPreviewPlaying={isPreviewPlaying}
              onPreviewTrack={handlePreviewTrack}
              likedMap={likedMap}
              pendingLikeMap={pendingLikeMap}
              onToggleLike={toggleLike}
              onOpenPlaylistPicker={handleOpenPlaylistPicker}
            />
          ) : (
            <>
              {pipelineError && loadedMode === activeView && (
                <ErrorBanner
                  error={pipelineError}
                  onRetry={handleRetryPipeline}
                  onLogout={logout}
                  cooldown={cooldown}
                />
              )}

              {isRunningForActiveView && (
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

              {!isRunningForActiveView && viewTracks.length > 0 && (
                <div className="animate-fadeIn w-full">
                  <RecommendationGrid
                    recommendations={viewTracks}
                    seedArtists={viewSeedArtists}
                    activeView={activeView}
                    mode={activeView}
                    timeRange={viewTimeRange}
                    warnings={loadedMode === activeView ? visibleWarnings : []}
                    onDismissWarning={handleDismissWarning}
                    onOpenRunMenu={handleOpenRunMenu}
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

              {!isRunningForActiveView && viewTracks.length === 0 && (!pipelineError || loadedMode !== activeView) && (
                <div className="max-w-xl mx-auto rounded-2xl bg-[#13161b] border border-white/[0.08] py-12 px-6 text-center space-y-5 animate-fadeIn">
                  <div className="w-12 h-12 rounded-2xl bg-emerald-500/12 border border-emerald-500/25 text-emerald-400 flex items-center justify-center mx-auto">
                    {activeView === 'custom' ? (
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                      </svg>
                    ) : (
                      <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="1.9">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364-6.364l-1.414 1.414M7.05 16.95l-1.414 1.414m12.728 0l-1.414-1.414M7.05 7.05L5.636 5.636" />
                      </svg>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <h1 className="text-xl font-extrabold text-white tracking-tight">
                      {activeView === 'custom' ? 'Build a Custom Blend' : 'Ready to Discover Unheard Music'}
                    </h1>
                    <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed max-w-md mx-auto">
                      {activeView === 'custom'
                        ? 'Hand-pick up to 5 artists you want to blend—independent from your Auto Profile—and generate a custom set of unheard songs.'
                        : 'Choose a timeframe from your Spotify listening history to generate fresh recommendations.'}
                    </p>
                  </div>

                  {activeView === 'custom' && customArtists.length > 0 && (
                    <div className="space-y-2 pt-1">
                      <p className="text-[11px] font-medium text-neutral-500">Queued artists:</p>
                      <div className="flex flex-wrap justify-center gap-1.5">
                        {customArtists.map(renderQueuedArtistChip)}
                      </div>
                    </div>
                  )}

                  <div className="flex justify-center pt-1">
                    <button
                      type="button"
                      onClick={handleOpenRunMenu}
                      className="px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold transition-all active:scale-95 cursor-pointer shadow-md shadow-emerald-500/15"
                    >
                      {activeView === 'custom' ? 'New Custom Blend' : 'New Mix'}
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>

      <RunConfigModal
        isOpen={runMenuOpen}
        mode={runMenuMode}
        timeRange={timeRange}
        tokenRef={tokenRef}
        customArtists={customArtists}
        cooldown={cooldown}
        onChangeTimeRange={handleChangeTimeRange}
        onAddCustomArtist={handleAddCustomArtist}
        onRemoveCustomArtist={handleRemoveCustomArtist}
        onConfirmRun={handleConfirmConfiguredRun}
        onClose={handleCloseRunMenu}
      />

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
        disableEscape={hasTopOverlay}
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
