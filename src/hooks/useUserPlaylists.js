import { useState, useCallback } from 'react';
import {
  getCurrentUserId,
  getUserPlaylists,
  createPlaylist,
  addTracksToPlaylist,
  getLastSpotifyError,
} from '../api/spotify';

const EMPTY_LIST = [];
const EMPTY_ADDED_MAP = {};

function collectValidTrackUris(tracks) {
  const uris = [];
  const seen = new Set();
  for (const track of tracks) {
    if (!track) {
      continue;
    }
    const uri = track.uri || (track.id ? `spotify:track:${track.id}` : null);
    if (uri && !seen.has(uri)) {
      seen.add(uri);
      uris.push(uri);
    }
  }
  return uris;
}

function filterEditablePlaylists(playlists, userId) {
  const editable = [];
  for (const playlist of playlists) {
    if (!playlist || !playlist.id) {
      continue;
    }
    const isOwner = Boolean(playlist.owner && playlist.owner.id === userId);
    if (isOwner || playlist.collaborative) {
      editable.push(playlist);
    }
  }
  return editable;
}

function recordAddedIds(previousMap, playlistId, tracks) {
  const existing = previousMap[playlistId] ? [...previousMap[playlistId]] : [];
  for (const track of tracks) {
    if (track && track.id && !existing.includes(track.id)) {
      existing.push(track.id);
    }
  }
  return {
    ...previousMap,
    [playlistId]: existing,
  };
}

/**
 * Loads the authenticated user's editable Spotify playlists and provides actions
 * to add tracks to an existing playlist or create a brand-new playlist with tracks.
 *
 * @param {object|null} token - Active Spotify OAuth token.
 * @param {object} tokenRef - Mutable Spotify token ref.
 * @param {Function} onNotify - Toast notification callback.
 * @returns {object} Playlist list, loading/saving flags, session additions map, and actions.
 */
