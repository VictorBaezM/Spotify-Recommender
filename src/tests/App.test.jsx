import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import * as useSpotifyTokenMod from '../hooks/useSpotifyToken';
import * as usePipelineMod from '../hooks/usePipeline';
import * as spotifyApi from '../api/spotify';

vi.mock('../hooks/useSpotifyToken');
vi.mock('../hooks/usePipeline');
vi.mock('../api/spotify');

const MOCK_BATCH_1 = [
  {
    id: 't1',
    name: 'Zebra Song',
    uri: 'spotify:track:t1',
    _score: 0.92,
    popularity: 60,
    artists: [{ name: 'Beach House' }],
    album: { name: 'Teen Dream', images: [{ url: 'https://img/1.jpg' }] },
    external_urls: { spotify: 'https://open.spotify.com/track/t1' },
  },
  {
    id: 't2',
    name: 'Alpha Track',
    uri: 'spotify:track:t2',
    _score: 0.81,
    popularity: 95,
    artists: [{ name: 'MGMT' }],
    album: { name: 'Oracular', images: [{ url: 'https://img/2.jpg' }] },
    external_urls: { spotify: 'https://open.spotify.com/track/t2' },
  },
];

const MOCK_BATCH_2 = [
  {
    id: 't3',
    name: 'Fresh Gem',
    uri: 'spotify:track:t3',
    _score: 0.88,
    artists: [{ name: 'Pond' }],
    album: { name: 'Tasmania', images: [] },
  },
];

describe('App UI Integration', () => {
  let mockRun;
  let mockAbort;
  let pipelineState;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRun = vi.fn();
    mockAbort = vi.fn();

    useSpotifyTokenMod.useSpotifyToken.mockReturnValue({
      token: { access_token: 'tok-1', expires_at: Date.now() + 3600000 },
      tokenRef: { current: { access_token: 'tok-1' } },
      loading: false,
      error: null,
      login: vi.fn(),
      logout: vi.fn(),
    });

    pipelineState = {
      run: mockRun,
      abort: mockAbort,
      step: -1,
      progress: 0,
      recommendations: MOCK_BATCH_1,
      seedArtists: [{ id: 'a1', name: 'Tame Impala' }],
      error: null,
      warnings: [],
      logs: [],
      PIPELINE_STEPS: ['Step 0'],
    };

    usePipelineMod.usePipeline.mockImplementation(() => pipelineState);

    spotifyApi.getTopTracks.mockResolvedValue([]);
    spotifyApi.getRecentlyPlayed.mockResolvedValue([]);
    spotifyApi.getCurrentUserId.mockResolvedValue('user-1');
    spotifyApi.getUserPlaylists.mockResolvedValue([
      { id: 'pl-existing', name: 'My Co-Listening Mix', owner: { id: 'user-1' } },
    ]);
    spotifyApi.replacePlaylistTracks.mockResolvedValue({ snapshot_id: 'snap-1' });
    spotifyApi.updatePlaylistDetails.mockResolvedValue({ success: true });
    spotifyApi.searchArtist.mockResolvedValue([
      { id: 'art-mgmt', name: 'MGMT', images: [] },
    ]);
  });

  it('keeps Custom Blend accessible after Auto Mode recommendations load and runs with custom seeds', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Auto Mode recommendations are visible
    expect(screen.getByText('Zebra Song')).toBeInTheDocument();

    // Switch to Custom Blend mode while recommendations are already loaded
    await user.click(screen.getByRole('button', { name: 'Custom Blend' }));
    expect(mockAbort).toHaveBeenCalled();

    const searchInput = screen.getByLabelText('Search Spotify artists');
    await user.type(searchInput, 'MGMT');

    const mgmtOption = await screen.findByRole('button', { name: /MGMT/i });
    await user.click(mgmtOption);

    const runBtn = screen.getByRole('button', { name: /Update Custom Blend/i });
    await user.click(runBtn);

    expect(mockRun).toHaveBeenLastCalledWith('medium_term', [
      { id: 'art-mgmt', name: 'MGMT', images: [] },
    ]);
  });

  it('auto-syncs existing playlist on BOTH Run 1 and Run 2 and updates playlist description', async () => {
    const { rerender } = render(<App />);

    await waitFor(() => {
      expect(spotifyApi.replacePlaylistTracks).toHaveBeenCalledTimes(1);
    });
    expect(spotifyApi.updatePlaylistDetails).toHaveBeenCalledWith(
      'pl-existing',
      expect.objectContaining({ description: expect.stringContaining('Tame Impala') }),
      expect.any(Object)
    );
    expect(await screen.findByText('✓ Synced')).toBeInTheDocument();

    // Simulate second pipeline run producing a brand new recommendations array
    pipelineState = {
      ...pipelineState,
      recommendations: MOCK_BATCH_2,
      seedArtists: [{ id: 'b1', name: 'MGMT' }],
    };
    rerender(<App />);

    await waitFor(() => {
      expect(spotifyApi.replacePlaylistTracks).toHaveBeenCalledTimes(2);
    });
    expect(spotifyApi.replacePlaylistTracks).toHaveBeenLastCalledWith(
      'pl-existing',
      ['spotify:track:t3'],
      expect.any(Object)
    );
    expect(spotifyApi.updatePlaylistDetails).toHaveBeenLastCalledWith(
      'pl-existing',
      expect.objectContaining({ description: expect.stringContaining('MGMT') }),
      expect.any(Object)
    );
  });

  it('displays a visible dismissible warning if playlist auto-sync fails', async () => {
    const user = userEvent.setup();
    spotifyApi.replacePlaylistTracks.mockResolvedValueOnce(null);
    render(<App />);

    const alertText = await screen.findByText(/Playlist auto-sync failed/i);
    expect(alertText).toBeInTheDocument();

    await user.click(screen.getByLabelText('Dismiss warning'));
    expect(screen.queryByText(/Playlist auto-sync failed/i)).not.toBeInTheDocument();
  });

  it('supports sorting recommendations and toggling full-card Spotify embed preview', async () => {
    const user = userEvent.setup();
    render(<App />);

    const sortSelect = screen.getByLabelText('Sort recommendations by');
    await user.selectOptions(sortSelect, 'title');

    const headings = screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent);
    expect(headings[0]).toBe('Alpha Track');
    expect(headings[1]).toBe('Zebra Song');

    // Click card play trigger -> renders Spotify iframe; click close -> restores static card
    await user.click(screen.getByLabelText('Play preview for Alpha Track'));
    expect(screen.getByTitle('Alpha Track by MGMT')).toBeInTheDocument();

    await user.click(screen.getByLabelText('Close preview for Alpha Track'));
    expect(screen.queryByTitle('Alpha Track by MGMT')).not.toBeInTheDocument();
  });
});
