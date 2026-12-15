import { useState, useEffect } from 'react';
import { CustomArtistSelector } from './CustomArtistSelector';

const TIME_RANGE_OPTIONS = [
  {
    id: 'short_term',
    label: 'Past Month',
    description: 'Based on the artists you have played most over the last 4 weeks.',
  },
  {
    id: 'medium_term',
    label: 'Past 6 Months',
    description: 'A balanced snapshot of your recent favorite artists on Spotify.',
  },
  {
    id: 'long_term',
    label: 'All Time',
    description: 'Drawn from your long-term staple artists across your full history.',
  },
];

function getTimeRangeLabel(rangeId) {
  for (const option of TIME_RANGE_OPTIONS) {
    if (option.id === rangeId) {
      return option.label;
    }
  }
  return 'Past 6 Months';
}

function formatCooldownText(seconds) {
  const minutes = Math.floor(seconds / 60);
  const remainder = String(seconds % 60).padStart(2, '0');
  return `Cooldown: ${minutes}:${remainder}`;
}

function getModalHeading(stage, isCustom) {
  if (stage === 'confirm') {
    return isCustom ? 'Confirm Custom Blend' : 'Confirm New Mix';
  }
  return isCustom ? 'New Custom Blend' : 'New Auto Profile Mix';
}

function renderConfirmArtistChip(artist) {
  return (
    <span
      key={artist.id || artist.name}
      className="px-2.5 py-1 rounded-full text-xs font-semibold bg-emerald-500/12 text-emerald-300 border border-emerald-500/25"
    >
      {artist.name}
    </span>
  );
}

/**
 * Unified configuration & confirmation submenu modal for launching a new
 * Auto Profile scan or Custom Blend run with an explicit confirmation step.
 *
 * @param {{
 *   isOpen: boolean,
 *   mode: 'auto' | 'custom',
 *   timeRange: string,
 *   tokenRef: object,
 *   customArtists: Array<object>,
 *   cooldown: number,
 *   onChangeTimeRange: Function,
 *   onAddCustomArtist: Function,
 *   onRemoveCustomArtist: Function,
 *   onConfirmRun: Function,
 *   onClose: Function,
 * }} props
 */
