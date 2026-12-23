# LMAO: Legends, Minions And Others

A free 3v3 MOBA that runs entirely in the browser. Two strongholds fight over the
Vale: one paved lane, a river, and a forest full of golems. The champions, items, map and sound are our own. The
art is adapted from openly licensed models and textures, credited in [CREDITS.md](CREDITS.md).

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
  items.ts    Every item: price, parts, stats and special effect
  config.ts   Gold, waves, respawn times and other global knobs
  map.ts      Land, brush, towers, camps
  sim/        Movement, combat, casting, fog of war, replication
  ai/         Minions, monsters, bots
  protocol.ts Every message that crosses the network
server/     Accounts, matchmaking, private rooms, live matches
client/
  render/     Three.js: map, characters, effects. `looks.ts` says how each unit is posed and armed
  ui/         HUD, shop, menu, tooltips
  public/     Finished art: models, textures, icons, interface frames
scripts/art/  Turns source art into everything in client/public
```

## Change a champion

Open its file in `game/champions/`. Numbers in `values` are per rank and appear in the tooltip by themselves:

```ts
{
  name: 'Hexed Spike',
  description: 'Throw a spike at the first enemy hit for {damage} (+80% attack) physical damage...',
  values: { damage: [50, 85, 120, 155, 190] },
  targeting: 'direction', range: 880, size: 55, cooldown: [12, 11, 10, 9, 8], cost: [50], windup: 0.2, ai: 'damage',
  cast({ sim, caster, dx, dy, value }) {
    sim.missile({ look: 'spear', source: caster, dx, dy, range: 880, speed: 1500, radius: 55, color: SHADE,
      onHit: (u) => sim.damage(caster, u, value('damage') + caster.stats.attack * 0.8, 'physical') });
  },
}
```

Building blocks available to abilities: `sim.damage`, `heal`, `buff` (stats, slow, stun, root, silence, shield),
`missile`, `zone`, `dash`, `knockback`, `teleport`, `after`, `enemiesIn`, `alliesIn`, `enemiesInCone`, `fx`.

## Add a champion

1. Copy a file in `game/champions/` and list it in `champions/index.ts`. Bots, aiming, tooltips, the shop and
   networking need nothing else.
2. Add its source model to `scripts/art/cast.ts`. The rigging script fits any humanoid to one shared skeleton, so all
   36 animations work on it straight away. Run `npm run art -- <sources> <name>`.
3. In `client/render/looks.ts`, name the model, what it holds and which clip each ability plays. Add the model to the
   list in `client/render/assets.ts`.
4. Pick five ability symbols in `scripts/art/icons.ts` and run `npx tsx scripts/art/icons.ts <sources> <name>.0 ...`.

## Add an item

Add one entry to `game/items.ts`. `cost` is the full price and `from` lists its parts:

```ts
{ id: 'emberhelm', name: 'Helm of the Legion', tier: 'legendary', cost: 2800, from: ['wingedHelm', 'kindlestone'],
  stats: { maxHp: 450, armor: 40, haste: 10 }, effect: { name: 'Immolate', description: 'Burn enemies...', onTick(sim, self) { ... } } },
```

The build tree, prices with owned parts taken off, tooltips and bots follow from that. Its icon is one line in
`scripts/art/icons.ts`.

## Art sources

The art scripts read a folder of downloaded originals that is not in the repository (it is large). `CREDITS.md` links to
every one. After changing which models are used, run `scripts/art/credits.ts` to refresh the credits.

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
