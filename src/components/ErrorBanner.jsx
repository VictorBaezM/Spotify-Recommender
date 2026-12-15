const BUTTON_BASE_CLASSES = 'px-4 py-2 text-xs font-semibold rounded-lg transition-all duration-200 shadow-md flex items-center gap-1.5';

function formatCooldown(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(remainder).padStart(2, '0')}`;
}

/**
 * Displays recoverable pipeline errors or active Spotify rate-limit cooldown status.
 *
 * @param {{ error: object|null, onRetry: Function, onLogout: Function, cooldown: number }} props
 */
export function ErrorBanner({ error, onRetry, onLogout, cooldown }) {
  if (!error) {
    return null;
  }

  const isLocked = cooldown > 0;
  const containerTone = isLocked
    ? 'border-amber-500/20 from-amber-950/40 to-neutral-900/60'
    : 'border-red-500/20 from-red-950/40 to-neutral-900/60';
  const badgeTone = isLocked
    ? 'bg-amber-500/10 text-amber-400 border-amber-500/20 animate-pulse'
    : 'bg-red-500/10 text-red-400 border-red-500/20';
  const retryTone = isLocked
    ? 'bg-neutral-800 border border-neutral-700 text-neutral-500 cursor-not-allowed select-none'
    : 'bg-emerald-500 hover:bg-emerald-400 text-neutral-950 hover:scale-[1.03] active:scale-[0.97] cursor-pointer';

  return (
    <div
      className={`w-full max-w-xl mx-auto my-6 p-6 rounded-2xl border bg-gradient-to-br backdrop-blur-md text-gray-200 shadow-2xl flex flex-col md:flex-row items-center justify-between gap-6 transition-all duration-300 ${containerTone}`}
      role="alert"
    >
      <div className="flex items-start gap-4 flex-1">
        <div className={`flex items-center justify-center w-10 h-10 rounded-full border shrink-0 font-mono font-bold text-lg select-none transition-all duration-300 ${badgeTone}`}>
          {isLocked ? '⏳' : '!'}
        </div>
        <div className="space-y-1 text-center md:text-left flex-1">
          <h3 className="font-bold text-white tracking-wide">
            {isLocked ? 'API Rate Cooldown Active' : 'Something went wrong'}
          </h3>
          {isLocked ? (
            <p className="text-sm text-amber-400/90 leading-relaxed font-medium">
              ⚠️ Spotify rate limits exceeded. To protect your API budget, retry attempts are temporarily locked. Remaining:{' '}
              <span className="font-mono font-bold bg-amber-500/10 px-1.5 py-0.5 rounded border border-amber-500/20">
                {formatCooldown(cooldown)}
              </span>
            </p>
          ) : (
            <p className="text-sm text-neutral-400 leading-relaxed">{error.message}</p>
          )}
        </div>
      </div>

      <div className="flex flex-wrap justify-center gap-3 shrink-0">
        {error.recoverable && (
          <button
            onClick={onRetry}
            disabled={isLocked}
            className={`${BUTTON_BASE_CLASSES} ${retryTone}`}
          >
            {isLocked ? (
              <>
                <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-pulse"></span>
                Cooldown: {formatCooldown(cooldown)}
              </>
            ) : (
              'Try Again'
            )}
          </button>
        )}
        <button
          onClick={onLogout}
          className={`${BUTTON_BASE_CLASSES} bg-neutral-800 hover:bg-neutral-700 text-neutral-300 border border-neutral-700 hover:scale-[1.03] active:scale-[0.97] cursor-pointer`}
        >
          Log Out
        </button>
      </div>
    </div>
  );
}
