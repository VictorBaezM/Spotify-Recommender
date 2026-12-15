import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import * as useSpotifyTokenMod from '../hooks/useSpotifyToken';
import * as usePipelineMod from '../hooks/usePipeline';
import * as useRateLimitCooldownMod from '../hooks/useRateLimitCooldown';
import * as spotifyApi from '../api/spotify';
import * as spotifyEmbedApi from '../api/spotifyEmbedApi';

vi.mock('../hooks/useSpotifyToken');
vi.mock('../hooks/usePipeline');
vi.mock('../hooks/useRateLimitCooldown');
vi.mock('../api/spotify');
vi.mock('../api/spotifyEmbedApi');

const SPIDER_TRACKS = [
  {
    id: 'sp-1',
    name: 'ENERGY',
    uri: 'spotify:track:sp-1',
    duration_ms: 209000,
    _score: 0.99,
    artists: [{ name: 'Knock2' }, { name: 'ISOxo' }],
    album: { name: '4EVR', images: [{ url: 'https://img/sp1.jpg' }] },
    external_urls: { spotify: 'https://open.spotify.com/track/sp-1' },
  },
  {
    id: 'sp-2',
    name: 'Alpha Horizon',
    uri: 'spotify:track:sp-2',
    duration_ms: 194000,
    _score: 0.91,
    artists: [{ name: 'Beach House' }],
    album: { name: 'Teen Dream', images: [{ url: 'https://img/sp2.jpg' }] },
    external_urls: { spotify: 'https://open.spotify.com/track/sp-2' },
  },
  {
    id: 'sp-3',
    name: 'Midnight Pulse',
    uri: 'spotify:track:sp-3',
    duration_ms: 230000,
    _score: 0.84,
    artists: [{ name: 'Zedd' }],
    album: { name: 'Clarity', images: [{ url: 'https://img/sp3.jpg' }] },
    external_urls: { spotify: 'https://open.spotify.com/track/sp-3' },
  },
];

const OWNED_PLAYLISTS = [
  { id: 'pl-mix', name: 'My Co-Listening Mix', owner: { id: 'user-1' }, items: { total: 25 } },
  { id: 'pl-chill', name: 'Chill Mix', owner: { id: 'user-1' }, items: { total: 18 } },
  { id: 'pl-gym', name: 'Gym Energy', owner: { id: 'user-1' }, items: { total: 32 } },
  { id: 'pl-drive', name: 'Late Night Drives', owner: { id: 'user-1' }, items: { total: 12 } },
  { id: 'pl-study', name: 'Focus Beats', owner: { id: 'user-1' }, items: { total: 40 } },
];

