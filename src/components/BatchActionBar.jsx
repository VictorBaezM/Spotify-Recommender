/**
 * Contextual action bar shown when Multi-Select mode is active,
 * enabling batch saving to Liked Songs or any existing/new Spotify playlist.
 *
 * @param {{
 *   isSelectMode: boolean,
 *   selectedCount: number,
 *   totalCount: number,
 *   onSelectAll: Function,
 *   onClearSelection: Function,
 *   onExitSelectMode: Function,
 *   onLikeSelected: Function,
 *   onAddSelectedToPlaylist: Function,
 * }} props
 */
export function BatchActionBar({
  isSelectMode,
  selectedCount,
  totalCount,
  onSelectAll,
  onClearSelection,
  onExitSelectMode,
  onLikeSelected,
  onAddSelectedToPlaylist,
}) {
  if (!isSelectMode && selectedCount === 0) {
    return null;
  }

  const allSelected = selectedCount >= totalCount && totalCount > 0;
  const songLabel = selectedCount === 1 ? 'song' : 'songs';

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 backdrop-blur-md animate-fadeIn">
      <div className="flex flex-wrap items-center gap-2.5">
        <span className="inline-flex items-center justify-center px-2.5 py-0.5 rounded-full bg-emerald-500 text-neutral-950 font-mono text-xs font-bold">
          {selectedCount}
        </span>
        <span className="text-xs sm:text-sm font-semibold text-white">
          {selectedCount === 0 ? 'Tap tracks below to select' : `${songLabel} selected`}
        </span>
        {!allSelected && totalCount > 0 && (
          <button
            type="button"
            onClick={onSelectAll}
            className="text-xs font-semibold text-emerald-400 hover:text-emerald-300 underline underline-offset-2 cursor-pointer"
          >
            Select all ({totalCount})
          </button>
        )}
        {selectedCount > 0 && (
          <button
            type="button"
            onClick={onClearSelection}
            className="text-xs font-medium text-neutral-400 hover:text-white cursor-pointer"
          >
            Clear
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onLikeSelected}
          disabled={selectedCount === 0}
          className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 disabled:opacity-40 disabled:cursor-not-allowed text-xs font-bold text-white flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          <svg className="w-3.5 h-3.5 fill-emerald-400 stroke-emerald-400" viewBox="0 0 24 24" strokeWidth="2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
          </svg>
          <span>Like Selected</span>
        </button>

        <button
          type="button"
          onClick={onAddSelectedToPlaylist}
          disabled={selectedCount === 0}
          className="px-3.5 py-1.5 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-950 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer shadow-sm"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.5">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          <span>Add to Playlist</span>
        </button>

        <button
          type="button"
          onClick={onExitSelectMode}
          className="px-3 py-1.5 rounded-full bg-white/[0.06] hover:bg-white/12 text-xs font-semibold text-neutral-300 hover:text-white transition-colors cursor-pointer"
        >
          Done
        </button>
      </div>
    </div>
  );
}
