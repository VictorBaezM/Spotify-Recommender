import { useEffect, useState } from 'react';
import { useSpotifyToken } from './hooks/useSpotifyToken';
import { usePipeline } from './hooks/usePipeline';
import { useRateLimitCooldown } from './hooks/useRateLimitCooldown';
import { usePlaylistSync } from './hooks/usePlaylistSync';
import { useInstantFavorites } from './hooks/useInstantFavorites';
import { LoginScreen } from './components/LoginScreen';
import { LoadingScreen } from './components/LoadingScreen';
import { RecommendationGrid } from './components/RecommendationGrid';
import { ErrorBanner } from './components/ErrorBanner';
import { InstantFavorites } from './components/InstantFavorites';
import { CustomArtistSelector } from './components/CustomArtistSelector';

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
    return 'Select Seeds to Begin';
  }
  if (recommendationCount > 0) {
    return 'Update Custom Blend';
  }
  return 'Start Recommendation Analysis';
}

function getCustomActionButtonClasses(cooldown, selectedCount) {
  const baseClasses = 'px-8 py-3.5 rounded-full font-bold text-xs uppercase tracking-widest transition-all duration-300 transform hover:scale-[1.03] active:scale-[0.97] flex items-center justify-center gap-2';
  if (cooldown > 0) {
    return `${baseClasses} bg-neutral-800 border border-neutral-700 text-neutral-500 cursor-not-allowed select-none`;
  }
  if (selectedCount === 0) {
    return `${baseClasses} bg-neutral-900 border border-neutral-850 text-neutral-500 cursor-not-allowed select-none`;
  }
  return `${baseClasses} bg-emerald-500 hover:bg-emerald-400 text-neutral-950 hover:shadow-lg hover:shadow-emerald-500/10 cursor-pointer`;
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

/**
 * Root application component coordinating Spotify authentication, Auto Profile vs. Custom Blend
 * recommendation modes, playlist synchronization, and the Instant Favorites sidebar.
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

  const [timeRange, setTimeRange] = useState('medium_term');
  const [mode, setMode] = useState('auto');
  const [customArtists, setCustomArtists] = useState([]);
  const [dismissedWarnings, setDismissedWarnings] = useState([]);

  useEffect(function runAutoPipeline() {
    if (token && mode === 'auto') {
      run(timeRange);
    }
    return function cancelActivePipeline() {
      abort();
    };
  }, [token, timeRange, mode, run, abort]);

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

  if (tokenLoading) {
    return (
      <div className="flex items-center justify-center min-h-screen bg-[#121212] text-gray-200">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-4 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin"></div>
          <p className="text-xs uppercase tracking-widest text-neutral-400 font-semibold font-mono animate-pulse">
            Establishing Secure Link...
          </p>
        </div>
      </div>
    );
  }

  if (!token) {
    return (
      <div className="min-h-screen bg-[#121212] text-gray-200 py-12">
        <LoginScreen onLogin={login} error={tokenError} />
      </div>
    );
  }

  const isPipelineRunning = step >= 0;
  const visibleWarnings = getVisibleWarnings(warnings, syncError, dismissedWarnings);
  const autoButtonClass = mode === 'auto'
    ? 'bg-emerald-500 text-neutral-950 shadow'
    : 'text-neutral-400 hover:text-white';
  const customButtonClass = mode === 'custom'
    ? 'bg-emerald-500 text-neutral-950 shadow'
    : 'text-neutral-400 hover:text-white';

  return (
    <div className="min-h-screen bg-[#121212] text-gray-200 flex flex-col">
      <header className="sticky top-0 z-50 bg-[#121212]/80 backdrop-blur-md border-b border-neutral-900 py-4 px-6 md:px-12 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="text-xl font-bold text-white tracking-tight flex items-center gap-1.5">
            <span className="text-emerald-500">♫</span> Spotify Recommender
          </span>
        </div>
        <div className="flex items-center gap-4">
          <button
            onClick={logout}
            className="px-4 py-2 text-xs font-semibold rounded-full border border-neutral-800 hover:border-neutral-700 bg-neutral-900 hover:bg-neutral-850 text-neutral-300 hover:text-white transition-all cursor-pointer"
            aria-label="Log out of Spotify"
          >
            Log Out
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 md:px-8 py-8 flex flex-col justify-start">
        {pipelineError && (
          <ErrorBanner
            error={pipelineError}
            onRetry={handleRetry}
            onLogout={logout}
            cooldown={cooldown}
          />
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start w-full">
          <div className="lg:col-span-8 space-y-6 w-full">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-4 rounded-2xl bg-neutral-900/50 border border-neutral-800/80 backdrop-blur-md">
              <div className="text-left">
                <h2 className="text-sm font-bold text-white tracking-tight">Discovery Mode</h2>
                <p className="text-xs text-neutral-400">
                  Switch anytime between your automatic Spotify profile or a custom artist blend.
                </p>
              </div>
              <div className="inline-flex rounded-xl p-1 bg-neutral-950 border border-neutral-850 shrink-0" role="group" aria-label="Discovery Mode">
                <button
                  onClick={handleSelectAutoMode}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${autoButtonClass}`}
                >
                  Auto Profile
                </button>
                <button
                  onClick={handleSelectCustomMode}
                  className={`px-4 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer ${customButtonClass}`}
                >
                  Custom Blend
                </button>
              </div>
            </div>

            {mode === 'custom' && !isPipelineRunning && (
              <div className="w-full bg-neutral-900/40 border border-neutral-800/80 backdrop-blur-xl rounded-3xl p-6 shadow-2xl space-y-6 transition-all duration-300 hover:border-neutral-700/80 text-left">
                <CustomArtistSelector
                  tokenRef={tokenRef}
                  selectedArtists={customArtists}
                  onAddArtist={handleAddCustomArtist}
                  onRemoveArtist={handleRemoveCustomArtist}
                />
                <div className="flex justify-center pt-4 border-t border-neutral-900/60">
                  <button
                    onClick={handleRetry}
                    disabled={cooldown > 0 || customArtists.length === 0}
                    className={getCustomActionButtonClasses(cooldown, customArtists.length)}
                  >
                    {getCustomActionLabel(cooldown, customArtists.length, recommendations.length)}
                  </button>
                </div>
              </div>
            )}

            {isPipelineRunning && (
              <div className="bg-neutral-950/20 border border-neutral-900/80 rounded-2xl p-6 shadow-xl space-y-4">
                <LoadingScreen step={step} progress={progress} steps={PIPELINE_STEPS} logs={logs} />
                <div className="flex justify-center mt-2">
                  <button
                    onClick={abort}
                    className="px-4 py-2 text-xs font-semibold rounded-full border border-red-900/30 hover:border-red-900 bg-red-950/20 hover:bg-red-950/40 text-red-400 transition-all cursor-pointer"
                    aria-label="Cancel recommendation engine"
                  >
                    Cancel Analysis
                  </button>
                </div>
              </div>
            )}

            {!isPipelineRunning && recommendations.length > 0 && (
              <div className="space-y-6 animate-fadeIn w-full">
                <div className="space-y-1.5">
                  <h2 className="text-2xl font-extrabold text-white tracking-tight">Your Custom Playlist</h2>
                  <p className="text-sm text-neutral-400">
                    Fresh, unheard co-listening recommendations based on your unique profile.
                  </p>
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
                />
              </div>
            )}

            {!isPipelineRunning && recommendations.length === 0 && mode === 'auto' && !pipelineError && (
              <div className="w-full bg-neutral-900/40 border border-neutral-800/80 backdrop-blur-xl rounded-3xl p-6 md:p-8 shadow-2xl space-y-6 text-left">
                <div className="p-5 rounded-2xl bg-neutral-950/40 border border-neutral-800/60 flex items-start gap-4 animate-fadeIn">
                  <span className="text-2xl text-emerald-400 shrink-0 select-none">🎛</span>
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold text-white uppercase tracking-widest font-mono">Listening History Profile</h4>
                    <p className="text-xs text-neutral-400 leading-relaxed">
                      We will scan your Spotify top artists across your listening history, select 5 representative seed artists, and discover similar hidden gems through verified Spotify co-listening playlists.
                    </p>
                  </div>
                </div>
                <div className="flex justify-center pt-2">
                  <button
                    onClick={handleRetry}
                    disabled={cooldown > 0}
                    className={getCustomActionButtonClasses(cooldown, 1)}
                  >
                    {cooldown > 0 ? formatCooldownText(cooldown) : 'Start Recommendation Analysis'}
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-4 space-y-6 w-full">
            <InstantFavorites tracks={instantTracks} loading={instantLoading} />
          </div>
        </div>
      </main>

      <footer className="py-6 border-t border-neutral-900 text-center text-[10px] text-neutral-500 font-semibold tracking-wider uppercase">
        © 2026 fully client-side Spotify co-listening engine
      </footer>
    </div>
  );
}

export default App;
