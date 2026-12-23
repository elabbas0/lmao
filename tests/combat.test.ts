import assert from 'node:assert/strict';
import { test } from 'node:test';
import { CHAMPION_LIST } from '../game/champions';
import { ITEM_LIST, ITEMS, quote } from '../game/items';
import type { CastSlot } from '../game/protocol';
import { createMatch, place, run } from './helpers';

test('a basic attack deals attack damage reduced by armor', () => {
  const match = createMatch(['nerrin', 0], ['sefa', 1]);
  const a = place(match, 0, 5000, 2200), b = place(match, 1, 5120, 2200);
  match.sim.vision.update();
  run(match, 0.2);
  const before = b.hp;
  match.command(a, { t: 'attack', id: b.id });
  run(match, 0.6);
  assert.ok(Math.abs(before - b.hp - 63 * (100 / 122)) < 2, `lost ${before - b.hp}`);
});

test('moving cancels an attack that has not landed', () => {
  const match = createMatch(['nerrin', 0], ['sefa', 1]);
  const a = place(match, 0, 5000, 2200), b = place(match, 1, 5120, 2200);
  run(match, 0.2);
  match.command(b, { t: 'stop' });
  const before = b.hp;
  match.command(a, { t: 'attack', id: b.id });
  run(match, 0.1);
  match.command(a, { t: 'move', x: 4700, y: 2200 });
  run(match, 0.5);
  assert.equal(b.hp, before);
});

test('every ability of every champion casts and spends its cost', () => {
  for (const def of CHAMPION_LIST) for (const slot of [0, 1, 2, 3, 4, 5] as CastSlot[]) {
    const match = createMatch([def.id, 0], ['odrun', 1]);
    const me = place(match, 0, 5000, 2200), foe = place(match, 1, 5250, 2200);
    me.ranks = [1, 1, 1, 1]; me.mana = 300;
    run(match, 0.2);
    const start = { hp: foe.hp, mana: me.mana };
    match.command(me, { t: 'cast', slot, x: foe.x, y: foe.y, id: foe.id });
    run(match, 2);
    assert.ok(me.readyAt[slot] > 0, `${def.name} slot ${slot} did not cast`);
    if (slot < 4) assert.ok(me.mana < start.mana + 10, `${def.name} slot ${slot} was free`);
    const ability = [...def.abilities][slot];
    if (ability && ['damage', 'burst'].includes(ability.ai) && ability.name !== 'Pitch Pot') assert.ok(foe.hp < start.hp, `${def.name}: ${ability.name} did nothing`);
  }
});

test('descriptions only mention values that exist', () => {
  for (const c of CHAMPION_LIST) {
    for (const a of c.abilities) for (const [, key] of a.description.matchAll(/\{(\w+)\}/g)) assert.ok(a.values[key], `${c.name}: ${a.name} is missing ${key}`);
    for (const id of c.build) assert.ok(ITEMS[id], `${c.name} wants unknown item ${id}`);
  }
});

test('a firebolt sets pitch alight', () => {
  const match = createMatch(['wick', 0], ['odrun', 1]);
  const me = place(match, 0, 5000, 2200); place(match, 1, 5400, 2200);
  me.ranks = [1, 1, 0, 0];
  run(match, 0.2);
  match.command(me, { t: 'cast', slot: 1, x: 5400, y: 2200 });
  run(match, 0.5);
  match.command(me, { t: 'cast', slot: 0, x: 5400, y: 2200 });
  run(match, 0.8);
  assert.equal(match.sim.zones[0].tag, 'burning');
});

test('buying a finished item credits owned parts and needs the fountain', () => {
  const match = createMatch(['sefa', 0], ['odrun', 1]), [me] = match.players;
  me.gold = 5000;
  match.command(me, { t: 'buy', item: 'tome' }); match.command(me, { t: 'buy', item: 'wand' });
  match.command(me, { t: 'buy', item: 'voidstaff' });
  assert.equal(me.gold, 5000 - ITEMS.voidstaff.cost);
  assert.deepEqual(me.items.filter(Boolean), ['voidstaff']);
  place(match, 0, 5000, 2200);
  match.command(me, { t: 'buy', item: 'boots' });
  match.command(me, { t: 'buy', item: '__proto__' });
  assert.deepEqual(me.items.filter(Boolean), ['voidstaff']);
});

test('towers cannot be hurt out of order', () => {
  const match = createMatch(['odrun', 0], ['odrun', 1]), { sim } = match;
  const [outer, inner, beacon] = sim.units.filter((u) => u.isStructure && u.team === 1);
  sim.damage(match.players[0], inner, 9999, 'true'); sim.damage(match.players[0], beacon, 9999, 'true');
  assert.ok(!inner.dead && !beacon.dead);
  for (const s of [outer, inner, beacon]) sim.damage(match.players[0], s, 99999, 'true');
  assert.equal(sim.winner, 0);
});

test('every recipe adds up and nested parts are credited', () => {
  for (const item of ITEM_LIST) {
    const parts = (item.from ?? []).reduce((sum, id) => sum + ITEMS[id].cost, 0);
    assert.ok(parts <= item.cost, `${item.name} costs less than its parts`);
  }
  // Voidwood Staff <- Void Cluster <- Worn Tome: owning just the tome must still lower the price.
  assert.equal(quote(ITEMS.voidstaff, ['tome']).price, ITEMS.voidstaff.cost - ITEMS.tome.cost);
});

test('item effects run, stay unique, and limited items cannot be doubled', () => {
  const match = createMatch(['wick', 0], ['odrun', 1]), [me, foe] = match.players;
  me.gold = 9999; foe.gold = 9999;
  match.command(me, { t: 'buy', item: 'boots' }); match.command(me, { t: 'buy', item: 'boots' });
  assert.equal(me.items.filter((id) => id === 'boots').length, 1);
  match.command(foe, { t: 'buy', item: 'thornwall' });
  match.command(me, { t: 'buy', item: 'huntersBow' }); match.command(me, { t: 'buy', item: 'huntersBow' });
  assert.equal(me.effects.length, 1);
  const before = me.hp;
  match.sim.damage(me, foe, 50, 'physical', { attack: true });
  assert.ok(me.hp < before, 'thorns should hurt the attacker');
});
