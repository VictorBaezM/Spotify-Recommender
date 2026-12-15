import { useState } from 'react';

/**
 * Displays a single recommended Spotify track card with on-demand Spotify embed playback.
 *
 * @param {{ track: object }} props
 */
export function RecommendationCard({ track }) {
  const [isPlaying, setIsPlaying] = useState(false);

  const matchPercent = Math.round((track._score ?? 0) * 100);
  const artistName = (track.artists && track.artists[0] && track.artists[0].name) || 'Unknown Artist';
  const trackName = track.name || 'Unknown Track';
  const albumArt = track.album && track.album.images && track.album.images[0] ? track.album.images[0].url : null;
  const albumName = (track.album && track.album.name) || '';

  function handleOpenPreview() {
    setIsPlaying(true);
  }

  function handleClosePreview() {
    setIsPlaying(false);
  }

  return (
    <div className="group relative flex flex-col justify-between rounded-xl bg-neutral-900/60 backdrop-blur-md border border-neutral-800 p-4 transition-all duration-300 hover:border-neutral-700 hover:bg-neutral-850 hover:-translate-y-1 shadow-lg hover:shadow-2xl">
      <div className="relative w-full rounded-lg overflow-hidden bg-neutral-950 border border-neutral-850 aspect-video md:h-28 flex items-center justify-center">
        {isPlaying ? (
          <div className="relative w-full h-full">
            <iframe
              src={`https://open.spotify.com/embed/track/${track.id}?utm_source=generator&theme=0`}
              width="100%"
              height="80"
              frameBorder="0"
              allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
              title={`${trackName} by ${artistName}`}
              className="block h-full w-full"
            />
            <button
              type="button"
              onClick={handleClosePreview}
              className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-black/75 hover:bg-black text-neutral-300 hover:text-white flex items-center justify-center text-[10px] font-bold transition-colors cursor-pointer z-20"
              aria-label={`Close preview for ${trackName}`}
            >
              ✕
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={handleOpenPreview}
            className="relative w-full h-full group/art flex items-center justify-center overflow-hidden bg-neutral-900 cursor-pointer text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500"
            aria-label={`Play preview for ${trackName}`}
          >
            {albumArt ? (
              <img
                src={albumArt}
                alt={albumName}
                className="absolute inset-0 w-full h-full object-cover opacity-30 group-hover/art:scale-105 transition-transform duration-500"
                loading="lazy"
              />
            ) : (
              <div className="absolute inset-0 flex items-center justify-center text-4xl opacity-20">🎵</div>
            )}

            <div className="absolute left-4 right-16 text-left min-w-0 pointer-events-none select-none">
              <h4 className="font-bold text-sm text-white truncate leading-snug mb-0.5">{trackName}</h4>
              <p className="text-xs text-neutral-400 truncate font-medium">{artistName}</p>
            </div>

            <span className="absolute right-4 w-11 h-11 rounded-full bg-emerald-500 group-hover/art:bg-emerald-400 text-neutral-950 flex items-center justify-center shadow-lg group-hover/art:scale-[1.08] transition-all z-10">
              <svg className="w-5 h-5 fill-current ml-0.5" viewBox="0 0 24 24">
                <path d="M8 5v14l11-7z" />
              </svg>
            </span>
          </button>
        )}
      </div>

      <div className="mt-3 flex items-center justify-between">
        <div className="flex items-center gap-1.5">
          <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-mono font-semibold bg-emerald-500/10 text-emerald-400 border border-emerald-500/20">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse"></span>
            {matchPercent}% match
          </span>
        </div>

        {track.external_urls && track.external_urls.spotify && (
          <a
            href={track.external_urls.spotify}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open ${trackName} on Spotify`}
            className="text-xs text-neutral-400 hover:text-white transition-colors duration-200 flex items-center gap-1 font-semibold cursor-pointer"
          >
            <span>Open App</span>
            <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
            </svg>
          </a>
        )}
      </div>
    </div>
  );
}
