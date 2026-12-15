import { useState, useEffect } from 'react';
import { RATE_LIMIT_EXPIRY_KEY, RATE_LIMIT_EVENT } from '../api/spotify';

function readRemainingCooldownSeconds() {
  try {
    const expiryValue = sessionStorage.getItem(RATE_LIMIT_EXPIRY_KEY);
    if (!expiryValue) {
      return 0;
    }
    const expiryTimestamp = parseInt(expiryValue, 10);
    if (Number.isNaN(expiryTimestamp)) {
      return 0;
    }
    return Math.max(0, Math.ceil((expiryTimestamp - Date.now()) / 1000));
  } catch {
    return 0;
  }
}

/**
 * Tracks the remaining Spotify HTTP 429 rate-limit cooldown in whole seconds.
 *
 * @returns {number} Remaining cooldown seconds (`0` when inactive).
 */
export function useRateLimitCooldown() {
  const [cooldown, setCooldown] = useState(0);

  useEffect(function subscribeToCooldown() {
    function syncCooldown() {
      setCooldown(readRemainingCooldownSeconds());
    }

    function tickCooldown() {
      const remaining = readRemainingCooldownSeconds();
      setCooldown(function updateRemaining(previous) {
        if (remaining === 0 && previous > 0) {
          try {
            sessionStorage.removeItem(RATE_LIMIT_EXPIRY_KEY);
          } catch {
            // Ignore storage unavailability
          }
        }
        return remaining;
      });
    }

    syncCooldown();
    const intervalId = setInterval(tickCooldown, 1000);
    window.addEventListener(RATE_LIMIT_EVENT, syncCooldown);

    return function cleanupCooldownSubscription() {
      clearInterval(intervalId);
      window.removeEventListener(RATE_LIMIT_EVENT, syncCooldown);
    };
  }, []);

  return cooldown;
}
