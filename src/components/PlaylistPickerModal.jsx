import { useState, useEffect } from 'react';

function getPlaylistImage(playlist) {
  if (!playlist || !Array.isArray(playlist.images) || playlist.images.length === 0) {
    return null;
  }
  return playlist.images[0] && playlist.images[0].url ? playlist.images[0].url : null;
}

function getPlaylistTrackCount(playlist) {
  if (!playlist) {
    return null;
  }
  if (playlist.items && typeof playlist.items.total === 'number') {
    return playlist.items.total;
  }
  if (playlist.tracks && typeof playlist.tracks.total === 'number') {
    return playlist.tracks.total;
  }
  return null;
}

function areAllTargetTracksAdded(playlistId, targetTracks, addedTrackMap) {
  const addedIds = addedTrackMap[playlistId];
  if (!Array.isArray(addedIds) || targetTracks.length === 0) {
    return false;
  }
  for (const track of targetTracks) {
    if (track && track.id && !addedIds.includes(track.id)) {
      return false;
    }
  }
  return true;
}

function filterPlaylistsByQuery(playlists, query) {
  const cleanQuery = String(query || '').trim().toLowerCase();
  if (!cleanQuery) {
    return playlists;
  }
  const matches = [];
  for (const playlist of playlists) {
    const name = String((playlist && playlist.name) || '').toLowerCase();
    if (name.includes(cleanQuery)) {
      matches.push(playlist);
    }
  }
  return matches;
}

function buildDefaultPlaylistName(seedArtists) {
  if (Array.isArray(seedArtists) && seedArtists.length > 0 && seedArtists[0].name) {
    return `${seedArtists[0].name} Discovery Mix`;
  }
  return 'Spotify Discovery Mix';
}

/**
 * Clean modal for adding one or more recommended tracks to any owned Spotify playlist
 * or creating a brand-new named playlist in one step.
 *
 * @param {{
 *   isOpen: boolean,
 *   targetTracks: Array<object>,
 *   seedArtists: Array<object>,
 *   playlists: Array<object>,
 *   loading: boolean,
 *   savingPlaylistId: string|null,
 *   isCreating: boolean,
 *   addedTrackMap: Record<string, Array<string>>,
 *   onLoadPlaylists: Function,
 *   onAddToPlaylist: Function,
 *   onCreatePlaylist: Function,
 *   onClose: Function,
 * }} props
 */
