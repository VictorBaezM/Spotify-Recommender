function getTrackThumbnail(track) {
  const images = track && track.album && Array.isArray(track.album.images) ? track.album.images : [];
  if (images[1] && images[1].url) {
    return images[1].url;
  }
  if (images[0] && images[0].url) {
    return images[0].url;
  }
  return null;
}

function getArtistsText(track) {
  if (!track || !Array.isArray(track.artists) || track.artists.length === 0) {
    return 'Unknown Artist';
  }
  const names = [];
  for (const artist of track.artists) {
    if (artist && artist.name) {
      names.push(artist.name);
    }
  }
  return names.length > 0 ? names.join(', ') : 'Unknown Artist';
}

function formatDuration(durationMs) {
  if (typeof durationMs !== 'number' || durationMs <= 0) {
    return null;
  }
  const totalSeconds = Math.floor(durationMs / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

/**
 * Clean, Spotify-familiar list row for a recommended track with crisp artwork,
 * docked preview trigger on play or title click, one-click Liked Songs heart,
 * playlist picker trigger, and batch selection checkbox.
 *
 * @param {{
 *   track: object,
 *   index: number,
 *   isActivePreview: boolean,
 *   isLiked: boolean,
 *   isLikePending: boolean,
 *   isSelected: boolean,
 *   onPreview: Function,
 *   onToggleLike: Function,
 *   onOpenPlaylistPicker: Function,
 *   onToggleSelect: Function,
 * }} props
 */
export function TrackRow({
  track,
  index,
  isActivePreview,
  isPlaying = false,
  isLiked,
  isLikePending,
  isSelected,
  onPreview,
  onToggleLike,
  onOpenPlaylistPicker,
  onToggleSelect,
}) {
  const trackName = track.name || 'Unknown Track';
  const artistNames = getArtistsText(track);
  const albumName = (track.album && track.album.name) || '';
  const albumArt = getTrackThumbnail(track);
  const matchPercent = Math.round((track._score ?? 0) * 100);
  const durationLabel = formatDuration(track.duration_ms);
  const spotifyUrl = track.external_urls && track.external_urls.spotify ? track.external_urls.spotify : null;

  function handlePreviewClick() {
    onPreview(track);
  }

  function handleLikeClick() {
    onToggleLike(track);
  }

  function handlePlaylistClick() {
    onOpenPlaylistPicker([track]);
  }

  function handleSelectChange() {
    onToggleSelect(track.id);
  }

  const rowTone = isActivePreview
    ? 'bg-emerald-500/[0.09] border-emerald-500/35'
    : 'bg-[#13161b]/70 hover:bg-[#1a1e25] border-white/[0.06] hover:border-white/12';

  const heartTone = isLiked
    ? 'text-emerald-400 bg-emerald-500/12 border-emerald-500/30 hover:bg-emerald-500/20'
    : 'text-neutral-400 hover:text-white bg-white/[0.03] border-white/10 hover:border-white/25';

  return (
    <div
      className={`group flex items-center gap-3 sm:gap-4 px-3 sm:px-4 py-2.5 rounded-xl border transition-all duration-200 ${rowTone}`}
    >
      <label className="flex items-center justify-center shrink-0 cursor-pointer" title="Select for batch save">
        <input
          id={`select-track-${track.id}`}
          name={`select-track-${track.id}`}
          type="checkbox"
          checked={isSelected}
          onChange={handleSelectChange}
          aria-label={`Select ${trackName}`}
          className="w-4 h-4 rounded accent-emerald-500 cursor-pointer"
        />
      </label>

      <div className="hidden sm:flex w-6 justify-center shrink-0">
        {isPlaying ? (
          <span className="inline-flex items-end gap-[2px] h-3.5" aria-label="Now playing">
            <span className="w-[2.5px] h-full rounded-full bg-emerald-400 eq-bar"></span>
            <span className="w-[2.5px] h-full rounded-full bg-emerald-400 eq-bar eq-bar-delay-1"></span>
            <span className="w-[2.5px] h-full rounded-full bg-emerald-400 eq-bar eq-bar-delay-2"></span>
          </span>
        ) : (
          <span className={`text-xs font-mono ${isActivePreview ? 'text-emerald-400 font-bold' : 'text-neutral-500'}`}>
            {index + 1}
          </span>
        )}
      </div>

      <button
        type="button"
        onClick={handlePreviewClick}
        aria-label={isPlaying ? `Pause preview for ${trackName}` : `Play preview for ${trackName}`}
        className="relative w-12 h-12 rounded-lg overflow-hidden bg-neutral-900 border border-white/10 shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
      >
        {albumArt ? (
          <img src={albumArt} alt={albumName || trackName} className="w-full h-full object-cover" loading="lazy" />
        ) : (
          <div className="w-full h-full flex items-center justify-center text-neutral-500 text-base">♫</div>
        )}
        <span
          className={`absolute inset-0 flex items-center justify-center bg-black/55 transition-opacity ${
            isActivePreview ? 'opacity-100' : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100'
          }`}
        >
          <span className="w-7 h-7 rounded-full bg-emerald-500 text-neutral-950 flex items-center justify-center shadow-md">
            {isPlaying ? (
              <svg className="w-3.5 h-3.5 fill-current" viewBox="0 0 24 24">
                <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
              </svg>
            ) : (
              <svg className="w-3.5 h-3.5 fill-current ml-0.5" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            )}
          </span>
        </span>
      </button>

      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={handlePreviewClick}
          className="block max-w-full text-left cursor-pointer focus:outline-none focus-visible:underline"
        >
          <h4
            className={`text-sm font-bold truncate transition-colors ${
              isActivePreview ? 'text-emerald-400' : 'text-white group-hover:text-emerald-300'
            }`}
          >
            {trackName}
          </h4>
        </button>
        <p className="text-xs text-neutral-400 truncate mt-0.5">
          <span className="font-medium text-neutral-300">{artistNames}</span>
          {albumName && (
            <span className="hidden md:inline text-neutral-500"> · {albumName}</span>
          )}
        </p>
      </div>

      <div className="hidden lg:flex items-center gap-3 shrink-0">
        {durationLabel && (
          <span className="text-xs font-mono text-neutral-500 w-10 text-right">{durationLabel}</span>
        )}
        <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
          {matchPercent}% match
        </span>
      </div>

      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        <button
          type="button"
          onClick={handleLikeClick}
          disabled={isLikePending}
          aria-pressed={isLiked}
          aria-label={isLiked ? `Remove ${trackName} from Liked Songs` : `Save ${trackName} to Liked Songs`}
          title={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
          className={`w-9 h-9 rounded-xl border flex items-center justify-center transition-all cursor-pointer disabled:opacity-50 ${heartTone}`}
        >
          {isLikePending ? (
            <span className="w-3.5 h-3.5 border-2 border-emerald-400/30 border-t-emerald-400 rounded-full animate-spin"></span>
          ) : (
            <svg
              className={`w-4 h-4 ${isLiked ? 'fill-emerald-400 stroke-emerald-400 animate-heartPop' : 'fill-none stroke-current'}`}
              viewBox="0 0 24 24"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
            </svg>
          )}
        </button>

        <button
          type="button"
          onClick={handlePlaylistClick}
          aria-label={`Add ${trackName} to a playlist`}
          title="Add to playlist"
          className="h-9 px-2.5 sm:px-3 rounded-xl bg-white/[0.04] hover:bg-white/10 border border-white/10 hover:border-white/25 text-xs font-semibold text-neutral-200 hover:text-white flex items-center gap-1.5 transition-all cursor-pointer"
        >
          <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
            <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
          </svg>
          <span className="hidden sm:inline">Playlist</span>
        </button>

        {spotifyUrl && (
          <a
            href={spotifyUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${trackName} on Spotify`}
            title="Open in Spotify"
            className="w-9 h-9 rounded-xl bg-white/[0.03] hover:bg-white/10 border border-white/10 text-neutral-400 hover:text-white flex items-center justify-center transition-colors"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        )}
      </div>
    </div>
  );
}
