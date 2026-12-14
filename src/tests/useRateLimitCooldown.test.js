import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { useRateLimitCooldown } from '../hooks/useRateLimitCooldown';

describe('useRateLimitCooldown', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    sessionStorage.clear();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('tracks active session cooldown, ticks down every second, and cleans up expiry', () => {
    sessionStorage.setItem('spotify_rate_limit_expiry', String(Date.now() + 3000));
    const { result } = renderHook(() => useRateLimitCooldown());

    expect(result.current).toBe(3);

    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(result.current).toBe(2);

    act(() => {
      vi.advanceTimersByTime(2000);
    });
    expect(result.current).toBe(0);
    expect(sessionStorage.getItem('spotify_rate_limit_expiry')).toBeNull();
  });

  it('updates immediately when spotify_rate_limit_updated event fires', () => {
    const { result } = renderHook(() => useRateLimitCooldown());
    expect(result.current).toBe(0);

    act(() => {
      sessionStorage.setItem('spotify_rate_limit_expiry', String(Date.now() + 10000));
      window.dispatchEvent(new Event('spotify_rate_limit_updated'));
    });
    expect(result.current).toBe(10);
  });
});
