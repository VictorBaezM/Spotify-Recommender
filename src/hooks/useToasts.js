import { useState, useCallback, useRef, useEffect } from 'react';

const DEFAULT_TOAST_DURATION_MS = 4000;
const ACTION_TOAST_DURATION_MS = 8000;
const MAX_VISIBLE_TOASTS = 3;

/**
 * Manages transient, auto-dismissing toast notifications with optional inline actions.
 *
 * @returns {{ toasts: Array<object>, addToast: Function, dismissToast: Function }}
 */
export function useToasts() {
  const [toasts, setToasts] = useState([]);
  const nextIdRef = useRef(1);
  const timersRef = useRef(new Map());

  const dismissToast = useCallback(function removeToastById(toastId) {
    const timer = timersRef.current.get(toastId);
    if (timer) {
      clearTimeout(timer);
      timersRef.current.delete(toastId);
    }
    setToasts(function filterToastList(previous) {
      const remaining = [];
      for (const toast of previous) {
        if (toast.id !== toastId) {
          remaining.push(toast);
        }
      }
      return remaining;
    });
  }, []);

  const addToast = useCallback(function pushToast(toastConfig) {
    const id = nextIdRef.current;
    nextIdRef.current += 1;

    const entry = {
      id: id,
      type: toastConfig.type || 'info',
      message: toastConfig.message || '',
      action: toastConfig.action || null,
    };

    setToasts(function appendToast(previous) {
      const nextList = [...previous, entry];
      if (nextList.length > MAX_VISIBLE_TOASTS) {
        return nextList.slice(nextList.length - MAX_VISIBLE_TOASTS);
      }
      return nextList;
    });

    const duration = entry.action ? ACTION_TOAST_DURATION_MS : DEFAULT_TOAST_DURATION_MS;
    const timerId = setTimeout(function autoDismissToast() {
      dismissToast(id);
    }, duration);
    timersRef.current.set(id, timerId);

    return id;
  }, [dismissToast]);

  useEffect(function cleanupToastTimers() {
    const timerMap = timersRef.current;
    return function clearAllToastTimers() {
      for (const timer of timerMap.values()) {
        clearTimeout(timer);
      }
      timerMap.clear();
    };
  }, []);

  return {
    toasts: toasts,
    addToast: addToast,
    dismissToast: dismissToast,
  };
}
