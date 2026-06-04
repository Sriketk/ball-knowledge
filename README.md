# ball-knowledge

Omegle-style 1v1 NBA player naming game.

## Stack

- **Frontend**: Next.js (App Router) + TypeScript + Tailwind, deployed on Vercel
- **Realtime backend**: Cloudflare Worker + Durable Objects (WebSocket Hibernation API)
  - `Lobby` DO — matchmaking queue, pairs waiting users, spawns room id
  - `Match` DO — per-room state: turn, used-players set, timer, scores. Server-authoritative.
- **Data**: static `players.json` (all-time NBA, dumped one-time from stats.nba.com)
- **Images**: NBA CDN headshots `https://cdn.nba.com/headshots/nba/latest/260x190/{personId}.png`

## Structure

```
apps/
  web/         Next.js frontend
  realtime/    Cloudflare Worker + Durable Objects
packages/
  players/     players.json + types, shared by web + realtime
scripts/
  fetch-players.ts   one-time dump from stats.nba.com
```

## Gameplay

1. User clicks Play → joins `Lobby` DO via WS
2. Lobby pairs first two waiting → both jump to `Match` DO room
3. Each round: server picks random NBA player, broadcasts headshot to both
4. Both inputs live. First to type the correct name (fuzzy match) wins the round (+1)
5. Wrong guess → 2s lockout for that player
6. 20s round timeout → no point, next round
7. First to 5 = match winner. No player repeats.

## Dev

```bash
pnpm install
pnpm --filter web dev          # Next.js on :3000
pnpm --filter realtime dev     # wrangler dev on :8787
pnpm tsx scripts/fetch-players.ts   # regenerate players.json
```

## Deploy

```bash
pnpm --filter realtime deploy  # wrangler deploy
vercel --cwd apps/web          # frontend
```
