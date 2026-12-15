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

function getCardToneClass(isSelected, isActivePreview) {
  if (isSelected) {
    return 'bg-emerald-500/[0.11] border-emerald-500/45 shadow-emerald-500/10';
  }
  if (isActivePreview) {
    return 'bg-emerald-500/[0.08] border-emerald-500/40 shadow-emerald-500/10';
  }
  return 'bg-[#14171c] border-white/[0.08] hover:border-white/20 hover:bg-[#191d24]';
}

function getCardArtwork(track) {
  const images = track && track.album && Array.isArray(track.album.images) ? track.album.images : [];
  if (images[0] && images[0].url) {
    return images[0].url;
  }
  return null;
}

/**
 * Displays a recommended track card for Grid View with a circular album cover,
 * high-contrast centered play/pause glyph on hover/press/active, Liked Songs heart,
 * and playlist picker button.
 *
 * @param {{
 *   track: object,
 *   isActivePreview: boolean,
 *   isPlaying?: boolean,
 *   isLiked: boolean,
 *   isLikePending: boolean,
 *   isSelected: boolean,
 *   onPreview: Function,
 *   onToggleLike: Function,
 *   onOpenPlaylistPicker: Function,
 *   onToggleSelect: Function,
 * }} props
 */
export function RecommendationCard({
  track,
  isActivePreview,
  isPlaying = false,
  isLiked,
  isLikePending,
  isSelectMode = false,
  isSelected,
  onPreview,
  onToggleLike,
  onOpenPlaylistPicker,
  onToggleSelect,
}) {
  const matchPercent = Math.round((track._score ?? 0) * 100);
  const artistName = getArtistsText(track);
  const trackName = track.name || 'Unknown Track';
  const albumArt = getCardArtwork(track);
  const albumName = (track.album && track.album.name) || '';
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

  const cardTone = getCardToneClass(isSelected, isActivePreview);

  const coverRingTone = isActivePreview
    ? 'ring-2 ring-white/80 shadow-xl shadow-black/60'
    : 'ring-1 ring-white/15 group-hover:ring-white/35 shadow-lg shadow-black/40';

  const overlayVisibility = isActivePreview
    ? 'opacity-100 bg-black/50'
    : 'opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 active:opacity-100 bg-black/45';

  const heartTone = isLiked
    ? 'bg-emerald-500/15 text-emerald-400 hover:bg-emerald-500/25'
    : 'bg-white/[0.05] text-neutral-300 hover:text-white hover:bg-white/[0.12]';

  const selectCircleTone = isSelected
    ? 'bg-emerald-500 border-emerald-500 text-neutral-950'
    : 'border-white/25 hover:border-emerald-400 bg-transparent text-transparent';

  return (
    <article
      className={`group relative flex flex-col justify-between rounded-2xl border p-4 transition-all duration-200 shadow-lg hover:shadow-xl ${cardTone}`}
    >
      <div className="space-y-3.5">
        <div className={`flex items-center gap-2 ${isSelectMode ? 'justify-between' : 'justify-end'}`}>
          {isSelectMode && (
            <label
              className="flex items-center justify-center cursor-pointer"
              title={isSelected ? 'Deselect track' : 'Select track'}
            >
              <input
                id={`select-card-track-${track.id}`}
                name={`select-card-track-${track.id}`}
                type="checkbox"
                checked={isSelected}
                onChange={handleSelectChange}
                aria-label={`Select ${trackName}`}
                className="sr-only"
              />
              <span
                className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all duration-150 ${selectCircleTone}`}
              >
                <svg className="w-3 h-3 stroke-current" fill="none" viewBox="0 0 24 24" strokeWidth="3">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7" />
                </svg>
              </span>
            </label>
          )}

          <span className="px-2.5 py-0.5 rounded-full text-[11px] font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            {matchPercent}% match
          </span>
        </div>

        <div className="flex justify-center py-1">
          <button
            type="button"
            onClick={handlePreviewClick}
            aria-label={isPlaying ? `Pause preview for ${trackName}` : `Play preview for ${trackName}`}
            className={`relative aspect-square w-40 sm:w-44 max-w-full rounded-full overflow-hidden bg-neutral-900 block cursor-pointer transition-all duration-200 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-white ${coverRingTone}`}
          >
            {albumArt ? (
              <img
                src={albumArt}
                alt={albumName || trackName}
                className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                loading="lazy"
              />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-4xl text-neutral-600 bg-neutral-900">
                ♫
              </div>
            )}

            <span
              className={`absolute inset-0 flex items-center justify-center backdrop-blur-[2px] transition-all duration-200 ${overlayVisibility}`}
            >
              {isPlaying ? (
                <svg
                  className="w-11 h-11 fill-white drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
                  viewBox="0 0 24 24"
                >
                  <path d="M6 5h4v14H6zm8 0h4v14h-4z" />
                </svg>
              ) : (
                <svg
                  className="w-11 h-11 fill-white ml-1 drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
                  viewBox="0 0 24 24"
                >
                  <path d="M8 5v14l11-7z" />
                </svg>
              )}
            </span>
          </button>
        </div>

        <div className="min-w-0 space-y-0.5 text-center px-1">
          <button
            type="button"
            onClick={handlePreviewClick}
            className="block w-full text-center cursor-pointer focus:outline-none focus-visible:underline"
          >
            <h4
              className={`font-bold text-sm truncate leading-snug transition-colors ${
                isActivePreview ? 'text-emerald-400' : 'text-white group-hover:text-emerald-300'
              }`}
            >
              {trackName}
            </h4>
          </button>
          <p className="text-xs text-neutral-300 truncate font-medium">{artistName}</p>
          {albumName && (
            <p className="text-[11px] text-neutral-500 truncate">{albumName}</p>
          )}
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-white/[0.07] flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleLikeClick}
            disabled={isLikePending}
            aria-pressed={isLiked}
            aria-label={isLiked ? `Remove ${trackName} from Liked Songs` : `Save ${trackName} to Liked Songs`}
            title={isLiked ? 'Remove from Liked Songs' : 'Save to Liked Songs'}
            className={`h-8 px-3 rounded-full text-xs font-semibold flex items-center gap-1.5 transition-all active:scale-95 cursor-pointer disabled:opacity-50 ${heartTone}`}
          >
            <svg
              className={`w-3.5 h-3.5 ${isLiked ? 'fill-emerald-400 stroke-emerald-400 animate-heartPop' : 'fill-none stroke-current'}`}
              viewBox="0 0 24 24"
              strokeWidth="2"
            >
              <path strokeLinecap="round" strokeLinejoin="round" d="M20.84 4.61a5.5 5.5 0 00-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 00-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 000-7.78z" />
            </svg>
            <span>{isLiked ? 'Liked' : 'Like'}</span>
          </button>

          <button
            type="button"
            onClick={handlePlaylistClick}
            aria-label={`Add ${trackName} to a playlist`}
            title="Add to playlist"
            className="h-8 px-3 rounded-full bg-white/[0.05] hover:bg-white/[0.12] text-xs font-semibold text-neutral-200 hover:text-white flex items-center gap-1 transition-all active:scale-95 cursor-pointer"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
            <span>Playlist</span>
          </button>
        </div>

        {spotifyUrl && (
          <a
            href={spotifyUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${trackName} on Spotify`}
            title="Open in Spotify"
            className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-neutral-400 hover:text-white flex items-center justify-center transition-colors shrink-0"
          >
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        )}
      </div>
    </article>
  );
}