describe('Spidered Feature Click-Flows & Monkey Stress Tests', () => {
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
      token: { access_token: 'spider-token', expires_at: Date.now() + 3600000 },
      tokenRef: { current: { access_token: 'spider-token' } },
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
      recommendations: SPIDER_TRACKS,
      seedArtists: [
        { id: 'seed-1', name: 'MYTH & ROID' },
        { id: 'seed-2', name: 'Zedd' },
      ],
      error: null,
      warnings: [],
      logs: [],
      PIPELINE_STEPS: ['Step 0', 'Step 1'],
    };

    usePipelineMod.usePipeline.mockImplementation(() => pipelineState);
    useRateLimitCooldownMod.useRateLimitCooldown.mockReturnValue(0);

    spotifyApi.getCurrentUserId.mockResolvedValue('user-1');
    spotifyApi.getCurrentUserProfile.mockResolvedValue({
      id: 'user-1',
      display_name: 'Victor',
      country: 'US',
      product: 'premium',
      followers: { total: 42 },
      images: [],
      external_urls: { spotify: 'https://open.spotify.com/user/user-1' },
    });
    spotifyApi.getTopArtists.mockResolvedValue([
      { id: 'ta-1', name: 'MYTH & ROID', genres: ['anime', 'j-rock'], popularity: 64, images: [] },
      { id: 'ta-2', name: 'Mili', genres: ['anime', 'art pop'], popularity: 58, images: [] },
    ]);
    spotifyApi.getTopTracks.mockResolvedValue([
      {
        id: 'tt-1',
        name: 'JINGO JUNGLE',
        uri: 'spotify:track:tt-1',
        duration_ms: 230000,
        popularity: 68,
        artists: [{ id: 'ta-1', name: 'MYTH & ROID' }],
        album: { name: 'eYe\'s', images: [] },
      },
    ]);
    spotifyApi.getUserPlaylists.mockResolvedValue(OWNED_PLAYLISTS);
    spotifyApi.replacePlaylistTracks.mockResolvedValue({ snapshot_id: 'snap-1' });
    spotifyApi.updatePlaylistDetails.mockResolvedValue({ success: true });
    spotifyApi.addTracksToPlaylist.mockResolvedValue({ snapshot_id: 'snap-add' });
    spotifyApi.createPlaylist.mockResolvedValue({
      id: 'pl-new',
      name: 'MYTH & ROID Discovery Mix',
      owner: { id: 'user-1' },
    });
    spotifyApi.checkLibraryContains.mockResolvedValue({
      'spotify:track:sp-1': false,
      'spotify:track:sp-2': false,
      'spotify:track:sp-3': false,
      'spotify:track:hr-1': true,
      'spotify:track:hr-2': false,
    });
    spotifyApi.saveTracksToLibrary.mockResolvedValue({ success: true });
    spotifyApi.removeTracksFromLibrary.mockResolvedValue({ success: true });
    spotifyApi.searchArtist.mockResolvedValue([
      { id: 'art-daft', name: 'Daft Punk', images: [] },
    ]);
    spotifyApi.getLastSpotifyError.mockReturnValue(null);
    spotifyEmbedApi.loadSpotifyIframeApi.mockResolvedValue(null);
    spotifyEmbedApi.preloadSpotifyIframeApi.mockImplementation(() => {});
  });

  describe('Flow A — Custom Native Bottom Player, Click-to-Play IFrame API & Seek', () => {
    it('opens unified custom bottom player with integrated Prev/Play/Next, scrubber, and closes on Escape', async () => {
      const user = userEvent.setup();
      render(<App />);

      // 1. Click song title -> Custom bottom player bar opens at 1 / 3
      await user.click(screen.getByRole('button', { name: 'ENERGY' }));
      const dock = screen.getByLabelText('Track preview player');
      expect(within(dock).getByText('ENERGY')).toBeInTheDocument();
      expect(within(dock).getByText('Knock2, ISOxo')).toBeInTheDocument();
      expect(within(dock).getByText('1 / 3')).toBeInTheDocument();
      expect(within(dock).getByLabelText('Seek track position')).toBeInTheDocument();

      // 2. Step Next x2, then Previous x1 -> arrives at 2 / 3 (Alpha Horizon)
      await user.click(within(dock).getByLabelText('Preview next track'));
      await user.click(within(dock).getByLabelText('Preview next track'));
      await user.click(within(dock).getByLabelText('Preview previous track'));
      expect(within(dock).getByText('Alpha Horizon')).toBeInTheDocument();
      expect(within(dock).getByText('2 / 3')).toBeInTheDocument();

      // 3. Monkey rapid clicks across 3 tracks -> player updates cleanly
      await user.click(screen.getByRole('button', { name: 'Midnight Pulse' }));
      await user.click(screen.getByRole('button', { name: 'ENERGY' }));
      await user.click(screen.getByRole('button', { name: 'Alpha Horizon' }));
      expect(within(dock).getByText('Alpha Horizon')).toBeInTheDocument();

      // 4. Escape closes the custom player bar cleanly
      await user.keyboard('{Escape}');
      expect(screen.queryByLabelText('Track preview player')).not.toBeInTheDocument();
    });

    it('immediately plays via headless Spotify EmbedController, toggles pause, seeks, and reuses controller on track switch', async () => {
      const user = userEvent.setup();
      const listeners = {};
      const mockController = {
        play: vi.fn(() => {
          if (listeners.playback_update) {
            listeners.playback_update({
              data: { isPaused: false, isBuffering: false, position: 4000, duration: 30000 },
            });
          }
        }),
        togglePlay: vi.fn(() => {
          if (listeners.playback_update) {
            listeners.playback_update({
              data: { isPaused: true, isBuffering: false, position: 4000, duration: 30000 },
            });
          }
        }),
        seek: vi.fn(),
        loadUri: vi.fn(),
        destroy: vi.fn(),
        addListener: vi.fn((eventName, handler) => {
          listeners[eventName] = handler;
        }),
      };

      const createController = vi.fn((_el, _opts, cb) => {
        cb(mockController);
        if (listeners.ready) {
          listeners.ready();
        }
      });

      spotifyEmbedApi.loadSpotifyIframeApi.mockResolvedValue({
        createController: createController,
      });

      render(<App />);

      // Click hover Play button on track 1 -> creates headless controller and auto-plays on ready
      await user.click(screen.getByLabelText('Play preview for ENERGY'));
      await waitFor(() => {
        expect(createController).toHaveBeenCalledTimes(1);
        expect(mockController.play).toHaveBeenCalledTimes(1);
      });

      // Custom player bar shows Pause button and live position/duration (0:04 / 0:30)
      const dock = screen.getByLabelText('Track preview player');
      expect(within(dock).getByLabelText('Pause ENERGY')).toBeInTheDocument();
      expect(within(dock).getByText('0:04')).toBeInTheDocument();
      expect(within(dock).getByText('0:30')).toBeInTheDocument();

      // Clicking Pause inside our custom player bar calls togglePlay()
      await user.click(within(dock).getByLabelText('Pause ENERGY'));
      expect(mockController.togglePlay).toHaveBeenCalledTimes(1);

      // Click Play on track 2 -> reuses same controller with loadUri + play
      await user.click(screen.getByLabelText('Play preview for Alpha Horizon'));
      expect(createController).toHaveBeenCalledTimes(1);
      expect(mockController.loadUri).toHaveBeenCalledWith('spotify:track:sp-2');
      expect(mockController.play).toHaveBeenCalledTimes(2);
    });
  });

  describe('Flow B — View Mode Monkey Toggle, Sorting & Edge Filter Input', () => {
    it('survives 5x rapid List/Grid toggles, sorts by title & artist, and handles empty monkey filter cleanly', async () => {
      const user = userEvent.setup();
      render(<App />);

      const gridBtn = screen.getByLabelText('Grid view');
      const listBtn = screen.getByLabelText('List view');

      // Rapid 5x view toggle monkey stress
      await user.click(gridBtn);
      await user.click(listBtn);
      await user.click(gridBtn);
      await user.click(listBtn);
      await user.click(gridBtn);
      expect(document.querySelectorAll('article')).toHaveLength(3);

      await user.click(listBtn);
      expect(document.querySelectorAll('article')).toHaveLength(0);

      // Sort cycle: Title (A-Z) -> Artist (A-Z) -> Best Match
      const sortSelect = screen.getByLabelText('Sort recommendations by');
      await user.selectOptions(sortSelect, 'title');
      expect(screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent)).toEqual([
        'Alpha Horizon',
        'ENERGY',
        'Midnight Pulse',
      ]);

      await user.selectOptions(sortSelect, 'artist');
      expect(screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent)).toEqual([
        'Alpha Horizon',
        'ENERGY',
        'Midnight Pulse',
      ]);

      await user.selectOptions(sortSelect, 'match');
      expect(screen.getAllByRole('heading', { level: 4 }).map(h => h.textContent)[0]).toBe('ENERGY');

      // Monkey non-matching filter -> empty state + disabled Save All + working Clear Filter
      const filterInput = screen.getByLabelText('Filter recommendations');
      await user.type(filterInput, '@@@___999!!!');
      expect(screen.getByText(/No tracks match/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Save All to Playlist/i })).toBeDisabled();

      await user.click(screen.getByRole('button', { name: 'Clear Filter' }));
      expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(3);
      expect(screen.getByRole('button', { name: /Save All to Playlist/i })).toBeEnabled();
    });
  });

  describe('Flow C — On-Demand Multi-Select Mode & Batch Action Bar', () => {
    it('hides checkboxes by default, reveals them on Select click, tracks Select All / Clear, and hides on Done', async () => {
      const user = userEvent.setup();
      render(<App />);

      expect(screen.queryByLabelText('Select ENERGY')).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Select' }));
      expect(screen.getByText(/Tap tracks below to select/i)).toBeInTheDocument();

      await user.click(screen.getByLabelText('Select ENERGY'));
      await user.click(screen.getByLabelText('Select Alpha Horizon'));
      expect(screen.getByText(/songs selected/i)).toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: /Select all \(3\)/i }));
      expect(screen.queryByRole('button', { name: /Select all/i })).not.toBeInTheDocument();

      await user.click(screen.getByRole('button', { name: 'Clear' }));
      expect(screen.getByText(/Tap tracks below to select/i)).toBeInTheDocument();

      const doneButtons = screen.getAllByRole('button', { name: 'Done' });
      await user.click(doneButtons[0]);
      expect(screen.queryByLabelText('Select ENERGY')).not.toBeInTheDocument();
      expect(screen.queryByText(/Tap tracks below to select/i)).not.toBeInTheDocument();
    });
  });

  describe('Flow D — Liked Songs Round-Trip & Error States (403 Scope + 500 Server)', () => {
    it('saves and removes a track cleanly via /me/library', async () => {
      const user = userEvent.setup();
      render(<App />);

      await user.click(screen.getByLabelText('Save ENERGY to Liked Songs'));
      await waitFor(() => {
        expect(spotifyApi.saveTracksToLibrary).toHaveBeenCalledWith(['spotify:track:sp-1'], expect.any(Object));
      });
      expect(await screen.findByText(/Saved "ENERGY" to Liked Songs/i)).toBeInTheDocument();

      await user.click(screen.getByLabelText('Remove ENERGY from Liked Songs'));
      await waitFor(() => {
        expect(spotifyApi.removeTracksFromLibrary).toHaveBeenCalledWith(['spotify:track:sp-1'], expect.any(Object));
      });
      expect(await screen.findByText(/Removed "ENERGY" from Liked Songs/i)).toBeInTheDocument();
    });

    it('reverts optimistic heart and shows Reconnect prompt on HTTP 403 scope error', async () => {
      const user = userEvent.setup();
      spotifyApi.saveTracksToLibrary.mockResolvedValueOnce(null);
      spotifyApi.getLastSpotifyError.mockReturnValueOnce({ status: 403, message: 'Insufficient client scope' });

      render(<App />);

      const likeBtn = screen.getByLabelText('Save ENERGY to Liked Songs');
      await user.click(likeBtn);

      expect(await screen.findByText(/Liked Songs permission needed/i)).toBeInTheDocument();
      expect(likeBtn).toHaveAttribute('aria-pressed', 'false');

      const reconnectButtons = screen.getAllByRole('button', { name: 'Reconnect Spotify' });
      await user.click(reconnectButtons[0]);
      expect(mockLogin).toHaveBeenCalledTimes(1);
    });

    it('reverts optimistic heart and surfaces error toast on HTTP 500 server failure', async () => {
      const user = userEvent.setup();
      spotifyApi.saveTracksToLibrary.mockResolvedValueOnce(null);
      spotifyApi.getLastSpotifyError.mockReturnValueOnce({ status: 500, message: 'Internal Server Error' });

      render(<App />);

      const likeBtn = screen.getByLabelText('Save Alpha Horizon to Liked Songs');
      await user.click(likeBtn);

      expect(await screen.findByText(/Could not update Liked Songs for "Alpha Horizon"/i)).toBeInTheDocument();
      expect(likeBtn).toHaveAttribute('aria-pressed', 'false');
    });
  });

  describe('Flow E — Playlist Picker Modal, Search Filter & API Error States', () => {
    it('loads owned playlists, filters them, toggles Create form, and adds track cleanly', async () => {
      const user = userEvent.setup();
      render(<App />);

      await user.click(screen.getByLabelText('Add ENERGY to a playlist'));
      const dialog = await screen.findByRole('dialog', { name: 'Add to Spotify playlist' });

      const filterInput = await within(dialog).findByLabelText('Filter your playlists');
      await user.type(filterInput, 'Gym');
      expect(within(dialog).getByText('Gym Energy')).toBeInTheDocument();
      expect(within(dialog).queryByText('Chill Mix')).not.toBeInTheDocument();

      await user.clear(filterInput);
      await user.click(within(dialog).getByRole('button', { name: /Create New Playlist/i }));
      const nameInput = within(dialog).getByLabelText('New Playlist Name');
      expect(nameInput).toHaveValue('MYTH & ROID Discovery Mix');
      await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));

      await user.click(within(dialog).getByRole('button', { name: 'Add to Chill Mix' }));
      expect(await within(dialog).findByText('✓ Added')).toBeInTheDocument();
      expect(await screen.findByText(/Added "ENERGY" to "Chill Mix"/i)).toBeInTheDocument();
    });

    it('handles addTracksToPlaylist and createPlaylist API error states without crashing', async () => {
      const user = userEvent.setup();
      spotifyApi.addTracksToPlaylist.mockResolvedValueOnce(null);
      spotifyApi.getLastSpotifyError.mockReturnValueOnce({ status: 500, message: 'Upstream failure' });

      render(<App />);

      await user.click(screen.getByLabelText('Add ENERGY to a playlist'));
      const dialog = await screen.findByRole('dialog', { name: 'Add to Spotify playlist' });

      const addBtn = await within(dialog).findByRole('button', { name: 'Add to Chill Mix' });
      await user.click(addBtn);
      expect(await screen.findByText(/Could not add to "Chill Mix" \(Upstream failure\)/i)).toBeInTheDocument();

      // Now simulate createPlaylist failure -> dialog stays open with error toast
      spotifyApi.createPlaylist.mockResolvedValueOnce(null);
      spotifyApi.getLastSpotifyError.mockReturnValueOnce({ status: 403, message: 'Forbidden' });
      await user.click(within(dialog).getByRole('button', { name: /Create New Playlist/i }));
      await user.click(within(dialog).getByRole('button', { name: 'Create & Add' }));
      expect(await screen.findByText(/Could not create playlist/i)).toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Add to Spotify playlist' })).toBeInTheDocument();
    });
  });

  describe('Flow F — Unified New Mix Confirmation Submenu & Layered Escape Stack', () => {
    it('opens New Mix submenu to pick timeframe with confirmation step, and layers Escape cleanly', async () => {
      const user = userEvent.setup();
      render(<App />);

      // Initial mount triggers 1 auto run; inline Artists used shown directly under header
      expect(mockRun).toHaveBeenCalledTimes(1);
      expect(screen.getByText('Artists used:')).toBeInTheDocument();
      expect(screen.getByText(/MYTH & ROID, Zedd/)).toBeInTheDocument();

      // Switching Auto Profile <-> Custom Blend does NOT re-trigger load
      await user.click(screen.getByRole('button', { name: 'Custom Blend' }));
      await user.click(screen.getByRole('button', { name: 'Auto Profile' }));
      expect(mockRun).toHaveBeenCalledTimes(1);

      // Open New Mix submenu -> select All Time -> Continue -> Confirm & Find Songs
      await user.click(screen.getByRole('button', { name: 'New Mix' }));
      const runDialog = screen.getByRole('dialog', { name: 'Configure Auto Profile' });
      await user.click(within(runDialog).getByLabelText('Use top artists from All Time'));
      expect(mockRun).toHaveBeenCalledTimes(1);

      await user.click(within(runDialog).getByRole('button', { name: 'Continue' }));
      expect(within(runDialog).getByText('Confirm New Mix')).toBeInTheDocument();
      await user.click(within(runDialog).getByRole('button', { name: 'Confirm & Find Songs' }));
      expect(mockRun).toHaveBeenCalledTimes(2);
      expect(mockRun).toHaveBeenLastCalledWith('long_term', null);

      // Open custom bottom player, mobile nav menu, and Playlist Picker -> Escape peels 1 layer at a time
      await user.click(screen.getByRole('button', { name: 'ENERGY' }));
      const dock = screen.getByLabelText('Track preview player');

      await user.click(screen.getByLabelText('Open navigation menu'));
      expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBeInTheDocument();

      await user.click(within(dock).getByLabelText('Add ENERGY to a playlist'));
      expect(await screen.findByRole('dialog', { name: 'Add to Spotify playlist' })).toBeInTheDocument();

      // Escape #1 closes ONLY the Playlist Picker Modal
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Add to Spotify playlist' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Navigation menu' })).toBeInTheDocument();
      expect(screen.getByLabelText('Track preview player')).toBeInTheDocument();

      // Escape #2 closes ONLY the Mobile Navigation Menu
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Navigation menu' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('Track preview player')).toBeInTheDocument();

      // Escape #3 closes the Custom Bottom Player
      await user.keyboard('{Escape}');
      expect(screen.queryByLabelText('Track preview player')).not.toBeInTheDocument();
    });
  });

  describe('Flow G — Custom Blend Empty Search Feedback & Pipeline Error / Cooldown States', () => {
    it('shows explicit empty-search feedback for nonsense artist query inside New Custom Blend submenu', async () => {
      const user = userEvent.setup();
      spotifyApi.searchArtist.mockResolvedValueOnce([]);

      render(<App />);

      await user.click(screen.getByRole('button', { name: 'Custom Blend' }));
      await user.click(screen.getByRole('button', { name: 'New Custom Blend' }));
      const dialog = screen.getByRole('dialog', { name: 'Configure Custom Blend' });
      const searchInput = within(dialog).getByLabelText('Search Spotify artists');
      await user.type(searchInput, 'zzzxxyy999111');

      expect(await within(dialog).findByText(/No matching Spotify artists found for “zzzxxyy999111”/i)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: 'Continue' })).toBeDisabled();
    });

    it('renders ErrorBanner and locks retry button during active 429 rate-limit cooldown', () => {
      useRateLimitCooldownMod.useRateLimitCooldown.mockReturnValue(45);
      pipelineState = {
        ...pipelineState,
        recommendations: [],
        error: {
          message: 'Spotify API rate limits were exceeded due to high traffic.',
          recoverable: true,
        },
      };

      render(<App />);

      expect(screen.getByRole('alert')).toBeInTheDocument();
      expect(screen.getByText('API Rate Cooldown Active')).toBeInTheDocument();
      const cooldownBtn = screen.getByRole('button', { name: /Cooldown: 00:45/i });
      expect(cooldownBtn).toBeDisabled();
    });
  });

  describe('Flow H — Profile Overview Stats, Period Switch & Separate Custom Blend Workspace', () => {
    it('displays account overview stats, switches periods, bridges + Blend to Custom Blend, and keeps Auto & Custom views distinct', async () => {
      const user = userEvent.setup();
      render(<App />);

      // Custom Blend shows its own distinct studio screen instead of Auto Profile tracks
      await user.click(screen.getByRole('button', { name: 'Custom Blend' }));
      expect(screen.getByRole('heading', { level: 1, name: 'Build a Custom Blend' })).toBeInTheDocument();
      expect(screen.queryByText('ENERGY')).not.toBeInTheDocument();

      // Switch to Profile Overview -> displays account hero, stats, genres, top artists, top tracks
      await user.click(screen.getByRole('button', { name: 'Profile Overview' }));
      expect(await screen.findByRole('heading', { level: 1, name: 'Victor' })).toBeInTheDocument();
      expect(screen.getByText('Top Genres')).toBeInTheDocument();
      expect(screen.getByText('JINGO JUNGLE')).toBeInTheDocument();

      // Switch timeframe to All Time -> queries Spotify for long_term stats
      await user.click(screen.getByLabelText('View profile stats for All Time'));
      await waitFor(() => {
        expect(spotifyApi.getTopArtists).toHaveBeenCalledWith(expect.any(Object), 20, 'long_term');
        expect(spotifyApi.getTopTracks).toHaveBeenCalledWith(expect.any(Object), 20, 'long_term');
      });

      // Add top artist directly to Custom Blend via "+ Blend" button
      await user.click(screen.getByLabelText('Add MYTH & ROID to Custom Blend'));
      expect(await screen.findByText(/Added "MYTH & ROID" to your Custom Blend seeds/i)).toBeInTheDocument();

      // Jump to Custom Blend via the toast shortcut -> queued artist chip is waiting for the user
      await user.click(screen.getByRole('button', { name: 'Open Custom Blend' }));
      expect(screen.getByText('Queued artists:')).toBeInTheDocument();
      expect(screen.getByText('MYTH & ROID')).toBeInTheDocument();
    });
  });
});
