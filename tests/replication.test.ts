import assert from 'node:assert/strict';
import { test } from 'node:test';
import { World } from '../client/world';
import { TICK } from '../game/config';
import { fillWithBots, Match } from '../game/match';
import { parseCommand } from '../game/protocol';
import { createMatch, place, run } from './helpers';

test('enemies in the fog are never sent', () => {
  const match = createMatch(['sefa', 0], ['wick', 1]), foe = place(match, 1, 5000, 3600);
  const hidden = run(match, 2);
  assert.ok(!hidden.some((m) => m.spawn?.some((s) => s.id === foe.id)));
  place(match, 0, 5000, 3300);
  assert.ok(run(match, 1).some((m) => m.spawn?.some((s) => s.id === foe.id)));
});

test('reeds hide units until someone steps in', () => {
  const match = createMatch(['sefa', 0], ['wick', 1]);
  place(match, 0, 5000, 2200); const foe = place(match, 1, 4700, 1800);
  run(match, 0.3);
  assert.ok(!match.sim.vision.sees(0, foe));
  place(match, 0, 4640, 1800); run(match, 0.3);
  assert.ok(match.sim.vision.sees(0, foe));
});

test('a client that only receives waypoints stays in step with the server', () => {
  const match = new Match(fillWithBots([], () => 0.4), 9), me = match.players[0], view = match.createView(me);
  const world = new World(me.id, me.team);
  let worst = 0, checked = 0;
  for (let i = 0; i < 30 * 150; i++) {
    const [message] = match.step([view]);
    world.advance(TICK);
    world.apply(message);
    for (const u of match.sim.units) {
      const e = world.entities.get(u.id);
      if (!e || u.dead || u.dash) continue;
      worst = Math.max(worst, Math.hypot(e.simX - u.x, e.simY - u.y)); checked++;
      assert.equal(e.hp, Math.ceil(u.hp));
    }
  }
  assert.ok(checked > 10000);
  assert.ok(worst < 25, `drifted ${worst.toFixed(1)} units`);
});

test('malformed commands are rejected', () => {
  for (const bad of [null, 5, {}, { t: 'move' }, { t: 'move', x: NaN, y: 1 }, { t: 'move', x: 1e9, y: 0 }, { t: 'cast', slot: 9, x: 0, y: 0 }, { t: 'sell', slot: -1 }, { t: 'levelUp', slot: 1.5 }, { t: 'chat', text: '   ' }, { t: 'win' }])
    assert.equal(parseCommand(bad), null);
});
