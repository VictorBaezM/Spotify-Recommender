const TIME_RANGE_OPTIONS = [
  { id: 'short_term', label: 'Past Month' },
  { id: 'medium_term', label: 'Past 6 Months' },
  { id: 'long_term', label: 'All Time' },
];

function getActionButtonClasses(isTimeRangeChanged, isDisabled) {
  const base = 'px-5 py-2.5 rounded-full text-xs font-bold flex items-center justify-center gap-1.5 transition-all active:scale-95 shrink-0';
  if (isDisabled) {
    return `${base} bg-white/[0.06] text-neutral-500 cursor-not-allowed`;
  }
  if (isTimeRangeChanged) {
    return `${base} bg-emerald-500 hover:bg-emerald-400 text-neutral-950 shadow-md shadow-emerald-500/15 cursor-pointer`;
  }
  return `${base} bg-white/[0.09] hover:bg-white/[0.16] text-white cursor-pointer`;
}

function renderSeedChip(artist) {
  return (
    <span
      key={artist.id || artist.name}
      className="px-2.5 py-0.5 rounded-full text-[11px] font-medium bg-white/[0.04] text-neutral-300 border border-white/[0.07]"
    >
      {artist.name}
    </span>
  );
}

/**
 * View-specific control panel for Auto Profile: lets the user choose which
 * Spotify listening history timeframe to sample, displays the auto-selected
 * seed artists, and provides the manual trigger button to generate a new mix.
 *
 * @param {{
 *   timeRange: string,
 *   loadedTimeRange: string,
 *   seedArtists: Array<object>,
 *   showSeedArtists: boolean,
 *   isPipelineRunning: boolean,
 *   cooldown: number,
 *   onChangeTimeRange: Function,
 *   onRunAutoProfile: Function,
 * }} props
 */
export function AutoProfilePanel({
  timeRange,
  loadedTimeRange,
  seedArtists,
  showSeedArtists,
  isPipelineRunning,
  cooldown,
  onChangeTimeRange,
  onRunAutoProfile,
}) {
  const isTimeRangeChanged = Boolean(loadedTimeRange && timeRange !== loadedTimeRange);
  const isDisabled = isPipelineRunning || cooldown > 0;
  const actionLabel = isTimeRangeChanged ? 'Apply & Find Songs' : 'Find New Songs';

  function renderTimeRangePill(option) {
    const isSelected = timeRange === option.id;
    const pillTone = isSelected
      ? 'bg-emerald-500 text-neutral-950 font-bold shadow-xs'
      : 'text-neutral-300 hover:text-white hover:bg-white/[0.06] font-medium';

    function handleSelectRange() {
      onChangeTimeRange(option.id);
    }

    return (
      <button
        key={option.id}
        type="button"
        onClick={handleSelectRange}
        disabled={isPipelineRunning}
        aria-pressed={isSelected}
        aria-label={`Use top artists from ${option.label}`}
        className={`px-3.5 py-1.5 rounded-full text-xs transition-all cursor-pointer disabled:opacity-50 ${pillTone}`}
      >
        {option.label}
      </button>
    );
  }

  return (
    <section className="w-full bg-[#13161b] border border-white/[0.08] rounded-2xl p-5 sm:p-6 shadow-xl space-y-4 animate-fadeIn">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="space-y-2.5">
          <div className="space-y-0.5">
            <h2 className="text-sm font-bold text-white tracking-tight">Auto Profile</h2>
            <p className="text-xs text-neutral-400">
              Choose which part of your Spotify history to pick top artists from.
            </p>
          </div>

          <div
            className="inline-flex flex-wrap items-center gap-1 p-1 rounded-full bg-[#0b0c0e] border border-white/[0.08]"
            role="group"
            aria-label="Listening history timeframe"
          >
            {TIME_RANGE_OPTIONS.map(renderTimeRangePill)}
          </div>
        </div>

        <button
          type="button"
          onClick={onRunAutoProfile}
          disabled={isDisabled}
          className={getActionButtonClasses(isTimeRangeChanged, isDisabled)}
        >
          <svg
            className={`w-3.5 h-3.5 ${isPipelineRunning ? 'animate-spin' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
            strokeWidth="2.2"
          >
            <path strokeLinecap="round" strokeLinejoin="round" d="M4 4v5h.582m15.356 2A8.001 8.001 0 1121.21 7.89M9 11l3-3m0 0l3 3m-3-3v12" />
          </svg>
          <span>{isPipelineRunning ? 'Finding Songs...' : actionLabel}</span>
        </button>
      </div>

      {showSeedArtists && seedArtists.length > 0 && (
        <div className="pt-3 border-t border-white/[0.06] flex flex-wrap items-center gap-2">
          <span className="text-[11px] font-medium text-neutral-500">Artists used:</span>
          {seedArtists.map(renderSeedChip)}
        </div>
      )}
    </section>
  );
}
