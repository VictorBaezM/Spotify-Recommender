import { BrandLogo } from './BrandLogo';

function getNavItemTone(isActive) {
  if (isActive) {
    return 'bg-white/[0.08] text-white font-semibold';
  }
  return 'text-neutral-400 hover:text-white hover:bg-white/[0.04] font-medium';
}

function renderPlaylistStatusLine(exportedPlaylistId, isExporting) {
  if (exportedPlaylistId) {
    return (
      <>
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 shrink-0"></span>
        <span>Saved in your Spotify library</span>
      </>
    );
  }
  if (isExporting) {
    return (
      <>
        <span className="w-2.5 h-2.5 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin shrink-0"></span>
        <span>Saving to your Spotify...</span>
      </>
    );
  }
  return <span>Save this batch to Spotify</span>;
}

/**
 * Minimal global left navigation sidebar (and responsive mobile slide-out drawer)
 * dedicated strictly to top-level view switching (Auto Profile, Custom Blend,
 * Profile Overview), global Spotify playlist status, and account logout.
 *
 * @param {object} props
 */
export function AppSidebar({
  activeView,
  onSelectView,
  customArtistCount = 0,
  isPipelineRunning,
  hasRecommendations,
  exportedPlaylistId,
  isExporting,
  onExportPlaylist,
  onLogout,
  hasDockedPlayer,
  mobileOpen,
  onCloseMobile,
}) {
  function handleSelectAuto() {
    onSelectView('auto');
    onCloseMobile();
  }

  function handleSelectCustom() {
    onSelectView('custom');
    onCloseMobile();
  }

  function handleSelectProfile() {
    onSelectView('profile');
    onCloseMobile();
  }

  const bottomPaddingClass = hasDockedPlayer ? 'pb-28' : 'pb-5';

  function renderSidebarBody(isMobileDrawer) {
    return (
      <div className={`flex flex-col h-full bg-[#0e1014] border-r border-white/[0.07] px-4 pt-5 ${bottomPaddingClass}`}>
        <div className="flex items-center justify-between gap-2 px-2 pb-6">
          <div className="flex items-center gap-3 min-w-0">
            <BrandLogo size={36} className="shrink-0 drop-shadow-[0_4px_12px_rgba(30,215,96,0.18)]" />
            <div className="min-w-0">
              <p className="text-sm font-extrabold text-white tracking-tight truncate leading-tight">
                Spotify Recommender
              </p>
              <p className="text-[10px] text-neutral-500 font-medium truncate">
                Discover Unheard Music
              </p>
            </div>
          </div>

          {isMobileDrawer && (
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Close navigation menu"
              className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center text-xs font-bold cursor-pointer shrink-0"
            >
              ✕
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto space-y-6 pr-0.5">
          <nav aria-label="Primary navigation" className="space-y-1">
            <p className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-widest text-neutral-500">
              Discover
            </p>

            <button
              type="button"
              onClick={handleSelectAuto}
              aria-current={activeView === 'auto' ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all cursor-pointer ${getNavItemTone(activeView === 'auto')}`}
            >
              <span
                className={`w-1 h-4 rounded-full transition-opacity ${
                  activeView === 'auto' ? 'bg-emerald-400 opacity-100' : 'opacity-0'
                }`}
                aria-hidden="true"
              ></span>
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 3v2m0 14v2m9-9h-2M5 12H3m15.364-6.364l-1.414 1.414M7.05 16.95l-1.414 1.414m12.728 0l-1.414-1.414M7.05 7.05L5.636 5.636" />
              </svg>
              <span>Auto Profile</span>
            </button>

            <button
              type="button"
              onClick={handleSelectCustom}
              aria-current={activeView === 'custom' ? 'page' : undefined}
              className={`w-full flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-sm transition-all cursor-pointer ${getNavItemTone(activeView === 'custom')}`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-1 h-4 rounded-full transition-opacity ${
                    activeView === 'custom' ? 'bg-emerald-400 opacity-100' : 'opacity-0'
                  }`}
                  aria-hidden="true"
                ></span>
                <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
                </svg>
                <span className="truncate">Custom Blend</span>
              </span>
              {customArtistCount > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/15 font-mono text-[10px] text-emerald-300">
                  {customArtistCount}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={handleSelectProfile}
              aria-current={activeView === 'profile' ? 'page' : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-all cursor-pointer ${getNavItemTone(activeView === 'profile')}`}
            >
              <span
                className={`w-1 h-4 rounded-full transition-opacity ${
                  activeView === 'profile' ? 'bg-emerald-400 opacity-100' : 'opacity-0'
                }`}
                aria-hidden="true"
              ></span>
              <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z" />
              </svg>
              <span>Profile Overview</span>
            </button>
          </nav>

          {hasRecommendations && (
            <div className="px-1.5 pt-4 border-t border-white/[0.06]">
              <p className="px-1 pb-2 text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                Spotify Playlist
              </p>
              <div className="rounded-xl bg-white/[0.03] border border-white/[0.07] p-3 space-y-2.5">
                <div className="space-y-0.5">
                  <p className="text-xs font-bold text-white truncate">My Co-Listening Mix</p>
                  <p className="text-[11px] text-neutral-400 flex items-center gap-1.5">
                    {renderPlaylistStatusLine(exportedPlaylistId, isExporting)}
                  </p>
                </div>

                {exportedPlaylistId ? (
                  <a
                    href={`https://open.spotify.com/playlist/${exportedPlaylistId}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="w-full py-1.5 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white flex items-center justify-center gap-1.5 transition-colors"
                  >
                    <span>Open in Spotify</span>
                    <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                    </svg>
                  </a>
                ) : (
                  <button
                    type="button"
                    onClick={onExportPlaylist}
                    disabled={isExporting || isPipelineRunning}
                    className="w-full py-1.5 px-3 rounded-full bg-white/[0.07] hover:bg-white/[0.14] text-xs font-semibold text-white transition-colors cursor-pointer disabled:opacity-50"
                  >
                    {isExporting ? 'Saving...' : 'Save to Spotify'}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="pt-3 mt-3 border-t border-white/[0.06]">
          <button
            type="button"
            onClick={onLogout}
            aria-label="Log out of Spotify"
            className="w-full flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold text-neutral-400 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 01-3 3H6a3 3 0 01-3-3V7a3 3 0 013-3h4a3 3 0 013 3v1" />
            </svg>
            <span>Log Out</span>
          </button>
        </div>
      </div>
    );
  }

  return (
    <>
      <aside className="hidden lg:block w-64 xl:w-72 shrink-0 h-screen sticky top-0 z-20">
        {renderSidebarBody(false)}
      </aside>

      {mobileOpen && (
        <div
          className="fixed inset-0 z-[45] lg:hidden bg-black/65 backdrop-blur-xs flex animate-fadeIn"
          onClick={onCloseMobile}
        >
          <div
            role="dialog"
            aria-label="Navigation menu"
            onClick={function stopDrawerPropagation(event) {
              event.stopPropagation();
            }}
            className="w-72 max-w-[85vw] h-full shadow-2xl"
          >
            {renderSidebarBody(true)}
          </div>
        </div>
      )}
    </>
  );
}
