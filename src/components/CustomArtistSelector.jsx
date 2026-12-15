import { useState, useEffect, useRef } from 'react';
import { searchArtist } from '../api/spotify';

const MAX_SEED_ARTISTS = 5;
const SEARCH_DEBOUNCE_MS = 400;

function filterUnselectedArtists(items, selectedArtists) {
  const selectedIds = new Set();
  for (const selected of selectedArtists) {
    selectedIds.add(selected.id);
  }

  const available = [];
  for (const artist of items) {
    if (artist && artist.id && !selectedIds.has(artist.id)) {
      available.push(artist);
    }
  }
  return available;
}

function getArtistThumbnailUrl(artist) {
  if (!artist || !Array.isArray(artist.images)) {
    return null;
  }
  if (artist.images[2] && artist.images[2].url) {
    return artist.images[2].url;
  }
  if (artist.images[0] && artist.images[0].url) {
    return artist.images[0].url;
  }
  return null;
}

/**
 * Interactive debounced Spotify artist search and seed roster builder (up to 5 seeds).
 *
 * @param {{ tokenRef: object, selectedArtists: Array<object>, onAddArtist: Function, onRemoveArtist: Function }} props
 */
export function CustomArtistSelector({ tokenRef, selectedArtists, onAddArtist, onRemoveArtist }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [isSearching, setIsSearching] = useState(false);
  const [lastSearchedQuery, setLastSearchedQuery] = useState('');
  const dropdownRef = useRef(null);

  useEffect(function registerOutsideClickListener() {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setResults([]);
        setLastSearchedQuery('');
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return function unregisterOutsideClickListener() {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, []);

  useEffect(function runDebouncedArtistSearch() {
    const trimmedQuery = query.trim();
    if (!trimmedQuery) {
      return undefined;
    }

    let cancelled = false;
    const timeoutId = setTimeout(async function fetchMatchingArtists() {
      try {
        const items = await searchArtist(trimmedQuery, tokenRef);
        if (cancelled) {
          return;
        }
        setResults(filterUnselectedArtists(items || [], selectedArtists));
        setLastSearchedQuery(trimmedQuery);
      } catch (err) {
        console.error('Failed to search custom artists:', err);
        if (!cancelled) {
          setResults([]);
          setLastSearchedQuery(trimmedQuery);
        }
      } finally {
        if (!cancelled) {
          setIsSearching(false);
        }
      }
    }, SEARCH_DEBOUNCE_MS);

    return function cancelPendingSearch() {
      cancelled = true;
      clearTimeout(timeoutId);
    };
  }, [query, selectedArtists, tokenRef]);

  function handleQueryChange(event) {
    const nextValue = event.target.value;
    setQuery(nextValue);
    if (!nextValue.trim()) {
      setResults([]);
      setIsSearching(false);
      setLastSearchedQuery('');
    } else {
      setIsSearching(true);
    }
  }

  function handleSelectArtist(artist) {
    if (selectedArtists.length >= MAX_SEED_ARTISTS) {
      return;
    }
    onAddArtist({
      id: artist.id,
      name: artist.name,
      images: artist.images,
    });
    setQuery('');
    setResults([]);
    setIsSearching(false);
    setLastSearchedQuery('');
  }

  function renderSelectedChip(artist) {
    const thumbnailUrl = getArtistThumbnailUrl(artist);

    function handleRemoveClick() {
      onRemoveArtist(artist.id);
    }

    return (
      <div
        key={artist.id}
        className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-neutral-900 border border-neutral-800 text-sm font-medium text-white shadow-lg animate-scaleIn hover:border-neutral-700 transition-colors"
      >
        {thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={artist.name}
            className="w-5 h-5 rounded-full object-cover shrink-0"
          />
        ) : (
          <span className="w-5 h-5 rounded-full bg-emerald-500/10 text-emerald-400 font-bold text-[10px] flex items-center justify-center shrink-0">♫</span>
        )}
        <span className="max-w-[120px] truncate text-xs font-semibold">{artist.name}</span>
        <button
          onClick={handleRemoveClick}
          className="w-4 h-4 rounded-full bg-neutral-800 hover:bg-red-500/20 hover:text-red-400 text-neutral-400 flex items-center justify-center text-[10px] font-bold transition-all cursor-pointer shrink-0"
          aria-label={`Remove ${artist.name}`}
        >
          ✕
        </button>
      </div>
    );
  }

  function renderResultOption(artist) {
    const imageUrl = getArtistThumbnailUrl(artist);

    function handleOptionClick() {
      handleSelectArtist(artist);
    }

    return (
      <button
        key={artist.id}
        onClick={handleOptionClick}
        className="w-full flex items-center gap-3 px-3 py-2.5 rounded-xl hover:bg-neutral-900 text-left transition-all duration-150 cursor-pointer"
      >
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={artist.name}
            className="w-8 h-8 rounded-full object-cover shrink-0 border border-neutral-850"
          />
        ) : (
          <div className="w-8 h-8 rounded-full bg-neutral-900 border border-neutral-850 flex items-center justify-center shrink-0 font-bold text-xs text-neutral-400">
            ♫
          </div>
        )}
        <div className="flex-1 min-w-0">
          <p className="text-xs font-bold text-white truncate leading-snug">{artist.name}</p>
          <p className="text-[10px] text-neutral-500 truncate leading-snug">Spotify Artist</p>
        </div>
        <span className="text-[10px] font-bold uppercase tracking-wider text-emerald-400 border border-emerald-400/20 px-2 py-0.5 rounded-full shrink-0">
          + Add
        </span>
      </button>
    );
  }

  const isRosterFull = selectedArtists.length >= MAX_SEED_ARTISTS;
  const inputToneClass = isRosterFull
    ? 'border-white/[0.06] text-neutral-600 placeholder-neutral-600 cursor-not-allowed'
    : 'border-white/10 focus:border-emerald-500 text-white placeholder-neutral-500';
  const counterToneClass = isRosterFull ? 'text-emerald-400' : 'text-neutral-500';

  return (
    <div className="w-full space-y-4 animate-fadeIn">
      <div className="space-y-1 text-left">
        <h4 className="text-sm font-bold text-white tracking-tight">Build Your Custom Blend</h4>
        <p className="text-xs text-neutral-400 leading-relaxed">
          Pick up to 5 artists you like. We&apos;ll find unheard tracks shared with them across Spotify co-listening playlists.
        </p>
      </div>

      <div className="flex flex-wrap gap-2.5">
        {selectedArtists.map(renderSelectedChip)}

        {selectedArtists.length === 0 && (
          <div className="w-full py-3.5 text-center border border-dashed border-white/10 rounded-xl bg-[#0b0c0e]/50">
            <span className="text-xs text-neutral-500 font-medium">No artists picked yet — search below to add up to 5 seeds.</span>
          </div>
        )}
      </div>

      <div className="relative w-full" ref={dropdownRef}>
        <div className="relative flex items-center">
          <input
            id="custom-artist-search"
            name="custom-artist-search"
            type="text"
            value={query}
            onChange={handleQueryChange}
            disabled={isRosterFull}
            placeholder={isRosterFull ? '5/5 artists picked — remove one to swap' : 'Search Spotify artists... (e.g. Tame Impala, MGMT)'}
            aria-label="Search Spotify artists"
            className={`w-full py-2.5 px-4 pl-10 rounded-xl text-sm font-medium bg-[#0b0c0e] border focus:outline-none transition-all duration-200 ${inputToneClass}`}
          />
          <div className="absolute left-4 pointer-events-none select-none">
            <svg className={`w-4.5 h-4.5 ${isRosterFull ? 'text-neutral-700' : 'text-neutral-500'}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
            </svg>
          </div>
          <div className="absolute right-4 select-none pointer-events-none">
            {isSearching ? (
              <div className="w-4 h-4 border-2 border-emerald-500/20 border-t-emerald-500 rounded-full animate-spin"></div>
            ) : (
              <span className={`text-[10px] font-bold tracking-widest font-mono uppercase ${counterToneClass}`}>
                {selectedArtists.length}/{MAX_SEED_ARTISTS}
              </span>
            )}
          </div>
        </div>

        {results.length > 0 && (
          <div className="absolute left-0 right-0 mt-2 z-50 rounded-2xl bg-neutral-950/95 border border-neutral-800 shadow-2xl backdrop-blur-xl max-h-60 overflow-y-auto overflow-x-hidden p-1.5 animate-fadeIn">
            {results.map(renderResultOption)}
          </div>
        )}

        {!isSearching && results.length === 0 && lastSearchedQuery && lastSearchedQuery === query.trim() && (
          <div
            role="status"
            className="absolute left-0 right-0 mt-2 z-50 rounded-2xl bg-[#0f1115]/95 border border-white/10 shadow-2xl backdrop-blur-xl px-4 py-3 text-xs text-neutral-400 animate-fadeIn"
          >
            No matching Spotify artists found for &ldquo;{lastSearchedQuery}&rdquo;. Try another spelling.
          </div>
        )}
      </div>
    </div>
  );
}
