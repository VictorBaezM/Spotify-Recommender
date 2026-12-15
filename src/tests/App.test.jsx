import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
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
    duration_ms: 215000,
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
    duration_ms: 198000,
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
    duration_ms: 240000,
    _score: 0.88,
    artists: [{ name: 'Pond' }],
    album: { name: 'Tasmania', images: [] },
  },
];

describe('App UI Integration', () => {
  let mockRun;
  let mockAbort;
  let mockLogin;
  let pipelineState;

  beforeEach(() => {
    vi.clearAllMocks();
    mockRun = vi.fn();
    mockAbort = vi.fn();
    mockLogin = vi.fn();

    useSpotifyTokenMod.useSpotifyToken.mockReturnValue({
      token: { access_token: 'tok-1', expires_at: Date.now() + 3600000 },
      tokenRef: { current: { access_token: 'tok-1' } },
      loading: false,
      error: null,
      login: mockLogin,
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
      { id: 'pl-existing', name: 'My Co-Listening Mix', owner: { id: 'user-1' }, items: { total: 25 } },
      { id: 'pl-chill', name: 'Late Night Drives', owner: { id: 'user-1' }, items: { total: 14 } },
    ]);
    spotifyApi.replacePlaylistTracks.mockResolvedValue({ snapshot_id: 'snap-1' });
    spotifyApi.updatePlaylistDetails.mockResolvedValue({ success: true });
    spotifyApi.addTracksToPlaylist.mockResolvedValue({ snapshot_id: 'snap-add' });
    spotifyApi.createPlaylist.mockResolvedValue({
      id: 'pl-created',
      name: 'Fresh Finds',
      owner: { id: 'user-1' },
    });
    spotifyApi.searchArtist.mockResolvedValue([
      { id: 'art-mgmt', name: 'MGMT', images: [] },
    ]);
    spotifyApi.checkLibraryContains.mockResolvedValue({
      'spotify:track:t1': false,
      'spotify:track:t2': false,
    });
    spotifyApi.saveTracksToLibrary.mockResolvedValue({ success: true });
    spotifyApi.removeTracksFromLibrary.mockResolvedValue({ success: true });
    spotifyApi.getLastSpotifyError.mockReturnValue(null);
  });

  it('keeps Custom Blend accessible via the unified New Custom Blend confirmation submenu without auto-reloading', async () => {
    const user = userEvent.setup();
    render(<App />);

    expect(screen.getByText('Zebra Song')).toBeInTheDocument();
    expect(screen.getByText('Tame Impala')).toBeInTheDocument();
    expect(mockRun).toHaveBeenCalledTimes(1);

    // Switching to Custom Blend and back to Auto Profile must NOT re-trigger an automatic reload
    await user.click(screen.getByRole('button', { name: 'Custom Blend' }));
    await user.click(screen.getByRole('button', { name: 'Auto Profile' }));
    expect(mockRun).toHaveBeenCalledTimes(1);

    // Switch to Custom Blend, open New Custom Blend submenu, pick MGMT, continue -> confirm
    await user.click(screen.getByRole('button', { name: 'Custom Blend' }));
    await user.click(screen.getByRole('button', { name: 'New Custom Blend' }));

    const dialog = screen.getByRole('dialog', { name: 'Configure Custom Blend' });
    const searchInput = within(dialog).getByLabelText('Search Spotify artists');
    await user.type(searchInput, 'MGMT');

    const mgmtOption = await within(dialog).findByRole('button', { name: /MGMT/i });
    await user.click(mgmtOption);

    await user.click(within(dialog).getByRole('button', { name: 'Continue' }));
    expect(within(dialog).getByText('Confirm Custom Blend')).toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: 'Confirm & Find Songs' }));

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
    expect(await screen.findByText(/Saved in your Spotify library/i)).toBeInTheDocument();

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

  it('opens the unified docked preview player when clicking a song name, supports next/prev, and closes cleanly', async () => {
    const user = userEvent.setup();
    render(<App />);

    const sortSelect = screen.getByLabelText('Sort recommendations by');
    await user.selectOptions(sortSelect, 'title');

    const headings = screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent);
    expect(headings[0]).toBe('Alpha Track');
    expect(headings[1]).toBe('Zebra Song');

    // Clicking the song title opens it in the custom bottom player bar
    await user.click(screen.getByText('Alpha Track'));
    const playerDock = screen.getByLabelText('Track preview player');
    expect(within(playerDock).getByText('Alpha Track')).toBeInTheDocument();
    expect(within(playerDock).getByText('MGMT')).toBeInTheDocument();

    // Advance to next track in queue using integrated Next control
    await user.click(within(playerDock).getByLabelText('Preview next track'));
    expect(within(playerDock).getByText('Zebra Song')).toBeInTheDocument();
    expect(within(playerDock).getByText('Beach House')).toBeInTheDocument();

    // Close preview bar
    await user.click(within(playerDock).getByLabelText('Close preview for Zebra Song'));
    expect(screen.queryByLabelText('Track preview player')).not.toBeInTheDocument();
  });

  it('saves and removes tracks from Liked Songs with one click and prompts reconnect on 403 scope error', async () => {
    const user = userEvent.setup();
    render(<App />);

    const likeBtn = screen.getByLabelText('Save Zebra Song to Liked Songs');
    await user.click(likeBtn);

    await waitFor(() => {
      expect(spotifyApi.saveTracksToLibrary).toHaveBeenCalledWith(
        ['spotify:track:t1'],
        expect.any(Object)
      );
    });
    expect(await screen.findByText(/Saved "Zebra Song" to Liked Songs/i)).toBeInTheDocument();

    // Simulate 403 missing scope on removing the track
    spotifyApi.removeTracksFromLibrary.mockResolvedValueOnce(null);
    spotifyApi.getLastSpotifyError.mockReturnValueOnce({ status: 403, message: 'Insufficient client scope' });

    const unlikeBtn = screen.getByLabelText('Remove Zebra Song from Liked Songs');
    await user.click(unlikeBtn);

    expect(await screen.findByText(/Liked Songs permission needed/i)).toBeInTheDocument();
  });

  it('adds a single track to an existing playlist and creates a new playlist via Playlist Picker modal', async () => {
    const user = userEvent.setup();
    render(<App />);

    await user.click(screen.getByLabelText('Add Zebra Song to a playlist'));
    const dialog = await screen.findByRole('dialog', { name: 'Add to Spotify playlist' });

    const addToChillBtn = await within(dialog).findByRole('button', { name: 'Add to Late Night Drives' });
    await user.click(addToChillBtn);

    await waitFor(() => {
      expect(spotifyApi.addTracksToPlaylist).toHaveBeenCalledWith(
        'pl-chill',
        ['spotify:track:t1'],
        expect.any(Object)
      );
    });
    expect(await within(dialog).findByText('✓ Added')).toBeInTheDocument();

    // Create a brand new playlist right inside the picker
    await user.click(within(dialog).getByRole('button', { name: /Create New Playlist/i }));
    const nameInput = within(dialog).getByLabelText('New Playlist Name');
    await user.clear(nameInput);
    await user.type(nameInput, 'Fresh Finds');
    await user.click(within(dialog).getByRole('button', { name: 'Create & Add' }));

    await waitFor(() => {
      expect(spotifyApi.createPlaylist).toHaveBeenCalledWith(
        'Fresh Finds',
        expect.any(String),
        expect.any(Object)
      );
    });
    expect(spotifyApi.addTracksToPlaylist).toHaveBeenLastCalledWith(
      'pl-created',
      ['spotify:track:t1'],
      expect.any(Object)
    );
  });

  it('supports on-demand multi-select mode, filtering, and switching between List and Grid views', async () => {
    const user = userEvent.setup();
    render(<App />);

    // Checkboxes stay hidden by default until Select mode is enabled
    expect(screen.queryByLabelText('Select Zebra Song')).not.toBeInTheDocument();

    // Enable Select mode -> checkboxes and batch bar appear
    await user.click(screen.getByRole('button', { name: 'Select' }));
    await user.click(screen.getByLabelText('Select Zebra Song'));
    await user.click(screen.getByLabelText('Select Alpha Track'));
    expect(screen.getByText(/songs selected/i)).toBeInTheDocument();

    // Batch like selected tracks
    await user.click(screen.getByRole('button', { name: /Like Selected/i }));
    await waitFor(() => {
      expect(spotifyApi.saveTracksToLibrary).toHaveBeenCalledWith(
        ['spotify:track:t1', 'spotify:track:t2'],
        expect.any(Object)
      );
    });

    // Switch to Grid view and filter recommendations
    await user.click(screen.getByLabelText('Grid view'));
    const filterInput = screen.getByLabelText('Filter recommendations');
    await user.type(filterInput, 'MGMT');
    expect(screen.getByText('Alpha Track')).toBeInTheDocument();
    expect(screen.queryByText('Zebra Song')).not.toBeInTheDocument();
  });
});