export function PlaylistPickerModal({
  isOpen,
  targetTracks,
  seedArtists,
  playlists,
  loading,
  savingPlaylistId,
  isCreating,
  addedTrackMap,
  onLoadPlaylists,
  onAddToPlaylist,
  onCreatePlaylist,
  onClose,
}) {
  const [searchQuery, setSearchQuery] = useState('');
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [newPlaylistName, setNewPlaylistName] = useState('');

  useEffect(function loadOwnedPlaylistsWhenOpened() {
    if (isOpen) {
      onLoadPlaylists(false);
    }
  }, [isOpen, onLoadPlaylists]);

  useEffect(function handleModalEscapeKey() {
    if (!isOpen) {
      return undefined;
    }

    function onKeyDown(event) {
      if (event.key === 'Escape') {
        onClose();
      }
    }

    window.addEventListener('keydown', onKeyDown);
    return function removeEscapeListener() {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen || !Array.isArray(targetTracks) || targetTracks.length === 0) {
    return null;
  }

  const isSingleTrack = targetTracks.length === 1;
  const singleTrack = isSingleTrack ? targetTracks[0] : null;
  const filteredPlaylists = filterPlaylistsByQuery(playlists, searchQuery);

  function handleBackdropClick(event) {
    if (event.target === event.currentTarget) {
      onClose();
    }
  }

  function handleSearchChange(event) {
    setSearchQuery(event.target.value);
  }

  function handleOpenCreateForm() {
    if (!newPlaylistName.trim()) {
      setNewPlaylistName(buildDefaultPlaylistName(seedArtists));
    }
    setShowCreateForm(true);
  }

  function handleCancelCreateForm() {
    setShowCreateForm(false);
  }

  function handleNewNameChange(event) {
    setNewPlaylistName(event.target.value);
  }

  async function handleCreateSubmit(event) {
    event.preventDefault();
    const trimmed = newPlaylistName.trim();
    if (!trimmed || isCreating) {
      return;
    }
    const created = await onCreatePlaylist(
      trimmed,
      'Hand-picked recommendations from Spotify Recommender.',
      targetTracks
    );
    if (created) {
      setNewPlaylistName('');
      setShowCreateForm(false);
      onClose();
    }
  }

  function renderPlaylistOption(playlist) {
    const coverUrl = getPlaylistImage(playlist);
    const trackCount = getPlaylistTrackCount(playlist);
    const isSavingThis = savingPlaylistId === playlist.id;
    const isAlreadyAdded = areAllTargetTracksAdded(playlist.id, targetTracks, addedTrackMap);

    async function handleSelectPlaylist() {
      if (isSavingThis) {
        return;
      }
      await onAddToPlaylist(playlist, targetTracks);
    }

    const actionClass = isAlreadyAdded
      ? 'bg-emerald-500/15 text-emerald-400 border-emerald-500/30'
      : 'bg-white/[0.06] hover:bg-emerald-500 hover:text-neutral-950 text-neutral-200 border-white/10 hover:border-emerald-500';

    return (
      <div
        key={playlist.id}
        className="flex items-center justify-between gap-3 p-2.5 rounded-xl hover:bg-white/[0.05] transition-colors"
      >
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <div className="w-10 h-10 rounded-lg overflow-hidden bg-neutral-900 border border-white/10 flex items-center justify-center shrink-0">
            {coverUrl ? (
              <img src={coverUrl} alt={playlist.name} className="w-full h-full object-cover" loading="lazy" />
            ) : (
              <span className="text-neutral-500 text-sm">♫</span>
            )}
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-white truncate">{playlist.name}</p>
            <p className="text-xs text-neutral-400 truncate">
              {trackCount !== null ? `${trackCount} tracks` : 'Spotify Playlist'}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleSelectPlaylist}
          disabled={isSavingThis}
          aria-label={isAlreadyAdded ? `Add again to ${playlist.name}` : `Add to ${playlist.name}`}
          className={`px-3 py-1.5 rounded-lg border text-xs font-bold transition-all cursor-pointer shrink-0 disabled:opacity-60 ${actionClass}`}
        >
          {isSavingThis ? 'Adding...' : (isAlreadyAdded ? '✓ Added' : '+ Add')}
        </button>
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Add to Spotify playlist"
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
    >
      <div className="w-full max-w-md rounded-2xl bg-[#14171c] border border-white/12 shadow-2xl overflow-hidden flex flex-col max-h-[85vh] animate-scaleIn">
        <div className="px-5 py-4 border-b border-white/10 flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-base font-bold text-white tracking-tight">
              Add to Playlist
            </h3>
            <p className="text-xs text-neutral-400 truncate mt-0.5">
              {isSingleTrack
                ? `"${singleTrack.name || 'Track'}" — ${(singleTrack.artists && singleTrack.artists[0] && singleTrack.artists[0].name) || 'Unknown Artist'}`
                : `${targetTracks.length} selected songs`}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-white/[0.06] hover:bg-white/15 text-neutral-400 hover:text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer shrink-0"
            aria-label="Close playlist picker"
          >
            ✕
          </button>
        </div>

        <div className="p-4 space-y-3 border-b border-white/10 bg-white/[0.02]">
          {showCreateForm ? (
            <form onSubmit={handleCreateSubmit} className="space-y-2.5">
              <label htmlFor="new-playlist-name" className="block text-xs font-semibold text-neutral-300">
                New Playlist Name
              </label>
              <input
                id="new-playlist-name"
                name="new-playlist-name"
                type="text"
                value={newPlaylistName}
                onChange={handleNewNameChange}
                placeholder="e.g. Late Night Gems"
                autoFocus
                className="w-full px-3.5 py-2.5 rounded-xl bg-[#0b0c0e] border border-white/15 focus:border-emerald-500 text-sm text-white placeholder-neutral-500 focus:outline-none"
              />
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={handleCancelCreateForm}
                  className="px-3 py-1.5 rounded-lg text-xs font-semibold text-neutral-400 hover:text-white transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim() || isCreating}
                  className="px-4 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-neutral-950 text-xs font-bold transition-colors cursor-pointer"
                >
                  {isCreating ? 'Creating...' : 'Create & Add'}
                </button>
              </div>
            </form>
          ) : (
            <button
              type="button"
              onClick={handleOpenCreateForm}
              className="w-full py-2.5 px-4 rounded-xl bg-emerald-500/12 hover:bg-emerald-500/20 border border-emerald-500/30 text-emerald-300 hover:text-emerald-200 text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span>Create New Playlist</span>
            </button>
          )}

          {playlists.length > 4 && (
            <div className="relative">
              <input
                id="filter-user-playlists"
                name="filter-user-playlists"
                type="text"
                value={searchQuery}
                onChange={handleSearchChange}
                placeholder="Filter your playlists..."
                aria-label="Filter your playlists"
                className="w-full py-2 pl-9 pr-3 rounded-xl bg-[#0b0c0e] border border-white/10 focus:border-emerald-500 text-xs text-white placeholder-neutral-500 focus:outline-none"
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
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-1 min-h-[160px]">
          {loading ? (
            <div className="flex flex-col items-center justify-center py-10 gap-3 text-neutral-400">
              <div className="w-6 h-6 border-2 border-emerald-500/25 border-t-emerald-500 rounded-full animate-spin"></div>
              <span className="text-xs font-medium">Loading your Spotify playlists...</span>
            </div>
          ) : filteredPlaylists.length > 0 ? (
            filteredPlaylists.map(renderPlaylistOption)
          ) : (
            <div className="py-10 text-center space-y-1.5">
              <p className="text-xs font-semibold text-neutral-300">
                {playlists.length === 0
                  ? 'No editable playlists found yet.'
                  : 'No playlists match your search.'}
              </p>
              <p className="text-[11px] text-neutral-500">
                Use &ldquo;Create New Playlist&rdquo; above to start a fresh mix.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
