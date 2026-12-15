const SKELETON_SLOTS = [0, 1, 2, 3, 4];

function renderSkeletonRow(slot) {
  return (
    <div key={slot} className="flex items-center gap-3 p-2">
      <div className="w-10 h-10 bg-white/[0.07] rounded-lg shrink-0"></div>
      <div className="flex-1 space-y-2">
        <div className="h-3.5 bg-white/[0.07] rounded w-3/4"></div>
        <div className="h-2.5 bg-white/[0.05] rounded w-1/2"></div>
      </div>
    </div>
  );
}

function getTrackAlbumImage(track) {
  const images = track && track.album && Array.isArray(track.album.images) ? track.album.images : [];
  if (images[2] && images[2].url) {
    return images[2].url;
  }
  if (images[0] && images[0].url) {
    return images[0].url;
  }
  return null;
}

/**
 * Displays the user's heavy-rotation Spotify tracks with unified docked preview
 * playback and quick Liked Songs / Playlist actions.
 *
 * @param {{
 *   tracks: Array<object>,
 *   loading: boolean,
 *   activePreviewTrackId: string|null,
 *   likedMap: Record<string, boolean>,
 *   pendingLikeMap: Record<string, boolean>,
 *   onPreviewTrack: Function,
 *   onToggleLike: Function,
 *   onOpenPlaylistPicker: Function,
 *   subtitle?: string,
 * }} props
 */
export function InstantFavorites({
  tracks,
  loading,
  activePreviewTrackId,
  isPreviewPlaying = false,
  likedMap,
  pendingLikeMap,
  onPreviewTrack,
  onToggleLike,
  onOpenPlaylistPicker,
  subtitle = 'Your recent heavy rotation on Spotify. Click any track to play immediately.',
}) {
  if (loading) {
    return (
      <div className="rounded-2xl bg-[#13161b] border border-white/[0.08] p-5 space-y-4 animate-pulse">
        <div className="h-5 bg-white/[0.08] rounded w-1/2"></div>
        <div className="h-3 bg-white/[0.05] rounded w-5/6"></div>
        <div className="space-y-2 pt-2">
          {SKELETON_SLOTS.map(renderSkeletonRow)}
        </div>
      </div>
    );
  }

  if (!tracks || tracks.length === 0) {
    return (
      <div className="rounded-2xl bg-[#13161b] border border-white/[0.08] p-6 text-center space-y-1.5">
        <p className="text-sm font-semibold text-neutral-300">No heavy rotation tracks yet</p>
        <p className="text-xs text-neutral-500">Your top &amp; recently played Spotify songs will show up here.</p>
      </div>
    );
  }

  function renderFavoriteTrack(track) {
    const isActive = activePreviewTrackId === track.id;
    const isPlayingThis = isActive && isPreviewPlaying;
    const isLiked = Boolean(likedMap && likedMap[track.id]);
    const isLikePending = Boolean(pendingLikeMap && pendingLikeMap[track.id]);
    const artistName = (track.artists && track.artists[0] && track.artists[0].name) || 'Unknown Artist';
    const trackName = track.name || 'Unknown Track';
    const albumImage = getTrackAlbumImage(track);

    const cardTone = isActive
      ? 'bg-emerald-500/10 border-emerald-500/35'
      : 'bg-white/[0.02] border-white/[0.06] hover:border-white/15 hover:bg-white/[0.05]';

    function handlePreviewClick() {
      onPreviewTrack(track, tracks, 'Heavy Rotation');
    }

    function handleLikeClick() {
      onToggleLike(track);
    }

    function handlePlaylistClick() {
      onOpenPlaylistPicker([track]);
    }

    return (
      <div
        key={track.id}
        className={`group flex items-center gap-3 rounded-xl border p-2.5 transition-all duration-200 ${cardTone}`}
      >
        <button
          type="button"
          onClick={handlePreviewClick}
          className={`relative w-11 h-11 rounded-full overflow-hidden shrink-0 bg-neutral-900 cursor-pointer transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${
            isActive ? 'ring-2 ring-white/80 shadow-md' : 'ring-1 ring-white/15 group-hover:ring-white/35'
          }`}
          aria-label={isPlayingThis ? `Pause preview for ${trackName}` : `Play preview for ${trackName}`}
        >
          {albumImage ? (
            <img src={albumImage} alt={trackName} className="w-full h-full object-cover" loading="lazy" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-xs text-neutral-500 font-bold">
              ♫
            </div>
          )}
          <span
            className={`absolute inset-0 flex items-center justify-center backdrop-blur-[1.5px] transition-all duration-200 ${
              isActive ? 'opacity-100 bg-black/55' : 'opacity-0 group-hover:opacity-100 active:opacity-100 bg-black/50'
            }`}
          >
            {isPlayingThis ? (
              <svg className="w-4 h-4 fill-white drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" viewBox="0 0 24 24">
                <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
              </svg>
            ) : (
              <svg className="w-4 h-4 fill-white ml-0.5 drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)]" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </span>
        </button>

        <div className="flex-1 min-w-0">
          <button
            type="button"
            onClick={handlePreviewClick}
            className="block max-w-full text-left cursor-pointer focus:outline-none focus-visible:underline"
          >
            <h4 className={`text-xs font-bold truncate transition-colors ${isActive ? 'text-emerald-400' : 'text-white group-hover:text-emerald-300'}`}>
              {trackName}
            </h4>
          </button>
          <p className="text-[11px] text-neutral-400 truncate">{artistName}</p>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleLikeClick}
            disabled={isLikePending}
            aria-pressed={isLiked}
            aria-label={isLiked ? `Remove ${trackName} from Liked Songs` : `Save ${trackName} to Liked Songs`}
            className={`w-7 h-7 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
              isLiked ? 'text-emerald-400 bg-emerald-500/12' : 'text-neutral-400 hover:text-white hover:bg-white/10'
            }`}
          >
            <svg
              className={`w-3.5 h-3.5 ${isLiked ? 'fill-emerald-400 stroke-emerald-400' : 'fill-none stroke-current'}`}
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
            className="w-7 h-7 rounded-full text-neutral-400 hover:text-white hover:bg-white/10 flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl bg-[#13161b] border border-white/[0.08] p-5 space-y-4">
      <div className="space-y-1">
        <h3 className="text-base font-bold text-white tracking-tight flex items-center gap-2">
          <span className="text-emerald-400">⚡</span> Heavy Rotation
        </h3>
        <p className="text-xs text-neutral-400 leading-relaxed">
          {subtitle}
        </p>
      </div>

      <div className="space-y-2 max-h-[520px] overflow-y-auto pr-1">
        {tracks.map(renderFavoriteTrack)}
      </div>
    </div>
  );
}
