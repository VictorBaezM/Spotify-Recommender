import { useState } from 'react';

function getStepTextClass(isDone, isActive) {
  if (isActive) {
    return 'text-emerald-400 font-semibold';
  }
  if (isDone) {
    return 'text-neutral-300';
  }
  return 'text-neutral-500';
}

function getStepBadgeClass(isDone, isActive) {
  if (isDone) {
    return 'bg-emerald-500/20 border-emerald-500 text-emerald-400 font-bold';
  }
  if (isActive) {
    return 'border-emerald-400 text-emerald-400 animate-pulse bg-emerald-500/15';
  }
  return 'border-white/15 text-neutral-600';
}

function getStepSymbol(isDone, isActive) {
  if (isDone) {
    return '✓';
  }
  if (isActive) {
    return '→';
  }
  return '○';
}

function getLogColorClass(logLine) {
  if (logLine.includes('Error') || logLine.includes('failed') || logLine.includes('Failed')) {
    return 'text-red-400';
  }
  if (logLine.includes('Warning') || logLine.includes('429') || logLine.includes('limited')) {
    return 'text-amber-400';
  }
  if (logLine.includes('Success') || logLine.includes('success')) {
    return 'text-emerald-400';
  }
  if (logLine.includes('triggered') || logLine.includes('started') || logLine.includes('Triggered')) {
    return 'text-sky-400';
  }
  return 'text-neutral-400';
}

function scrollLogContainerToBottom(element) {
  if (element) {
    element.scrollTop = element.scrollHeight;
  }
}

/**
 * Renders live step-by-step progress, circular progress ring, linear progress bar,
 * and an expandable technical diagnostics console while the pipeline runs.
 *
 * @param {{ step: number, progress: number, steps: Array<string>, logs: Array<string> }} props
 */
export function LoadingScreen({ step, progress, steps, logs }) {
  const [showLogs, setShowLogs] = useState(false);

  const safeStep = step >= 0 ? step : 0;
  const stepFraction = progress > 0 ? progress / 100 : 0;
  const smoothPercent = Math.min(99, Math.round(((safeStep + stepFraction) / steps.length) * 100));
  const strokeRatio = step >= 0 ? Math.min(1, (safeStep + Math.max(0.15, stepFraction)) / steps.length) : 0;
  const strokeOffset = 251.2 - 251.2 * strokeRatio;

  function handleToggleLogs() {
    setShowLogs(function flipLogsVisibility(previous) {
      return !previous;
    });
  }

  function renderStepItem(label, index) {
    const isDone = index < step;
    const isActive = index === step;

    return (
      <li
        key={label}
        className={`flex items-center gap-3 text-sm transition-all duration-300 ${getStepTextClass(isDone, isActive)}`}
      >
        <div className={`flex items-center justify-center w-5 h-5 rounded-full border text-[11px] shrink-0 transition-all duration-300 ${getStepBadgeClass(isDone, isActive)}`}>
          {getStepSymbol(isDone, isActive)}
        </div>
        <div className="flex-1 flex justify-between items-center gap-2">
          <span>{label}</span>
          {isActive && progress >= 0 && (
            <span className="text-xs font-mono px-2 py-0.5 rounded-md bg-emerald-500/12 text-emerald-400 border border-emerald-500/25">
              {progress}%
            </span>
          )}
        </div>
      </li>
    );
  }

  function renderLogLine(logLine, index) {
    return (
      <div key={index} className={`leading-relaxed break-words ${getLogColorClass(logLine)}`}>
        {logLine}
      </div>
    );
  }

  return (
    <div className="flex flex-col items-center justify-center text-gray-200 w-full max-w-xl mx-auto">
      <div className="w-full bg-[#13161b] rounded-2xl border border-white/[0.08] p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="text-center space-y-1.5">
          <h2 className="text-xl sm:text-2xl font-extrabold tracking-tight text-white">
            Building Your Recommendations
          </h2>
          <p className="text-xs sm:text-sm text-neutral-400">
            Discovering fresh, unheard tracks through verified Spotify co-listening playlists.
          </p>
        </div>

        <div className="flex flex-col items-center gap-4 py-2">
          <div className="relative flex items-center justify-center w-24 h-24 rounded-full bg-[#0b0c0e] border border-white/10 shadow-inner">
            <div className="absolute inset-0 rounded-full border-2 border-emerald-500/40 animate-ping opacity-25"></div>
            <svg className="w-20 h-20 transform -rotate-90" viewBox="0 0 100 100">
              <circle cx="50" cy="50" r="40" stroke="rgba(255, 255, 255, 0.08)" strokeWidth="6" fill="transparent" />
              <circle
                cx="50"
                cy="50"
                r="40"
                stroke="#1DB954"
                strokeWidth="6"
                strokeLinecap="round"
                fill="transparent"
                strokeDasharray="251.2"
                strokeDashoffset={strokeOffset}
                className="transition-all duration-500 ease-out"
              />
            </svg>
            <span className="absolute text-sm font-bold text-white font-mono">
              {smoothPercent}%
            </span>
          </div>

          <div className="w-full h-1.5 rounded-full bg-white/[0.07] overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-emerald-600 to-emerald-400 transition-all duration-500 ease-out"
              style={{ width: `${Math.max(6, smoothPercent)}%` }}
            ></div>
          </div>
        </div>

        <ul className="space-y-3 pt-1">
          {steps.map(renderStepItem)}
        </ul>

        {logs && logs.length > 0 && (
          <div className="pt-2 border-t border-white/[0.07] space-y-2.5 text-left">
            <button
              type="button"
              onClick={handleToggleLogs}
              className="flex items-center justify-between w-full text-xs font-semibold text-neutral-400 hover:text-white transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-2">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                <span>{showLogs ? 'Hide technical progress log' : `Show technical progress log (${logs.length})`}</span>
              </span>
              <span className="font-mono text-[10px]">{showLogs ? '▲' : '▼'}</span>
            </button>

            {showLogs && (
              <div
                className="max-h-36 overflow-y-auto rounded-xl border border-white/10 bg-[#0b0c0e] p-3 text-[11px] font-mono text-neutral-300 space-y-1.5 select-text"
                ref={scrollLogContainerToBottom}
              >
                {logs.map(renderLogLine)}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
