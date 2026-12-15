import { useState, useEffect, useCallback, useRef } from 'react';
import {
  checkLibraryContains,
  saveTracksToLibrary,
  removeTracksFromLibrary,
  getLastSpotifyError,
} from '../api/spotify';

const EMPTY_MAP = {};

function getTrackUri(track) {
  if (!track) {
    return null;
  }
  if (track.uri) {
    return track.uri;
  }
  if (track.id) {
    return `spotify:track:${track.id}`;
  }
  return null;
}

function isScopeError(apiError) {
  if (!apiError) {
    return false;
  }
  return apiError.status === 403 || apiError.status === 401;
}

/**
 * Tracks and toggles Spotify "Liked Songs" status for displayed tracks via
 * Spotify 2026 `/me/library` endpoints with optimistic updates and graceful
 * scope-upgrade prompts for older OAuth sessions.
 *
 * @param {object|null} token - Active Spotify OAuth token.
 * @param {object} tokenRef - Mutable Spotify token ref.
 * @param {Array<object>} tracks - Visible tracks to hydrate saved status for.
 * @param {Function} onNotify - Toast notification callback.
 * @param {Function} onReconnect - Callback to trigger Spotify re-authentication.
 * @returns {{ likedMap: Record<string, boolean>, pendingMap: Record<string, boolean>, needsScopeUpgrade: boolean, toggleLike: Function, likeTracksBatch: Function }}
 */
