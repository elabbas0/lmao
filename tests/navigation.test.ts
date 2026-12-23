import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CAMPS, landDistance, MAP, minionSpawn, spawnPoint, structures } from '../game/map';
import { NavGrid } from '../game/sim/navgrid';

const nav = new NavGrid();

test('the map is the same for both teams', () => {
  for (let x = 0; x <= MAP.width; x += 170) for (let y = 0; y <= MAP.height; y += 170) {
    assert.ok(Math.abs(landDistance({ x, y }) - landDistance({ x: MAP.width - x, y: MAP.height - y })) < 1e-6);
  }
});

test('every important place can be walked to from either base', () => {
  const goals = [...CAMPS, minionSpawn(0), minionSpawn(1), spawnPoint(0, 0), spawnPoint(1, 2)];
  for (const team of [0, 1] as const) for (const goal of goals) {
    const path = nav.findPath(spawnPoint(team, 1), goal);
    assert.ok(path.length > 0);
    assert.ok(Math.hypot(path.at(-1)!.x - goal.x, path.at(-1)!.y - goal.y) < 60);
  }
});

test('paths never cross water', () => {
  const path = [spawnPoint(0, 0), ...nav.findPath(spawnPoint(0, 0), { x: 5000, y: 700 })];
  for (let i = 1; i < path.length; i++) assert.ok(nav.hasClearLine(path[i - 1], path[i]));
});

test('clicking on water walks to the nearest shore', () => {
  assert.ok(nav.isWalkable(nav.nearestWalkable({ x: 4200, y: 1350 })));
  assert.ok(structures(0).length === 3);
});
