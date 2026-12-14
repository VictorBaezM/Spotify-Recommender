# Spotify Recommender

A 100% client-side Spotify discovery web app built with **React 19**, **Vite 8**, and **Tailwind CSS v4**. It combines your Spotify listening profile (or a Custom Blend of up to 5 hand-picked artists) with Last.fm co-listening similarity data to uncover unheard tracks and auto-sync them to a persistent `"My Co-Listening Mix"` playlist.

## Key Features

- **Passwordless Spotify PKCE OAuth 2.0** with CSRF `state` verification, proactive/reactive token refresh, and concurrent refresh deduplication.
- **Auto Profile & Custom Blend Modes**: Switch seamlessly between automatic top-artist profiling (across `short_term`, `medium_term`, and `long_term`) or up to 5 manually searched seed artists.
- **7-Step Co-Listening Engine**: Last.fm similarity aggregation → Spotify catalog fuzzy matching → artist-verified track search → listening history exclusion (`top`, `recently-played`, `saved`) → weighted scoring & ranking.
- **Spotify 2026 Personal Tier Compatible**:
  - Uses `POST /me/playlists`, `PUT /playlists/{id}`, `POST /playlists/{id}/items`, and `PUT /playlists/{id}/items`.
  - Respects the 2026 `/search` `limit <= 10` cap and degrades gracefully when Personal Tier omits track/artist `popularity` fields.
- **Rate-Limit Resilience**: `sessionStorage` + memory TTL caching, HTTP 429 exponential backoff with jitter, session-persistent cooldown timer, and a real-time System Diagnostic Console.

## Local Setup

1. Create a `.env.local` file in the project root:
   ```env
   VITE_SPOTIFY_CLIENT_ID=your_spotify_client_id
   VITE_LASTFM_API_KEY=your_lastfm_api_key
   VITE_REDIRECT_URI=http://127.0.0.1:5173/
   ```
   *(Note: Spotify requires `127.0.0.1` instead of `localhost` for local OAuth redirect URIs.)*
2. Install dependencies and run the dev server:
   ```bash
   npm ci
   npm run dev
   ```

## Scripts

- `npm run dev` — Start Vite dev server at `http://127.0.0.1:5173/`
- `npm run lint` — Run ESLint across source, tests, and config
- `npm run test:run` — Run full Vitest unit & integration test suite
- `npm run build` — Build production bundle into `dist/`

## CI/CD Verification

- **`.github/workflows/ci.yml`** runs `lint`, `test:run`, and `build` on every push and pull request targeting `main`.
- **`.github/workflows/deploy.yml`** gates GitHub Pages deployment behind a mandatory `verify` job (`npm run lint` + `npm run test:run`) before building and publishing `dist/`.
