import { describe, it, expect, vi, beforeEach } from 'vitest';
import { getSimilarArtists, getLastLastfmError, clearLastLastfmError } from '../api/lastfm';

describe('Last.fm API Layer', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    clearLastLastfmError();
    global.fetch = vi.fn();
  });

  it('successfully fetches similar artists from Last.fm', async () => {
    const mockSimilar = [
      { name: 'MGMT', match: '0.85' },
      { name: 'Beach House', match: '0.78' },
    ];
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({
        similarartists: {
          artist: mockSimilar,
        },
      }),
    });

    const similar = await getSimilarArtists('Tame Impala');
    expect(similar).toEqual(mockSimilar);
    expect(getLastLastfmError()).toBeNull();
    
    // Assert fetch was called with correct URL and search parameters
    expect(fetch).toHaveBeenCalledWith(
      expect.objectContaining({
        href: expect.stringContaining('artist.getSimilar'),
      })
    );
  });

  it('returns empty array on network failure', async () => {
    fetch.mockResolvedValueOnce({
      status: 500,
      ok: false,
    });

    const similar = await getSimilarArtists('Tame Impala');
    expect(similar).toEqual([]);
    expect(getLastLastfmError()).toEqual(expect.objectContaining({ status: 500, isProRequired: false }));
  });

  it('returns empty array on Last.fm specific error codes', async () => {
    fetch.mockResolvedValueOnce({
      status: 200,
      ok: true,
      json: async () => ({
        error: 6,
        message: 'The artist you supplied could not be found',
      }),
    });

    const similar = await getSimilarArtists('Niche Unknown Artist');
    expect(similar).toEqual([]);
    expect(getLastLastfmError()).toEqual(expect.objectContaining({ code: 6, isProRequired: false }));
  });

  it('flags HTTP 403 error 33 as Pro Required for fast fallback termination', async () => {
    fetch.mockResolvedValueOnce({
      status: 403,
      ok: false,
      json: async () => ({
        error: 33,
        message: 'Pro Required - The owner of this API key must have an active Pro subscription to call this method',
      }),
    });

    const similar = await getSimilarArtists('Ado');
    expect(similar).toEqual([]);
    expect(getLastLastfmError()).toEqual(
      expect.objectContaining({ status: 403, code: 33, isProRequired: true })
    );
  });
});
