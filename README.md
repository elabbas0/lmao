# LMAO: Lighthouses, Minions And Others

A free 3v3 MOBA that runs entirely in the browser. Two lighthouse towns fight over the Causeway, a
drowned road between them. The world, champions, items, map, art and sound are all original.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:5173. Development uses an embedded Postgres in `.data/`, so there is nothing to set up.

| Command | What it does |
|---|---|
| `npm test` | Rules, networking and account tests |
| `npm run check` | Type check |
| `npm run simulate -- 20` | Play 20 bot matches at full speed and print win rates. Run it after balance changes |
| `npm run build && npm start` | Production build. `npm start` with `NODE_ENV=production` needs `DATABASE_URL` |

## Where things live

```
game/       The rules. Pure TypeScript: no browser, no network, no database.
  champions/  One file per champion: stats, abilities, tooltips, bot hints
  items.ts    Every item
  config.ts   Gold, waves, respawn times and other global knobs
  map.ts      Land, reeds, towers, camps
  sim/        Movement, combat, casting, fog of war, replication
  ai/         Minions, monsters, bots
  protocol.ts Every message that crosses the network
server/     Accounts, matchmaking, private rooms, live matches
client/     Rendering (Three.js), interface, input, sound
```

## Change a champion

Open its file in `game/champions/`. Numbers in `values` are per rank and appear in the tooltip by themselves:

```ts
{
  name: 'Barbed Cast',
  description: 'Throw a barb at the first enemy hit for {damage} (+80% attack) physical damage...',
  values: { damage: [50, 85, 120, 155, 190] },
  targeting: 'direction', range: 880, size: 55, cooldown: [12, 11, 10, 9, 8], cost: [50], windup: 0.2, ai: 'damage',
  cast({ sim, caster, dx, dy, value }) {
    sim.missile({ look: 'spear', source: caster, dx, dy, range: 880, speed: 1500, radius: 55, color: EEL,
      onHit: (u) => sim.damage(caster, u, value('damage') + caster.stats.attack * 0.8, 'physical') });
  },
}
```

Building blocks available to abilities: `sim.damage`, `heal`, `buff` (stats, slow, stun, root, silence, shield),
`missile`, `zone`, `dash`, `knockback`, `teleport`, `after`, `enemiesIn`, `alliesIn`, `enemiesInCone`, `fx`.

To add a champion: copy a file, list it in `champions/index.ts`, give it a body in
`client/render/models/champions.ts` and icons in `client/ui/icons.ts`. Bots, the shop, aiming and networking need nothing.

## How the netcode works

- The server runs each match at a fixed 30 Hz and is the only authority. Clients send orders, never positions.
- Units are replicated as **waypoints**, not snapshots. Clients walk them along the same path, so steady movement
  costs no bandwidth. A player uses roughly 4 KB/s.
- Fog of war is applied on the server. Hidden units are never sent, so there is nothing for a map hack to reveal.
- Your own champion answers after one round trip, with the click marker shown at once. There is no client-side
  prediction, so what you see is what the server decided.
- Transport is WebSocket, because browsers do not offer plain UDP. On lossy connections that means a brief stall and
  catch-up where a UDP game would skip.
- A dropped player's champion is taken over by a bot after 5 seconds and handed back on reconnect.

## Deploy

`render.yaml` describes the service and database for Render. Matches live in memory, so a restart ends games in
progress, and the service must stay at one instance.
