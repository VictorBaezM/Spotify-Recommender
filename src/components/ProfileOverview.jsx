const PERIOD_OPTIONS = [
  { id: 'short_term', label: 'Past Month' },
  { id: 'medium_term', label: 'Past 6 Months' },
  { id: 'long_term', label: 'All Time' },
];

function getBestImageUrl(images, preferredIndex = 0) {
  if (!Array.isArray(images) || images.length === 0) {
    return null;
  }
  if (images[preferredIndex] && images[preferredIndex].url) {
    return images[preferredIndex].url;
  }
  if (images[0] && images[0].url) {
    return images[0].url;
  }
  return null;
}

function getUserInitial(displayName) {
  const clean = String(displayName || '').trim();
  return clean ? clean.charAt(0).toUpperCase() : 'S';
}

function formatDurationMs(milliseconds) {
  if (typeof milliseconds !== 'number' || milliseconds <= 0) {
    return '—';
  }
  const totalSeconds = Math.round(milliseconds / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = String(totalSeconds % 60).padStart(2, '0');
  return `${minutes}:${seconds}`;
}

function formatTrackArtists(track) {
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

function capitalizeGenre(genre) {
  const words = String(genre || '').split(' ');
  const formatted = [];
  for (const word of words) {
    if (!word) {
      continue;
    }
    formatted.push(word.charAt(0).toUpperCase() + word.slice(1));
  }
  return formatted.join(' ');
}

function computeTopGenres(topArtists) {
  const counts = new Map();
  let totalTagged = 0;

  for (const artist of topArtists) {
    if (!artist || !Array.isArray(artist.genres)) {
      continue;
    }
    for (const genre of artist.genres) {
      const clean = String(genre || '').trim().toLowerCase();
      if (!clean) {
        continue;
      }
      counts.set(clean, (counts.get(clean) || 0) + 1);
      totalTagged += 1;
    }
  }

  const entries = [];
  for (const [name, count] of counts.entries()) {
    entries.push({
      name: capitalizeGenre(name),
      count: count,
      percent: totalTagged > 0 ? Math.round((count / totalTagged) * 100) : 0,
    });
  }

  entries.sort(function compareGenreDesc(first, second) {
    return second.count - first.count;
  });
  return entries.slice(0, 6);
}

function computeAveragePopularity(topArtists, topTracks) {
  const values = [];
  for (const artist of topArtists) {
    if (artist && typeof artist.popularity === 'number') {
      values.push(artist.popularity);
    }
  }
  if (values.length === 0) {
    for (const track of topTracks) {
      if (track && typeof track.popularity === 'number') {
        values.push(track.popularity);
      }
    }
  }
  if (values.length === 0) {
    return null;
  }
  let sum = 0;
  for (const score of values) {
    sum += score;
  }
  return Math.round(sum / values.length);
}

function getTasteProfileLabel(avgPopularity) {
  if (avgPopularity === null) {
    return 'Diverse Catalog';
  }
  if (avgPopularity < 42) {
    return 'Underground Explorer';
  }
  if (avgPopularity < 62) {
    return 'Indie & Niche';
  }
  if (avgPopularity < 78) {
    return 'Balanced Taste';
  }
  return 'Mainstream Favorites';
}

function computeAverageDurationMs(topTracks) {
  let sum = 0;
  let count = 0;
  for (const track of topTracks) {
    if (track && typeof track.duration_ms === 'number' && track.duration_ms > 0) {
      sum += track.duration_ms;
      count += 1;
    }
  }
  return count > 0 ? Math.round(sum / count) : 0;
}

function countUniqueTrackArtists(topTracks) {
  const seen = new Set();
  for (const track of topTracks) {
    if (!track || !Array.isArray(track.artists)) {
      continue;
    }
    for (const artist of track.artists) {
      if (artist && (artist.id || artist.name)) {
        seen.add(artist.id || artist.name.toLowerCase());
      }
    }
  }
  return seen.size;
}

function isArtistInBlend(artistId, customArtists) {
  for (const selected of customArtists) {
    if (selected && selected.id === artistId) {
      return true;
    }
  }
  return false;
}

/**
 * Dedicated Profile Overview view showing the user's Spotify account card,
 * period-switchable listening stats (Past Month / Past 6 Months / All Time),
 * Top Genres breakdown, circular Top Artists showcase (with one-click + Blend),
 * and playable Top Tracks wired into the custom bottom player bar.
 *
 * @param {object} props
 */
export function ProfileOverview({
  profile,
  topArtists,
  topTracks,
  period,
  loading,
  onChangePeriod,
  customArtists,
  onAddArtistToBlend,
  activePreviewTrackId,
  isPreviewPlaying,
  onPreviewTrack,
  likedMap,
  pendingLikeMap,
  onToggleLike,
  onOpenPlaylistPicker,
}) {
  const displayName = (profile && profile.display_name) || 'Spotify Listener';
  const avatarUrl = profile ? getBestImageUrl(profile.images, 0) : null;
  const profileUrl = profile && profile.external_urls && profile.external_urls.spotify ? profile.external_urls.spotify : null;
  const followerCount = profile && profile.followers && typeof profile.followers.total === 'number' ? profile.followers.total : null;
  const countryCode = (profile && profile.country) || null;
  const accountTier = profile && profile.product ? profile.product.charAt(0).toUpperCase() + profile.product.slice(1) : null;

  const topGenres = computeTopGenres(topArtists);
  const avgPopularity = computeAveragePopularity(topArtists, topTracks);
  const tasteLabel = getTasteProfileLabel(avgPopularity);
  const avgDurationMs = computeAverageDurationMs(topTracks);
  const uniqueTrackArtistsCount = countUniqueTrackArtists(topTracks);
  const numberOneArtist = topArtists[0] || null;
  const maxGenreCount = topGenres[0] ? topGenres[0].count : 1;

  function renderPeriodButton(option) {
    const isActive = period === option.id;
    const toneClass = isActive
      ? 'bg-emerald-500 text-neutral-950 font-bold shadow-xs'
      : 'text-neutral-400 hover:text-white hover:bg-white/[0.06] font-medium';

    function handleSelectPeriod() {
      onChangePeriod(option.id);
    }

    return (
      <button
        key={option.id}
        type="button"
        onClick={handleSelectPeriod}
        aria-pressed={isActive}
        aria-label={`View profile stats for ${option.label}`}
        className={`px-3.5 py-1.5 rounded-full text-xs transition-all cursor-pointer ${toneClass}`}
      >
        {option.label}
      </button>
    );
  }

  function renderGenreBar(genre) {
    const barPercent = Math.max(12, Math.round((genre.count / maxGenreCount) * 100));
    return (
      <div key={genre.name} className="space-y-1">
        <div className="flex items-center justify-between text-xs">
          <span className="font-semibold text-neutral-200 truncate">{genre.name}</span>
          <span className="font-mono text-[11px] text-neutral-400 shrink-0">{genre.percent}%</span>
        </div>
        <div className="h-1.5 w-full rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500"
            style={{ width: `${barPercent}%` }}
          ></div>
        </div>
      </div>
    );
  }

  function renderTopArtistCard(artist, index) {
    const photoUrl = getBestImageUrl(artist.images, 1);
    const inBlend = isArtistInBlend(artist.id, customArtists);
    const isBlendFull = customArtists.length >= 5 && !inBlend;
    const primaryGenre = Array.isArray(artist.genres) && artist.genres[0] ? capitalizeGenre(artist.genres[0]) : 'Spotify Artist';

    function handleBlendClick() {
      if (!inBlend && !isBlendFull) {
        onAddArtistToBlend(artist);
      }
    }

    const blendTone = inBlend
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30 cursor-default'
      : 'bg-white/[0.05] hover:bg-emerald-500 hover:text-neutral-950 text-neutral-300 border-white/10 hover:border-emerald-500 cursor-pointer';

    return (
      <div
        key={artist.id}
        className="group rounded-2xl bg-[#13161b] border border-white/[0.07] hover:border-white/15 p-4 flex flex-col items-center text-center gap-2.5 transition-all"
      >
        <div className="relative">
          <div className="w-20 h-20 rounded-full overflow-hidden bg-neutral-900 ring-1 ring-white/15 group-hover:ring-white/30 transition-all">
            {photoUrl ? (
              <img src={photoUrl} alt={artist.name} className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300" loading="lazy" />
            ) : (
              <div className="w-full h-full flex items-center justify-center text-xl text-neutral-500">♫</div>
            )}
          </div>
          <span className="absolute -top-1 -left-1 w-6 h-6 rounded-full bg-[#0e1014] border border-white/15 text-[10px] font-mono font-bold text-neutral-300 flex items-center justify-center">
            {index + 1}
          </span>
        </div>

        <div className="min-w-0 w-full space-y-0.5">
          <p className="text-xs font-bold text-white truncate">{artist.name}</p>
          <p className="text-[11px] text-neutral-500 truncate">{primaryGenre}</p>
        </div>

        <button
          type="button"
          onClick={handleBlendClick}
          disabled={inBlend || isBlendFull}
          aria-label={inBlend ? `${artist.name} added to Custom Blend` : `Add ${artist.name} to Custom Blend`}
          className={`mt-auto px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-all disabled:opacity-60 ${blendTone}`}
        >
          {inBlend ? '✓ In Blend' : '+ Blend'}
        </button>
      </div>
    );
  }

  function renderTopTrackRow(track, index) {
    const isActive = activePreviewTrackId === track.id;
    const isPlayingThis = isActive && isPreviewPlaying;
    const isLiked = Boolean(likedMap && likedMap[track.id]);
    const isLikePending = Boolean(pendingLikeMap && pendingLikeMap[track.id]);
    const albumArt = track.album ? getBestImageUrl(track.album.images, 1) : null;
    const trackName = track.name || 'Unknown Track';
    const artistLabel = formatTrackArtists(track);

    function handlePlayClick() {
      onPreviewTrack(track, topTracks, 'Top Tracks');
    }

    function handleLikeClick() {
      onToggleLike(track);
    }

    function handlePlaylistClick() {
      onOpenPlaylistPicker([track]);
    }

    const rowTone = isActive
      ? 'bg-emerald-500/[0.08] border-emerald-500/30'
      : 'bg-[#13161b]/70 hover:bg-[#1a1e25] border-white/[0.06] hover:border-white/12';

    const heartTone = isLiked
      ? 'text-emerald-400 bg-emerald-500/12 hover:bg-emerald-500/20'
      : 'text-neutral-400 hover:text-white hover:bg-white/[0.08]';

    return (
      <div
        key={track.id}
        className={`group flex items-center gap-3 px-3.5 py-2.5 rounded-2xl border transition-all ${rowTone}`}
      >
        <div className="w-6 flex justify-center shrink-0">
          {isPlayingThis ? (
            <span className="inline-flex items-end gap-[2px] h-3.5" aria-label="Now playing">
              <span className="w-[2.5px] h-full rounded-full bg-emerald-400 eq-bar"></span>
              <span className="w-[2.5px] h-full rounded-full bg-emerald-400 eq-bar eq-bar-delay-1"></span>
              <span className="w-[2.5px] h-full rounded-full bg-emerald-400 eq-bar eq-bar-delay-2"></span>
            </span>
          ) : (
            <span className="text-xs font-mono text-neutral-500">{index + 1}</span>
          )}
        </div>

        <button
          type="button"
          onClick={handlePlayClick}
          aria-label={isPlayingThis ? `Pause preview for ${trackName}` : `Play preview for ${trackName}`}
          className={`relative w-11 h-11 rounded-full overflow-hidden bg-neutral-900 shrink-0 cursor-pointer transition-all active:scale-95 ${
            isActive ? 'ring-2 ring-white/80' : 'ring-1 ring-white/15 group-hover:ring-white/35'
          }`}
        >
          {albumArt ? (
            <img src={albumArt} alt={trackName} className="w-full h-full object-cover" loading="lazy" />
          ) : (
            <div className="w-full h-full flex items-center justify-center text-neutral-500 text-sm">♫</div>
          )}
          <span
            className={`absolute inset-0 flex items-center justify-center backdrop-blur-[1.5px] transition-opacity ${
              isActive ? 'opacity-100 bg-black/55' : 'opacity-0 group-hover:opacity-100 bg-black/50'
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
            onClick={handlePlayClick}
            className="block max-w-full text-left cursor-pointer"
          >
            <h4 className={`text-sm font-bold truncate ${isActive ? 'text-emerald-400' : 'text-white group-hover:text-emerald-300'}`}>
              {trackName}
            </h4>
          </button>
          <p className="text-xs text-neutral-400 truncate">{artistLabel}</p>
        </div>

        <span className="hidden sm:inline text-xs font-mono text-neutral-500 shrink-0">
          {formatDurationMs(track.duration_ms)}
        </span>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={handleLikeClick}
            disabled={isLikePending}
            aria-pressed={isLiked}
            aria-label={isLiked ? `Remove ${trackName} from Liked Songs` : `Save ${trackName} to Liked Songs`}
            className={`w-8 h-8 rounded-full flex items-center justify-center transition-all cursor-pointer ${heartTone}`}
          >
            <svg
              className={`w-4 h-4 ${isLiked ? 'fill-emerald-400 stroke-emerald-400' : 'fill-none stroke-current'}`}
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
            className="w-8 h-8 rounded-full hover:bg-white/[0.1] text-neutral-300 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
          >
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24" strokeWidth="2.2">
              <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full space-y-7 animate-fadeIn">
      {/* Account Hero + Period Switcher */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-white/[0.07]">
        <div className="flex items-center gap-4 min-w-0">
          <div className="w-16 h-16 rounded-full overflow-hidden bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center shrink-0 shadow-lg">
            {avatarUrl ? (
              <img src={avatarUrl} alt={displayName} className="w-full h-full object-cover" />
            ) : (
              <span className="text-xl font-extrabold text-emerald-400">{getUserInitial(displayName)}</span>
            )}
          </div>

          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="text-2xl sm:text-3xl font-extrabold text-white tracking-tight truncate">
                {displayName}
              </h1>
              {accountTier && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono uppercase tracking-wider bg-emerald-500/12 text-emerald-400 border border-emerald-500/25">
                  {accountTier}
                </span>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-400">
              <span>Listening Overview</span>
              {countryCode && (
                <>
                  <span className="text-neutral-600" aria-hidden="true">·</span>
                  <span>{countryCode}</span>
                </>
              )}
              {followerCount !== null && (
                <>
                  <span className="text-neutral-600" aria-hidden="true">·</span>
                  <span>{followerCount.toLocaleString()} followers</span>
                </>
              )}
              {profileUrl && (
                <>
                  <span className="text-neutral-600" aria-hidden="true">·</span>
                  <a
                    href={profileUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-emerald-400 hover:text-emerald-300 font-semibold underline underline-offset-2"
                  >
                    Open Spotify Profile
                  </a>
                </>
              )}
            </div>
          </div>
        </div>

        <div
          className="inline-flex items-center gap-1 p-1 rounded-full bg-white/[0.04] border border-white/[0.08] self-start md:self-auto shrink-0"
          role="group"
          aria-label="Profile stats timeframe"
        >
          {PERIOD_OPTIONS.map(renderPeriodButton)}
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 animate-pulse">
          <div className="h-24 rounded-2xl bg-[#13161b] border border-white/[0.07]"></div>
          <div className="h-24 rounded-2xl bg-[#13161b] border border-white/[0.07]"></div>
          <div className="h-24 rounded-2xl bg-[#13161b] border border-white/[0.07]"></div>
          <div className="h-24 rounded-2xl bg-[#13161b] border border-white/[0.07]"></div>
        </div>
      ) : (
        <>
          {/* 4 Studio Metric Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-[#13161b] border border-white/[0.07] p-4 space-y-1">
              <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                #1 Top Artist
              </p>
              <p className="text-lg font-extrabold text-white truncate">
                {numberOneArtist ? numberOneArtist.name : 'No data yet'}
              </p>
              <p className="text-xs text-neutral-400">
                {topArtists.length} top artists ranked
              </p>
            </div>

            <div className="rounded-2xl bg-[#13161b] border border-white/[0.07] p-4 space-y-1">
              <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                Top Genre
              </p>
              <p className="text-lg font-extrabold text-white truncate">
                {topGenres[0] ? topGenres[0].name : 'Eclectic Mix'}
              </p>
              <p className="text-xs text-neutral-400">
                {topGenres.length > 0 ? `${topGenres.length} recurring genres` : 'Across your top roster'}
              </p>
            </div>

            <div className="rounded-2xl bg-[#13161b] border border-white/[0.07] p-4 space-y-1">
              <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                Listening Vibe
              </p>
              <p className="text-lg font-extrabold text-white truncate">
                {tasteLabel}
              </p>
              <p className="text-xs text-neutral-400">
                {avgPopularity !== null ? `Avg. popularity ${avgPopularity}/100` : `${uniqueTrackArtistsCount} artists in top tracks`}
              </p>
            </div>

            <div className="rounded-2xl bg-[#13161b] border border-white/[0.07] p-4 space-y-1">
              <p className="text-[10px] font-mono uppercase tracking-widest text-neutral-500">
                Avg. Track Length
              </p>
              <p className="text-lg font-extrabold text-white font-mono">
                {formatDurationMs(avgDurationMs)}
              </p>
              <p className="text-xs text-neutral-400">
                Across {topTracks.length} top tracks
              </p>
            </div>
          </div>

          {/* Genre Breakdown (shown whenever Spotify returns genre tags) */}
          {topGenres.length > 0 && (
            <section className="rounded-2xl bg-[#13161b] border border-white/[0.07] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-white tracking-tight">Top Genres</h2>
                <span className="text-[11px] text-neutral-500">Share across your top artists</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-3">
                {topGenres.map(renderGenreBar)}
              </div>
            </section>
          )}

          {/* Top Artists Circular Showcase */}
          <section className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-white tracking-tight">Top Artists</h2>
                <p className="text-xs text-neutral-400">
                  Tap <strong className="text-neutral-200">+ Blend</strong> on any artist to add them directly to your Custom Blend seeds.
                </p>
              </div>
            </div>

            {topArtists.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3.5">
                {topArtists.slice(0, 10).map(renderTopArtistCard)}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#13161b] border border-white/[0.07] py-10 text-center text-xs text-neutral-400">
                No top artist stats available for this timeframe yet.
              </div>
            )}
          </section>

          {/* Top Tracks Playable List */}
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-bold text-white tracking-tight">Top Tracks</h2>
              <p className="text-xs text-neutral-400">
                Your most played songs in this period — click any track to play immediately.
              </p>
            </div>

            {topTracks.length > 0 ? (
              <div className="space-y-2">
                {topTracks.slice(0, 10).map(renderTopTrackRow)}
              </div>
            ) : (
              <div className="rounded-2xl bg-[#13161b] border border-white/[0.07] py-10 text-center text-xs text-neutral-400">
                No top tracks available for this timeframe yet.
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
