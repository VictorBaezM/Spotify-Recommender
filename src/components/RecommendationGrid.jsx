import { useState } from 'react';
import { TrackRow } from './TrackRow';
import { RecommendationCard } from './RecommendationCard';
import { BatchActionBar } from './BatchActionBar';

const TIME_RANGE_OPTIONS = [
  { id: 'short_term', label: 'Last 4 Weeks' },
  { id: 'medium_term', label: 'Last 6 Months' },
  { id: 'long_term', label: 'All Time' },
];

function getPrimaryArtistName(track) {
  if (track && Array.isArray(track.artists) && track.artists[0] && track.artists[0].name) {
    return track.artists[0].name;
  }
  return '';
}

function compareTracksByTitle(firstTrack, secondTrack) {
  return (firstTrack.name ?? '').localeCompare(secondTrack.name ?? '');
}

function compareTracksByArtist(firstTrack, secondTrack) {
  return getPrimaryArtistName(firstTrack).localeCompare(getPrimaryArtistName(secondTrack));
}

function compareTracksByMatchScore(firstTrack, secondTrack) {
  return (secondTrack._score ?? 0) - (firstTrack._score ?? 0);
}

function filterAndSortRecommendations(recommendations, filterQuery, sortBy) {
  const cleanQuery = String(filterQuery || '').trim().toLowerCase();
  const matched = [];

  for (const track of recommendations) {
    if (!cleanQuery) {
      matched.push(track);
      continue;
    }
    const title = String(track.name || '').toLowerCase();
    const album = String((track.album && track.album.name) || '').toLowerCase();
    let artistMatched = false;
    if (Array.isArray(track.artists)) {
      for (const artist of track.artists) {
        if (String((artist && artist.name) || '').toLowerCase().includes(cleanQuery)) {
          artistMatched = true;
          break;
        }
      }
    }
    if (title.includes(cleanQuery) || album.includes(cleanQuery) || artistMatched) {
      matched.push(track);
    }
  }

  if (sortBy === 'title') {
    matched.sort(compareTracksByTitle);
  } else if (sortBy === 'artist') {
    matched.sort(compareTracksByArtist);
  } else {
    matched.sort(compareTracksByMatchScore);
  }
  return matched;
}

function renderSeedBadge(artist) {
  return (
    <span
      key={artist.id || artist.name}
      className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20"
    >
      {artist.name}
    </span>
  );
}

/**
 * Renders straightforward discovery controls, optional mix embed, search/sort/view
 * toolbar, batch selection actions, and the recommendation List/Grid views.
 *
 * @param {object} props
 */