export function RunConfigModal({
  isOpen,
  mode,
  timeRange,
  tokenRef,
  customArtists,
  cooldown,
  onChangeTimeRange,
  onAddCustomArtist,
  onRemoveCustomArtist,
  onConfirmRun,
  onClose,
}) {
  const [stage, setStage] = useState('configure');

  useEffect(function registerEscapeToCloseRunMenu() {
    if (!isOpen) {
      return undefined;
    }

    function handleKeyDown(event) {
      if (event.key === 'Escape') {
        setStage('configure');
        onClose();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return function unregisterEscapeToCloseRunMenu() {
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [isOpen, onClose]);

  if (!isOpen) {
    return null;
  }

  const isCustom = mode === 'custom';
  const canProceed = isCustom ? customArtists.length > 0 : true;
  const dialogTitle = isCustom ? 'Configure Custom Blend' : 'Configure Auto Profile';

  function handleCloseMenu() {
    setStage('configure');
    onClose();
  }

  function handleBackdropClick(event) {
    if (event.target === event.currentTarget) {
      handleCloseMenu();
    }
  }

  function handleContinueToConfirm() {
    if (!canProceed) {
      return;
    }
    setStage('confirm');
  }

  function handleBackToConfigure() {
    setStage('configure');
  }

  function handleConfirmClick() {
    if (cooldown > 0 || !canProceed) {
      return;
    }
    setStage('configure');
    onConfirmRun();
  }

  function renderTimeRangeOption(option) {
    const isSelected = timeRange === option.id;
    const cardTone = isSelected
      ? 'bg-emerald-500/[0.1] border-emerald-500/40'
      : 'bg-white/[0.02] hover:bg-white/[0.05] border-white/[0.08]';

    function handleSelectOption() {
      onChangeTimeRange(option.id);
    }

    return (
      <button
        key={option.id}
        type="button"
        onClick={handleSelectOption}
        aria-pressed={isSelected}
        aria-label={`Use top artists from ${option.label}`}
        className={`w-full text-left p-3.5 rounded-xl border transition-all cursor-pointer flex items-start gap-3 ${cardTone}`}
      >
        <span
          className={`mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors ${
            isSelected ? 'border-emerald-400' : 'border-white/25'
          }`}
          aria-hidden="true"
        >
          {isSelected && <span className="w-2 h-2 rounded-full bg-emerald-400"></span>}
        </span>
        <div className="min-w-0 space-y-0.5">
          <p className="text-sm font-bold text-white leading-snug">{option.label}</p>
          <p className="text-xs text-neutral-400 leading-relaxed">{option.description}</p>
        </div>
      </button>
    );
  }

  function renderModalBody() {
    if (stage === 'confirm') {
      return (
        <div className="rounded-xl bg-white/[0.03] border border-white/[0.08] p-4 space-y-3">
          {isCustom ? (
            <>
              <p className="text-sm text-neutral-200 leading-relaxed">
                Ready to discover fresh, unheard songs inspired by these artists?
              </p>
              <div className="flex flex-wrap gap-1.5">
                {customArtists.map(renderConfirmArtistChip)}
              </div>
            </>
          ) : (
            <p className="text-sm text-neutral-200 leading-relaxed">
              Ready to scan your top Spotify artists from{' '}
              <strong className="text-white">{getTimeRangeLabel(timeRange)}</strong> and build a fresh list of unheard songs?
            </p>
          )}
          <p className="text-xs text-neutral-400 leading-relaxed">
            This will replace your current recommendations and update <strong className="text-neutral-300">My Co-Listening Mix</strong> in Spotify.
          </p>
        </div>
      );
    }

    if (isCustom) {
      return (
        <CustomArtistSelector
          tokenRef={tokenRef}
          selectedArtists={customArtists}
          onAddArtist={onAddCustomArtist}
          onRemoveArtist={onRemoveCustomArtist}
        />
      );
    }

    return (
      <div className="space-y-2.5" role="group" aria-label="Listening history timeframe">
        <p className="text-xs text-neutral-400">
          Choose which timeframe of your Spotify listening history to sample top artists from:
        </p>
        {TIME_RANGE_OPTIONS.map(renderTimeRangeOption)}
      </div>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={dialogTitle}
      onClick={handleBackdropClick}
      className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-fadeIn"
    >
      <div className="w-full max-w-lg rounded-2xl bg-[#14171c] border border-white/12 shadow-2xl overflow-hidden flex flex-col max-h-[88vh] animate-scaleIn">
        <div className="px-5 py-4 border-b border-white/[0.08] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-[10px] font-mono uppercase tracking-widest text-emerald-400 font-semibold">
              {stage === 'confirm' ? 'Step 2 of 2 · Confirm' : 'Step 1 of 2 · Configure'}
            </p>
            <h3 className="text-base font-bold text-white tracking-tight mt-0.5">
              {getModalHeading(stage, isCustom)}
            </h3>
          </div>

          <button
            type="button"
            onClick={handleCloseMenu}
            aria-label="Close mix setup menu"
            className="w-8 h-8 rounded-full hover:bg-white/10 text-neutral-400 hover:text-white flex items-center justify-center text-xs font-bold transition-colors cursor-pointer shrink-0"
          >
            ✕
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4">
          {renderModalBody()}
        </div>

        <div className="px-5 py-3.5 border-t border-white/[0.08] bg-white/[0.02] flex items-center justify-end gap-2">
          {stage === 'configure' ? (
            <>
              <button
                type="button"
                onClick={handleCloseMenu}
                className="px-4 py-2 rounded-full text-xs font-semibold text-neutral-400 hover:text-white transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleContinueToConfirm}
                disabled={!canProceed}
                className="px-5 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-950 text-xs font-bold transition-all active:scale-95 cursor-pointer"
              >
                Continue
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleBackToConfigure}
                className="px-4 py-2 rounded-full text-xs font-semibold text-neutral-300 hover:text-white hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmClick}
                disabled={cooldown > 0 || !canProceed}
                className="px-5 py-2 rounded-full bg-emerald-500 hover:bg-emerald-400 disabled:opacity-40 disabled:cursor-not-allowed text-neutral-950 text-xs font-bold transition-all active:scale-95 cursor-pointer"
              >
                {cooldown > 0 ? formatCooldownText(cooldown) : 'Confirm & Find Songs'}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