export function useLikedTracks(token, tokenRef, tracks, onNotify, onReconnect) {
  const currentTokenKey = token ? token.access_token : null;
  const [libraryState, setLibraryState] = useState({
    tokenKey: null,
    likedMap: EMPTY_MAP,
    pendingMap: EMPTY_MAP,
    needsScopeUpgrade: false,
  });

  const isCurrentSession = Boolean(currentTokenKey && libraryState.tokenKey === currentTokenKey);
  const likedMap = isCurrentSession ? libraryState.likedMap : EMPTY_MAP;
  const pendingMap = isCurrentSession ? libraryState.pendingMap : EMPTY_MAP;
  const needsScopeUpgrade = isCurrentSession ? libraryState.needsScopeUpgrade : false;

  const checkedSessionRef = useRef({ tokenKey: null, ids: new Set() });
  const likedMapRef = useRef(likedMap);
  useEffect(function syncLikedMapRef() {
    likedMapRef.current = likedMap;
  }, [likedMap]);

  useEffect(function hydrateSavedTrackStatus() {
    if (!currentTokenKey || !Array.isArray(tracks) || tracks.length === 0) {
      return undefined;
    }

    if (checkedSessionRef.current.tokenKey !== currentTokenKey) {
      checkedSessionRef.current = { tokenKey: currentTokenKey, ids: new Set() };
    }

    const checkedIds = checkedSessionRef.current.ids;
    const uncheckedTracks = [];
    for (const track of tracks) {
      if (track && track.id && !checkedIds.has(track.id)) {
        const uri = getTrackUri(track);
        if (uri) {
          uncheckedTracks.push({ id: track.id, uri: uri });
        }
      }
    }

    if (uncheckedTracks.length === 0) {
      return undefined;
    }

    let cancelled = false;
    const urisToCheck = [];
    for (const item of uncheckedTracks) {
      checkedIds.add(item.id);
      urisToCheck.push(item.uri);
    }

    async function fetchLibraryMembership() {
      const membership = await checkLibraryContains(urisToCheck, tokenRef);
      if (cancelled || !membership) {
        return;
      }

      setLibraryState(function mergeLibraryState(previous) {
        const baseLiked = previous.tokenKey === currentTokenKey ? previous.likedMap : EMPTY_MAP;
        const basePending = previous.tokenKey === currentTokenKey ? previous.pendingMap : EMPTY_MAP;
        const baseUpgrade = previous.tokenKey === currentTokenKey ? previous.needsScopeUpgrade : false;
        const nextLikedMap = { ...baseLiked };
        for (const item of uncheckedTracks) {
          if (typeof membership[item.uri] === 'boolean') {
            nextLikedMap[item.id] = membership[item.uri];
          }
        }
        return {
          tokenKey: currentTokenKey,
          likedMap: nextLikedMap,
          pendingMap: basePending,
          needsScopeUpgrade: baseUpgrade,
        };
      });
    }

    fetchLibraryMembership();
    return function cancelLibraryCheck() {
      cancelled = true;
    };
  }, [currentTokenKey, tokenRef, tracks]);

  const toggleLike = useCallback(async function handleToggleLike(track) {
    if (!currentTokenKey || !track || !track.id) {
      return false;
    }

    const uri = getTrackUri(track);
    if (!uri) {
      return false;
    }

    const trackId = track.id;
    const wasLiked = Boolean(likedMapRef.current[trackId]);
    const nextLiked = !wasLiked;

    setLibraryState(function setOptimisticState(previous) {
      const baseLiked = previous.tokenKey === currentTokenKey ? previous.likedMap : EMPTY_MAP;
      const basePending = previous.tokenKey === currentTokenKey ? previous.pendingMap : EMPTY_MAP;
      const baseUpgrade = previous.tokenKey === currentTokenKey ? previous.needsScopeUpgrade : false;
      return {
        tokenKey: currentTokenKey,
        likedMap: { ...baseLiked, [trackId]: nextLiked },
        pendingMap: { ...basePending, [trackId]: true },
        needsScopeUpgrade: baseUpgrade,
      };
    });

    try {
      const result = nextLiked
        ? await saveTracksToLibrary([uri], tokenRef)
        : await removeTracksFromLibrary([uri], tokenRef);

      if (!result) {
        const apiError = getLastSpotifyError();
        const scopeBlocked = isScopeError(apiError);
        setLibraryState(function rollbackState(previous) {
          const baseLiked = previous.tokenKey === currentTokenKey ? previous.likedMap : EMPTY_MAP;
          const basePending = previous.tokenKey === currentTokenKey ? previous.pendingMap : EMPTY_MAP;
          return {
            tokenKey: currentTokenKey,
            likedMap: { ...baseLiked, [trackId]: wasLiked },
            pendingMap: basePending,
            needsScopeUpgrade: scopeBlocked || (previous.tokenKey === currentTokenKey && previous.needsScopeUpgrade),
          };
        });

        if (scopeBlocked) {
          if (typeof onNotify === 'function') {
            onNotify({
              type: 'warning',
              message: 'Spotify needs updated permission to edit Liked Songs.',
              action: typeof onReconnect === 'function'
                ? { label: 'Reconnect Spotify', onClick: onReconnect }
                : null,
            });
          }
        } else if (typeof onNotify === 'function') {
          onNotify({
            type: 'error',
            message: `Could not update Liked Songs for "${track.name || 'this track'}".`,
          });
        }
        return false;
      }

      setLibraryState(function clearScopeFlag(previous) {
        const baseLiked = previous.tokenKey === currentTokenKey ? previous.likedMap : EMPTY_MAP;
        const basePending = previous.tokenKey === currentTokenKey ? previous.pendingMap : EMPTY_MAP;
        return {
          tokenKey: currentTokenKey,
          likedMap: baseLiked,
          pendingMap: basePending,
          needsScopeUpgrade: false,
        };
      });

      if (typeof onNotify === 'function') {
        const actionVerb = nextLiked ? 'Saved' : 'Removed';
        const preposition = nextLiked ? 'to' : 'from';
        onNotify({
          type: 'success',
          message: `${actionVerb} "${track.name || 'Track'}" ${preposition} Liked Songs`,
        });
      }
      return true;
    } finally {
      setLibraryState(function clearPendingFlag(previous) {
        const baseLiked = previous.tokenKey === currentTokenKey ? previous.likedMap : EMPTY_MAP;
        const basePending = previous.tokenKey === currentTokenKey ? previous.pendingMap : EMPTY_MAP;
        const baseUpgrade = previous.tokenKey === currentTokenKey ? previous.needsScopeUpgrade : false;
        const nextPending = { ...basePending };
        delete nextPending[trackId];
        return {
          tokenKey: currentTokenKey,
          likedMap: baseLiked,
          pendingMap: nextPending,
          needsScopeUpgrade: baseUpgrade,
        };
      });
    }
  }, [currentTokenKey, tokenRef, onNotify, onReconnect]);

  const likeTracksBatch = useCallback(async function handleBatchLike(targetTracks) {
    if (!currentTokenKey || !Array.isArray(targetTracks) || targetTracks.length === 0) {
      return false;
    }

    const toSave = [];
    const uris = [];
    for (const track of targetTracks) {
      if (track && track.id && !likedMapRef.current[track.id]) {
        const uri = getTrackUri(track);
        if (uri) {
          toSave.push(track);
          uris.push(uri);
        }
      }
    }

    if (uris.length === 0) {
      if (typeof onNotify === 'function') {
        onNotify({
          type: 'info',
          message: 'All selected tracks are already in your Liked Songs.',
        });
      }
      return true;
    }

    const result = await saveTracksToLibrary(uris, tokenRef);
    if (!result) {
      const apiError = getLastSpotifyError();
      if (isScopeError(apiError)) {
        setLibraryState(function markUpgradeNeeded(previous) {
          const baseLiked = previous.tokenKey === currentTokenKey ? previous.likedMap : EMPTY_MAP;
          const basePending = previous.tokenKey === currentTokenKey ? previous.pendingMap : EMPTY_MAP;
          return {
            tokenKey: currentTokenKey,
            likedMap: baseLiked,
            pendingMap: basePending,
            needsScopeUpgrade: true,
          };
        });
        if (typeof onNotify === 'function') {
          onNotify({
            type: 'warning',
            message: 'Spotify needs updated permission to edit Liked Songs.',
            action: typeof onReconnect === 'function'
              ? { label: 'Reconnect Spotify', onClick: onReconnect }
              : null,
          });
        }
      } else if (typeof onNotify === 'function') {
        onNotify({
          type: 'error',
          message: 'Could not save selected tracks to Liked Songs.',
        });
      }
      return false;
    }

    setLibraryState(function markBatchLiked(previous) {
      const baseLiked = previous.tokenKey === currentTokenKey ? previous.likedMap : EMPTY_MAP;
      const basePending = previous.tokenKey === currentTokenKey ? previous.pendingMap : EMPTY_MAP;
      const nextLiked = { ...baseLiked };
      for (const track of toSave) {
        nextLiked[track.id] = true;
      }
      return {
        tokenKey: currentTokenKey,
        likedMap: nextLiked,
        pendingMap: basePending,
        needsScopeUpgrade: false,
      };
    });

    if (typeof onNotify === 'function') {
      const noun = toSave.length === 1 ? 'song' : 'songs';
      onNotify({
        type: 'success',
        message: `Saved ${toSave.length} ${noun} to Liked Songs`,
      });
    }
    return true;
  }, [currentTokenKey, tokenRef, onNotify, onReconnect]);

  return {
    likedMap: likedMap,
    pendingMap: pendingMap,
    needsScopeUpgrade: needsScopeUpgrade,
    toggleLike: toggleLike,
    likeTracksBatch: likeTracksBatch,
  };
}
