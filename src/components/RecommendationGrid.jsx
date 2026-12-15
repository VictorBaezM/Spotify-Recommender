import { useState } from 'react';
import { TrackRow } from './TrackRow';
import { RecommendationCard } from './RecommendationCard';
import { BatchActionBar } from './BatchActionBar';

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

function formatScopeCaption(timeRange) {
  if (timeRange === 'short_term') {
    return 'Past Month';
  }
  if (timeRange === 'long_term') {
    return 'All Time';
  }
  return 'Past 6 Months';
}

function formatArtistNamesList(seedArtists) {
  const names = [];
  for (const artist of seedArtists) {
    if (artist && artist.name) {
      names.push(artist.name);
    }
  }
  return names.join(', ');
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

/**
 * Decluttered main recommendation stage: clean page header with inline Artists Used
 * tags and consistent New Mix / New Blend submenu trigger, a single unified toolbar
 * aligning Filter, Select, Save All, Sort, and List/Grid view, and the track list/grid.
 *
 * @param {object} props
 */
export function RecommendationGrid({
  recommendations,
  seedArtists = [],
  activeView = 'auto',
  mode = 'auto',
  timeRange = 'medium_term',
  warnings,
  onDismissWarning,
  onOpenRunMenu,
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
  const selectBtnTone = isSelectMode
    ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
    : 'bg-white/[0.04] hover:bg-white/[0.09] border-white/[0.08] text-neutral-200 hover:text-white';
  const subtitleContext = mode === 'custom' ? 'Custom Blend' : formatScopeCaption(timeRange);
  const artistsSummaryText = formatArtistNamesList(seedArtists);
  const runActionLabel = activeView === 'custom' ? 'New Custom Blend' : 'New Mix';

  return (
    <div className="w-full space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
            {activeView === 'custom' ? 'Custom Blend' : 'Recommended For You'}
          </h1>
          <p className="text-xs sm:text-sm text-neutral-400 leading-relaxed flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
            <span>{recommendations.length} unheard tracks</span>
            <span className="text-neutral-600" aria-hidden="true">·</span>
            <span>{subtitleContext}</span>
            {artistsSummaryText && (
              <>
                <span className="text-neutral-600" aria-hidden="true">·</span>
                <span className="text-neutral-500">Artists used:</span>
                <span className="text-neutral-300 font-medium">{artistsSummaryText}</span>
              </>
            )}
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenRunMenu}
          className="h-10 px-4 rounded-full bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold flex items-center justify-center gap-2 transition-all active:scale-95 shadow-md shadow-emerald-500/15 cursor-pointer shrink-0 self-start"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.3">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4" />
          </svg>
          <span>{runActionLabel}</span>
        </button>
      </div>

      {/* Unified single-row toolbar: Filter, Select, Save All, Sort, and List/Grid share identical pill geometry */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-white/[0.06]">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:w-56">
            <input
              id="filter-recommendations"
              name="filter-recommendations"
              type="text"
              value={filterQuery}
              onChange={handleFilterChange}
              placeholder="Filter tracks or artists..."
              aria-label="Filter recommendations"
              className="w-full h-9 pl-9 pr-8 rounded-full bg-white/[0.04] border border-white/[0.08] focus:border-emerald-500 text-xs text-white placeholder-neutral-500 focus:outline-none transition-colors"
            />
            <svg
              className="w-3.5 h-3.5 text-neutral-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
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
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-neutral-500 hover:text-white text-[10px] cursor-pointer"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleToggleSelectMode}
            disabled={displayedTracks.length === 0}
            aria-pressed={isSelectMode}
            className={`h-9 px-3.5 rounded-full border text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-40 ${selectBtnTone}`}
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
            className="h-9 px-3.5 rounded-full bg-white/[0.04] hover:bg-emerald-500/15 border border-white/[0.08] hover:border-emerald-500/35 disabled:opacity-40 text-neutral-200 hover:text-emerald-300 text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Save All to Playlist</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <select
            id="sort-recommendations"
            name="sort-recommendations"
            value={sortBy}
            onChange={handleSortChange}
            className="h-9 px-3 rounded-full text-xs font-semibold bg-white/[0.04] text-neutral-200 border border-white/[0.08] focus:outline-none focus:border-emerald-500 cursor-pointer"
            aria-label="Sort recommendations by"
          >
            <option value="match" className="bg-[#14171c]">Sort: Best Match</option>
            <option value="title" className="bg-[#14171c]">Sort: Title (A–Z)</option>
            <option value="artist" className="bg-[#14171c]">Sort: Artist (A–Z)</option>
          </select>

          <div className="h-9 inline-flex items-center rounded-full p-1 bg-white/[0.04] border border-white/[0.08]" role="group" aria-label="View layout">
            <button
              type="button"
              onClick={handleSelectListView}
              aria-pressed={viewMode === 'list'}
              aria-label="List view"
              title="List view"
              className={`h-7 w-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${listBtnTone}`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <button
              type="button"
              onClick={handleSelectGridView}
              aria-pressed={viewMode === 'grid'}
              aria-label="Grid view"
              title="Grid view"
              className={`h-7 w-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${gridBtnTone}`}
            >
              <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M4 5h6v6H4V5zm10 0h6v6h-6V5zM4 15h6v6H4v-6zm10 0h6v6h-6v-6z" />
              </svg>
            </button>
          </div>
        </div>
      </div>

      {warnings && warnings.length > 0 && (
        <div className="space-y-2">
          {warnings.map(renderWarningBanner)}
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
            className="mt-2 px-4 py-1.5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold text-white cursor-pointer"
          >
            Clear Filter
          </button>
        </div>
      ) : viewMode === 'grid' ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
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
