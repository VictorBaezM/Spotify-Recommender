/**
 * Renders non-blocking confirmation and error toasts with optional action links/buttons.
 *
 * @param {{ toasts: Array<object>, onDismiss: Function, hasDockedPlayer: boolean }} props
 */
export function ToastContainer({ toasts, onDismiss, hasDockedPlayer }) {
  if (!toasts || toasts.length === 0) {
    return null;
  }

  const bottomOffsetClass = hasDockedPlayer ? 'bottom-32 md:bottom-28' : 'bottom-6';

  function getToastToneClasses(type) {
    if (type === 'success') {
      return 'border-emerald-500/35 bg-[#121916]/95 text-emerald-100';
    }
    if (type === 'error') {
      return 'border-red-500/35 bg-[#1c1214]/95 text-red-100';
    }
    if (type === 'warning') {
      return 'border-amber-500/35 bg-[#1b1710]/95 text-amber-100';
    }
    return 'border-white/15 bg-[#16191e]/95 text-neutral-100';
  }

  function getToastBadge(type) {
    if (type === 'success') {
      return { symbol: '✓', classes: 'bg-emerald-500/20 text-emerald-400 border-emerald-500/30' };
    }
    if (type === 'error') {
      return { symbol: '!', classes: 'bg-red-500/20 text-red-400 border-red-500/30' };
    }
    if (type === 'warning') {
      return { symbol: '!', classes: 'bg-amber-500/20 text-amber-400 border-amber-500/30' };
    }
    return { symbol: 'i', classes: 'bg-sky-500/20 text-sky-400 border-sky-500/30' };
  }

  function renderToastItem(toast) {
    const badge = getToastBadge(toast.type);

    function handleDismissClick() {
      onDismiss(toast.id);
    }

    function handleActionClick() {
      if (toast.action && typeof toast.action.onClick === 'function') {
        toast.action.onClick();
      }
      onDismiss(toast.id);
    }

    return (
      <div
        key={toast.id}
        role="status"
        aria-live="polite"
        className={`pointer-events-auto flex items-center gap-3 px-4 py-3 rounded-2xl border shadow-2xl backdrop-blur-xl animate-slideUp max-w-md ${getToastToneClasses(toast.type)}`}
      >
        <span className={`w-6 h-6 rounded-full border flex items-center justify-center text-xs font-bold shrink-0 ${badge.classes}`}>
          {badge.symbol}
        </span>

        <p className="text-xs sm:text-sm font-medium leading-snug flex-1 min-w-0">
          {toast.message}
        </p>

        {toast.action && toast.action.href && (
          <a
            href={toast.action.href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-xs font-bold text-emerald-400 hover:text-emerald-300 underline underline-offset-2 whitespace-nowrap shrink-0"
          >
            {toast.action.label}
          </a>
        )}

        {toast.action && !toast.action.href && typeof toast.action.onClick === 'function' && (
          <button
            type="button"
            onClick={handleActionClick}
            className="px-2.5 py-1 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-neutral-950 text-xs font-bold whitespace-nowrap transition-colors cursor-pointer shrink-0"
          >
            {toast.action.label}
          </button>
        )}

        <button
          type="button"
          onClick={handleDismissClick}
          className="text-neutral-400 hover:text-white transition-colors p-1 cursor-pointer shrink-0"
          aria-label="Dismiss notification"
        >
          ✕
        </button>
      </div>
    );
  }

  return (
    <div className={`fixed right-4 sm:right-6 z-50 flex flex-col items-end gap-2.5 pointer-events-none transition-all duration-300 ${bottomOffsetClass}`}>
      {toasts.map(renderToastItem)}
    </div>
  );
}