export function RecommendationGrid({
  recommendations,
  seedArtists = [],
  mode = 'auto',
  warnings,
  onDismissWarning,
  timeRange,
  onChangeTimeRange,
  isPipelineRunning,
  onRefresh,
  exportedPlaylistId,
  isExporting,
  onExportPlaylist,
  activePreviewTrackId,
  isPreviewPlaying = false,
  onPreviewTrack,
  likedMap,
  pendingLikeMap,
  onToggleLike,
  onLikeTracksBatch,
  onOpenPlaylistPicker,
}) {
  const [sortBy, setSortBy] = useState('match');
  const [viewMode, setViewMode] = useState('list');
  const [filterQuery, setFilterQuery] = useState('');
  const [showPlaylistEmbed, setShowPlaylistEmbed] = useState(false);
  const [isSelectMode, setIsSelectMode] = useState(false);
  const [selectionState, setSelectionState] = useState({ batch: null, ids: [] });

  const selectedIds = selectionState.batch === recommendations ? selectionState.ids : [];
  const displayedTracks = filterAndSortRecommendations(recommendations, filterQuery, sortBy);

  function handleToggleSelectMode() {
    setIsSelectMode(function flipSelectMode(previous) {
      if (previous) {
        setSelectionState({ batch: recommendations, ids: [] });
      }
      return !previous;
    });
  }

  function handleExitSelectMode() {
    setIsSelectMode(false);
    setSelectionState({ batch: recommendations, ids: [] });
  }

  function handleSortChange(event) {
    setSortBy(event.target.value);
  }

  function handleFilterChange(event) {
    setFilterQuery(event.target.value);
  }

  function handleClearFilter() {
    setFilterQuery('');
  }

  function handleSelectListView() {
    setViewMode('list');
  }

  function handleSelectGridView() {
    setViewMode('grid');
  }

  function handleToggleEmbed() {
    setShowPlaylistEmbed(function flipEmbedVisibility(previous) {
      return !previous;
    });
  }

  function handleToggleSelectTrack(trackId) {
    setSelectionState(function toggleId(previous) {
      const currentIds = previous.batch === recommendations ? previous.ids : [];
      if (currentIds.includes(trackId)) {
        const remaining = [];
        for (const id of currentIds) {
          if (id !== trackId) {
            remaining.push(id);
          }
        }
        return { batch: recommendations, ids: remaining };
      }
      return { batch: recommendations, ids: [...currentIds, trackId] };
    });
  }

  function handleSelectAllVisible() {
    const allIds = [];
    for (const track of displayedTracks) {
      if (track && track.id) {
        allIds.push(track.id);
      }
    }
    setSelectionState({ batch: recommendations, ids: allIds });
  }

  function handleClearSelection() {
    setSelectionState({ batch: recommendations, ids: [] });
  }

  function getSelectedTracks() {
    const picked = [];
    for (const track of recommendations) {
      if (track && selectedIds.includes(track.id)) {
        picked.push(track);
      }
    }
    return picked;
  }

  function handleLikeSelected() {
    const picked = getSelectedTracks();
    if (picked.length > 0) {
      onLikeTracksBatch(picked);
    }
  }

  function handleAddSelectedToPlaylist() {
    const picked = getSelectedTracks();
    if (picked.length > 0) {
      onOpenPlaylistPicker(picked);
    }
  }

  function handleSaveAllToPlaylist() {
    if (displayedTracks.length > 0) {
      onOpenPlaylistPicker(displayedTracks);
    }
  }

  function handlePreviewFromList(track) {
    onPreviewTrack(track, displayedTracks, 'Recommended');
  }

  function renderTimeRangeButton(rangeOption) {
    const isActive = timeRange === rangeOption.id;
    const toneClass = isActive
      ? 'bg-emerald-500 text-neutral-950 font-bold shadow-sm'
      : 'text-neutral-400 hover:text-white hover:bg-white/[0.06]';

    function handleRangeClick() {
      onChangeTimeRange(rangeOption.id);
    }

    return (
      <button
        key={rangeOption.id}
        type="button"
        onClick={handleRangeClick}
        disabled={isPipelineRunning}
        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all duration-150 cursor-pointer ${toneClass}`}
        aria-label={`Set scope to ${rangeOption.label}`}
      >
        {rangeOption.label}
      </button>
    );
  }

  function renderWarningBanner(warningText, index) {
    function handleDismissClick() {
      onDismissWarning(warningText);
    }

    return (
      <div
        key={index}
        className="flex items-center justify-between gap-4 px-4 py-3 rounded-xl border border-amber-500/25 bg-amber-950/20 text-amber-200/90 text-xs sm:text-sm animate-fadeIn"
      >
        <div className="flex items-center gap-2.5">
          <span className="flex items-center justify-center w-5 h-5 rounded-full bg-amber-500/15 border border-amber-500/30 font-bold text-xs shrink-0">
            i
          </span>
          <p className="flex-1 leading-relaxed">{warningText}</p>
        </div>
        <button
          type="button"
          onClick={handleDismissClick}
          className="text-neutral-400 hover:text-white transition-colors font-semibold cursor-pointer shrink-0"
          aria-label="Dismiss warning"
        >
          ✕
        </button>
      </div>
    );
  }

  function renderTrackItem(track, index) {
    const isActivePreview = activePreviewTrackId === track.id;
    const isPlayingThis = isActivePreview && isPreviewPlaying;
    const isLiked = Boolean(likedMap && likedMap[track.id]);
    const isLikePending = Boolean(pendingLikeMap && pendingLikeMap[track.id]);
    const isSelected = selectedIds.includes(track.id);

    if (viewMode === 'grid') {
      return (
        <RecommendationCard
          key={track.id}
          track={track}
          isActivePreview={isActivePreview}
          isPlaying={isPlayingThis}
          isLiked={isLiked}
          isLikePending={isLikePending}
          isSelectMode={isSelectMode}
          isSelected={isSelected}
          onPreview={handlePreviewFromList}
          onToggleLike={onToggleLike}
          onOpenPlaylistPicker={onOpenPlaylistPicker}
          onToggleSelect={handleToggleSelectTrack}
        />
      );
    }

    return (
      <TrackRow
        key={track.id}
        track={track}
        index={index}
        isActivePreview={isActivePreview}
        isPlaying={isPlayingThis}
        isLiked={isLiked}
        isLikePending={isLikePending}
        isSelectMode={isSelectMode}
        isSelected={isSelected}
        onPreview={handlePreviewFromList}
        onToggleLike={onToggleLike}
        onOpenPlaylistPicker={onOpenPlaylistPicker}
        onToggleSelect={handleToggleSelectTrack}
      />
    );
  }

  const listBtnTone = viewMode === 'list'
    ? 'bg-white/12 text-white'
    : 'text-neutral-400 hover:text-white';
  const gridBtnTone = viewMode === 'grid'
    ? 'bg-white/12 text-white'
    : 'text-neutral-400 hover:text-white';

  return (
    <div className="w-full space-y-5">
      <section className="rounded-2xl bg-[#13161b] border border-white/[0.08] p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-2">
            {mode === 'auto' ? (
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="text-xs font-semibold text-neutral-400">Listening window:</span>
                <div className="inline-flex rounded-xl p-1 bg-[#0b0c0e] border border-white/10" role="group" aria-label="Listening window">
                  {TIME_RANGE_OPTIONS.map(renderTimeRangeButton)}
                </div>
              </div>
            ) : null}

            {seedArtists.length > 0 && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-semibold text-neutral-400">
                  {mode === 'custom' ? 'Custom seeds:' : 'Inspired by:'}
                </span>
                {seedArtists.map(renderSeedBadge)}
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleToggleSelectMode}
              disabled={displayedTracks.length === 0}
              aria-pressed={isSelectMode}
              className={`px-4 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50 ${
                isSelectMode
                  ? 'bg-emerald-500/15 border border-emerald-500/40 text-emerald-300'
                  : 'bg-white/[0.06] hover:bg-white/[0.12] text-neutral-200 hover:text-white'
              }`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>{isSelectMode ? 'Done' : 'Select'}</span>
            </button>

            <button
              type="button"
              onClick={handleSaveAllToPlaylist}
              disabled={displayedTracks.length === 0}
              className="px-4 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 text-xs font-bold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer shadow-sm"
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.4">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span>Save All to Playlist</span>
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isPipelineRunning}
              className="px-4 py-2 rounded-full bg-white/[0.06] hover:bg-white/[0.12] text-xs font-semibold text-neutral-200 hover:text-white flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50"
              aria-label="Re-run recommendation engine"
            >
              <svg className={`w-3.5 h-3.5 ${isPipelineRunning ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89M9 11l3-3m0 0l3 3m-3-3v12" />
              </svg>
              <span>Refresh Mix</span>
            </button>
          </div>
        </div>

        <div className="pt-3 border-t border-white/[0.07] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {exportedPlaylistId ? (
              <>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/12 text-emerald-400 border border-emerald-500/25 font-semibold">
                  ✓ Synced
                </span>
                <span className="text-neutral-400">
                  Auto-saved to <strong className="text-neutral-200">My Co-Listening Mix</strong>
                </span>
                <a
                  href={`https://open.spotify.com/playlist/${exportedPlaylistId}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-emerald-400 hover:text-emerald-300 font-semibold underline underline-offset-2"
                >
                  Open Playlist
                </a>
                <button
                  type="button"
                  onClick={handleToggleEmbed}
                  className="text-neutral-400 hover:text-white font-semibold px-2 py-0.5 rounded-lg bg-white/[0.04] hover:bg-white/10 border border-white/10 transition-colors cursor-pointer"
                >
                  {showPlaylistEmbed ? 'Hide Mix Player' : 'Show Mix Player'}
                </button>
              </>
            ) : (
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={onExportPlaylist}
                  disabled={isExporting || isPipelineRunning}
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/[0.06] hover:bg-white/12 border border-white/10 text-neutral-200 font-semibold transition-colors cursor-pointer disabled:opacity-60"
                >
                  {isExporting ? (
                    <>
                      <span className="w-3 h-3 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin"></span>
                      <span>Syncing My Co-Listening Mix...</span>
                    </>
                  ) : (
                    <span>Sync to My Co-Listening Mix</span>
                  )}
                </button>
              </div>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:flex-initial">
              <input
                id="filter-recommendations"
                name="filter-recommendations"
                type="text"
                value={filterQuery}
                onChange={handleFilterChange}
                placeholder="Filter tracks or artists..."
                aria-label="Filter recommendations"
                className="w-full sm:w-48 py-1.5 pl-8 pr-7 rounded-xl bg-[#0b0c0e] border border-white/10 focus:border-emerald-500 text-xs text-white placeholder-neutral-500 focus:outline-none"
              />
              <svg
                className="w-3.5 h-3.5 text-neutral-500 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
                strokeWidth="2"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
              {filterQuery && (
                <button
                  type="button"
                  onClick={handleClearFilter}
                  aria-label="Clear track filter"
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white text-[10px] cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>

            <select
              id="sort-recommendations"
              name="sort-recommendations"
              value={sortBy}
              onChange={handleSortChange}
              className="px-2.5 py-1.5 rounded-xl text-xs font-semibold bg-[#0b0c0e] text-neutral-200 border border-white/10 focus:outline-none focus:border-emerald-500 cursor-pointer"
              aria-label="Sort recommendations by"
            >
              <option value="match">Sort: Best Match</option>
              <option value="title">Sort: Title (A–Z)</option>
              <option value="artist">Sort: Artist (A–Z)</option>
            </select>

            <div className="inline-flex rounded-xl p-0.5 bg-[#0b0c0e] border border-white/10" role="group" aria-label="View layout">
              <button
                type="button"
                onClick={handleSelectListView}
                aria-pressed={viewMode === 'list'}
                aria-label="List view"
                title="List view"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${listBtnTone}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              </button>
              <button
                type="button"
                onClick={handleSelectGridView}
                aria-pressed={viewMode === 'grid'}
                aria-label="Grid view"
                title="Grid view"
                className={`p-1.5 rounded-lg transition-colors cursor-pointer ${gridBtnTone}`}
              >
                <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h6v6H4V5zm10 0h6v6h-6V5zM4 15h6v6H4v-6zm10 0h6v6h-6v-6z" />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </section>

      {warnings && warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map(renderWarningBanner)}
        </div>
      )}

      {exportedPlaylistId && showPlaylistEmbed && (
        <div className="w-full rounded-2xl overflow-hidden bg-[#13161b] border border-white/10 shadow-xl animate-fadeIn">
          <iframe
            src={`https://open.spotify.com/embed/playlist/${exportedPlaylistId}?utm_source=generator&theme=0`}
            width="100%"
            height="352"
            frameBorder="0"
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
            title="Spotify Recommendations Playlist Player"
            className="block"
          />
        </div>
      )}

      <BatchActionBar
        isSelectMode={isSelectMode}
        selectedCount={selectedIds.length}
        totalCount={displayedTracks.length}
        onSelectAll={handleSelectAllVisible}
        onClearSelection={handleClearSelection}
        onExitSelectMode={handleExitSelectMode}
        onLikeSelected={handleLikeSelected}
        onAddSelectedToPlaylist={handleAddSelectedToPlaylist}
      />

      {displayedTracks.length === 0 ? (
        <div className="rounded-2xl bg-[#13161b] border border-white/[0.08] py-12 px-6 text-center space-y-2">
          <p className="text-sm font-bold text-white">No tracks match &ldquo;{filterQuery}&rdquo;</p>
          <p className="text-xs text-neutral-400">Try clearing the filter to view all {recommendations.length} recommendations.</p>
          <button
            type="button"
            onClick={handleClearFilter}
            className="mt-2 px-4 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
          >
            Clear Filter
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
          {displayedTracks.map(renderTrackItem)}
        </div>
      ) : (
        <div className="space-y-2">
          {displayedTracks.map(renderTrackItem)}
        </div>
      )}
    </div>
  );
}
