# Spotify Recommender

A 100% client-side Spotify discovery web app built with **React 19**, **Vite 8**, and **Tailwind CSS v4**. It analyzes your Spotify listening profile (or a Custom Blend of up to 5 hand-picked artists) using verified Spotify public playlist co-occurrence to uncover unheard tracks and auto-sync them to a persistent `"My Co-Listening Mix"` playlist.

## Key Features

- **Passwordless Spotify PKCE OAuth 2.0** with CSRF `state` verification, proactive/reactive token refresh, and concurrent refresh deduplication.
- **Auto Profile & Custom Blend Modes**: Switch seamlessly between automatic top-artist profiling (across `short_term`, `medium_term`, and `long_term`) or up to 5 manually searched seed artists.
- **6-Step Spotify-Native Co-Listening Engine**: Top-artist seeding → verified public playlist co-occurrence & collaborator discovery → candidate track collection → listening history exclusion (`top`, `recently-played`, `saved`) → deduplicated filtering → similarity ranking.
- **Spotify 2026 Personal Tier Native**:
  - Uses `GET /playlists/{id}/items`, `POST /me/playlists`, `PUT /playlists/{id}`, `POST /playlists/{id}/items`, and `PUT /playlists/{id}/items`.
  - Respects the 2026 `/search` `limit <= 10` cap without relying on deprecated endpoints or external APIs.
- **Rate-Limit Resilience**: `sessionStorage` TTL caching, HTTP 429 exponential backoff with jitter, session-persistent cooldown timer, and a real-time System Diagnostic Console.

## Local Setup

1. Create a `.env.local` file in the project root:
   ```env
   VITE_SPOTIFY_CLIENT_ID=your_spotify_client_id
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
