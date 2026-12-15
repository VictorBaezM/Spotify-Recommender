import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import App from '../App';
import * as useSpotifyTokenMod from '../hooks/useSpotifyToken';
import * as usePipelineMod from '../hooks/usePipeline';
import * as useRateLimitCooldownMod from '../hooks/useRateLimitCooldown';
import * as useInstantFavoritesMod from '../hooks/useInstantFavorites';
import * as spotifyApi from '../api/spotify';
import * as spotifyEmbedApi from '../api/spotifyEmbedApi';

vi.mock('../hooks/useSpotifyToken');
vi.mock('../hooks/usePipeline');
vi.mock('../hooks/useRateLimitCooldown');
vi.mock('../hooks/useInstantFavorites');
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

const HEAVY_ROTATION_TRACKS = [
  {
    id: 'hr-1',
    name: 'Playing with Ruby',
    uri: 'spotify:track:hr-1',
    artists: [{ name: 'Niwashi' }],
    album: { name: 'Ruby EP', images: [{ url: 'https://img/hr1.jpg' }] },
    external_urls: { spotify: 'https://open.spotify.com/track/hr-1' },
  },
  {
    id: 'hr-2',
    name: 'Crystal Echoes',
    uri: 'spotify:track:hr-2',
    artists: [{ name: 'Mili' }],
    album: { name: 'Miracle Milk', images: [{ url: 'https://img/hr2.jpg' }] },
    external_urls: { spotify: 'https://open.spotify.com/track/hr-2' },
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
    useInstantFavoritesMod.useInstantFavorites.mockReturnValue({
      tracks: HEAVY_ROTATION_TRACKS,
      loading: false,
    });

    spotifyApi.getCurrentUserId.mockResolvedValue('user-1');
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

  describe('Flow F — Heavy Rotation Drawer, Mix Player Toggle & Layered Escape Stack', () => {
    it('closes overlays one layer at a time on Escape (Modal -> Drawer -> Preview Dock) and toggles Mix Player', async () => {
      const user = userEvent.setup();
      render(<App />);

      // Verify Mix Player expand/collapse
      const showMixBtn = await screen.findByRole('button', { name: 'Show Mix Player' });
      await user.click(showMixBtn);
      expect(screen.getByTitle('Spotify Recommendations Playlist Player')).toBeInTheDocument();
      await user.click(screen.getByRole('button', { name: 'Hide Mix Player' }));
      expect(screen.queryByTitle('Spotify Recommendations Playlist Player')).not.toBeInTheDocument();

      // Open Heavy Rotation drawer -> click a track -> Custom bottom player opens
      await user.click(screen.getByRole('button', { name: /Heavy Rotation/i }));
      const drawer = screen.getByRole('dialog', { name: 'Heavy Rotation drawer' });
      await user.click(within(drawer).getByRole('button', { name: 'Playing with Ruby' }));
      const dock = screen.getByLabelText('Track preview player');
      expect(within(dock).getByText('Playing with Ruby')).toBeInTheDocument();
      expect(within(dock).getByText('Niwashi')).toBeInTheDocument();

      // Open Playlist Picker from inside Drawer on top of BOTH Drawer and Dock
      await user.click(within(drawer).getByLabelText('Add Playing with Ruby to a playlist'));
      expect(await screen.findByRole('dialog', { name: 'Add to Spotify playlist' })).toBeInTheDocument();

      // Escape #1 closes ONLY the Playlist Picker Modal
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Add to Spotify playlist' })).not.toBeInTheDocument();
      expect(screen.getByRole('dialog', { name: 'Heavy Rotation drawer' })).toBeInTheDocument();
      expect(screen.getByLabelText('Track preview player')).toBeInTheDocument();

      // Escape #2 closes ONLY the Heavy Rotation Drawer
      await user.keyboard('{Escape}');
      expect(screen.queryByRole('dialog', { name: 'Heavy Rotation drawer' })).not.toBeInTheDocument();
      expect(screen.getByLabelText('Track preview player')).toBeInTheDocument();

      // Escape #3 closes the Docked Preview Player
      await user.keyboard('{Escape}');
      expect(screen.queryByLabelText('Track preview player')).not.toBeInTheDocument();
    });
  });

  describe('Flow G — Custom Blend Empty Search Feedback & Pipeline Error / Cooldown States', () => {
    it('shows explicit empty-search feedback for nonsense artist query and manages seed chips cleanly', async () => {
      const user = userEvent.setup();
      spotifyApi.searchArtist.mockResolvedValueOnce([]);

      render(<App />);

      await user.click(screen.getByRole('button', { name: 'Custom Blend' }));
      const searchInput = screen.getByLabelText('Search Spotify artists');
      await user.type(searchInput, 'zzzxxyy999111');

      expect(await screen.findByText(/No matching Spotify artists found for “zzzxxyy999111”/i)).toBeInTheDocument();
      expect(screen.getByRole('button', { name: /Select at least 1 artist/i })).toBeDisabled();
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
});