export function useUserPlaylists(token, tokenRef, onNotify) {
  const currentTokenKey = token ? token.access_token : null;
  const [playlistState, setPlaylistState] = useState({
    tokenKey: null,
    playlists: EMPTY_LIST,
    hasLoaded: false,
    addedTrackMap: EMPTY_ADDED_MAP,
  });
  const [loading, setLoading] = useState(false);
  const [savingPlaylistId, setSavingPlaylistId] = useState(null);
  const [isCreating, setIsCreating] = useState(false);

  const isCurrentSession = Boolean(currentTokenKey && playlistState.tokenKey === currentTokenKey);
  const playlists = isCurrentSession ? playlistState.playlists : EMPTY_LIST;
  const hasLoaded = isCurrentSession ? playlistState.hasLoaded : false;
  const addedTrackMap = isCurrentSession ? playlistState.addedTrackMap : EMPTY_ADDED_MAP;

  const loadPlaylists = useCallback(async function fetchEditablePlaylists(forceRefresh = false) {
    if (!currentTokenKey) {
      return [];
    }
    if (hasLoaded && !forceRefresh) {
      return playlists;
    }

    setLoading(true);
    try {
      const userId = await getCurrentUserId(tokenRef);
      const rawPlaylists = await getUserPlaylists(tokenRef);
      const editable = userId
        ? filterEditablePlaylists(rawPlaylists || [], userId)
        : (rawPlaylists || []);
      setPlaylistState(function storeLoadedPlaylists(previous) {
        const baseAdded = previous.tokenKey === currentTokenKey ? previous.addedTrackMap : EMPTY_ADDED_MAP;
        return {
          tokenKey: currentTokenKey,
          playlists: editable,
          hasLoaded: true,
          addedTrackMap: baseAdded,
        };
      });
      return editable;
    } catch (err) {
      console.error('Failed to load user playlists:', err);
      if (typeof onNotify === 'function') {
        onNotify({
          type: 'error',
          message: 'Could not load your Spotify playlists right now.',
        });
      }
      return [];
    } finally {
      setLoading(false);
    }
  }, [currentTokenKey, tokenRef, hasLoaded, playlists, onNotify]);

  const addTracksToExistingPlaylist = useCallback(async function appendTracksToPlaylist(playlist, targetTracks) {
    if (!currentTokenKey || !playlist || !playlist.id) {
      return false;
    }

    const uris = collectValidTrackUris(targetTracks);
    if (uris.length === 0) {
      return false;
    }

    setSavingPlaylistId(playlist.id);
    try {
      const added = await addTracksToPlaylist(playlist.id, uris, tokenRef);
      if (!added) {
        const apiError = getLastSpotifyError();
        const detail = apiError ? ` (${apiError.message})` : '';
        if (typeof onNotify === 'function') {
          onNotify({
            type: 'error',
            message: `Could not add to "${playlist.name}"${detail}.`,
          });
        }
        return false;
      }

      setPlaylistState(function updateAddedMap(previous) {
        const basePlaylists = previous.tokenKey === currentTokenKey ? previous.playlists : EMPTY_LIST;
        const baseLoaded = previous.tokenKey === currentTokenKey ? previous.hasLoaded : false;
        const baseAdded = previous.tokenKey === currentTokenKey ? previous.addedTrackMap : EMPTY_ADDED_MAP;
        return {
          tokenKey: currentTokenKey,
          playlists: basePlaylists,
          hasLoaded: baseLoaded,
          addedTrackMap: recordAddedIds(baseAdded, playlist.id, targetTracks),
        };
      });

      if (typeof onNotify === 'function') {
        const label = targetTracks.length === 1
          ? `"${targetTracks[0].name || 'Track'}"`
          : `${targetTracks.length} songs`;
        onNotify({
          type: 'success',
          message: `Added ${label} to "${playlist.name}"`,
          action: {
            label: 'Open Playlist',
            href: `https://open.spotify.com/playlist/${playlist.id}`,
          },
        });
      }
      return true;
    } finally {
      setSavingPlaylistId(null);
    }
  }, [currentTokenKey, tokenRef, onNotify]);

  const createAndPopulatePlaylist = useCallback(async function createNewPlaylistWithTracks(name, description, targetTracks) {
    const trimmedName = String(name || '').trim();
    if (!currentTokenKey || !trimmedName) {
      return null;
    }

    const uris = collectValidTrackUris(targetTracks);
    setIsCreating(true);
    try {
      const created = await createPlaylist(
        trimmedName,
        description || 'Curated with Spotify Recommender.',
        tokenRef
      );
      if (!created || !created.id) {
        const apiError = getLastSpotifyError();
        const detail = apiError ? ` (${apiError.message})` : '';
        if (typeof onNotify === 'function') {
          onNotify({
            type: 'error',
            message: `Could not create playlist "${trimmedName}"${detail}.`,
          });
        }
        return null;
      }

      if (uris.length > 0) {
        const added = await addTracksToPlaylist(created.id, uris, tokenRef);
        if (!added) {
          if (typeof onNotify === 'function') {
            onNotify({
              type: 'warning',
              message: `Created "${trimmedName}", but adding tracks failed.`,
            });
          }
          return created;
        }
      }

      setPlaylistState(function prependCreatedPlaylist(previous) {
        const basePlaylists = previous.tokenKey === currentTokenKey ? previous.playlists : EMPTY_LIST;
        const baseAdded = previous.tokenKey === currentTokenKey ? previous.addedTrackMap : EMPTY_ADDED_MAP;
        return {
          tokenKey: currentTokenKey,
          playlists: [created, ...basePlaylists],
          hasLoaded: true,
          addedTrackMap: targetTracks.length > 0
            ? recordAddedIds(baseAdded, created.id, targetTracks)
            : baseAdded,
        };
      });

      if (typeof onNotify === 'function') {
        const countLabel = uris.length === 1 ? '1 song' : `${uris.length} songs`;
        onNotify({
          type: 'success',
          message: `Created "${trimmedName}" with ${countLabel}`,
          action: {
            label: 'Open Playlist',
            href: `https://open.spotify.com/playlist/${created.id}`,
          },
        });
      }
      return created;
    } finally {
      setIsCreating(false);
    }
  }, [currentTokenKey, tokenRef, onNotify]);

  return {
    playlists: playlists,
    loading: loading,
    hasLoaded: hasLoaded,
    savingPlaylistId: savingPlaylistId,
    isCreating: isCreating,
    addedTrackMap: addedTrackMap,
    loadPlaylists: loadPlaylists,
    addTracksToExistingPlaylist: addTracksToExistingPlaylist,
    createAndPopulatePlaylist: createAndPopulatePlaylist,
  };
}
