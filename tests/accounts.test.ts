import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Accounts } from '../server/accounts';
import { openDb } from '../server/db';

test('accounts: register, sign in, sessions and match history', async () => {
  process.env.PGLITE_DIR = 'memory://';
  const db = await openDb(''), accounts = new Accounts(db);
  const user = await accounts.register('Keeper', 'correct horse');
  await assert.rejects(accounts.register('keeper', 'another password'), /taken/);
  await assert.rejects(accounts.register('x', 'long enough'), /3 to 16/);
  await assert.rejects(accounts.register('<b>hi</b>', 'long enough'), /3 to 16/);
  await assert.rejects(accounts.register('Fine', 'short'), /8 characters/);
  await assert.rejects(accounts.login('Keeper', 'wrong horse'), /Wrong/);
  await assert.rejects(accounts.login('nobody', 'wrong horse'), /Wrong/);
  assert.equal((await accounts.login('KEEPER', 'correct horse')).id, user.id);

  const { token } = await accounts.createSession(user.id);
  assert.equal((await accounts.userForSession(token))?.name, 'Keeper');
  assert.ok(!JSON.stringify((await db.query('select * from sessions')).rows).includes(token));
  await accounts.recordMatch({ winner: 0, seconds: 900, players: [{ userId: user.id, champion: 'wick', won: true, kills: 4, deaths: 1, assists: 2, lastHits: 88 }] });
  assert.equal((await accounts.history(user.id))[0].lastHits, 88);
  assert.deepEqual((({ wins, losses, xp }) => ({ wins, losses, xp }))((await accounts.userForSession(token))!), { wins: 1, losses: 0, xp: 170 });
  await accounts.endSession(token);
  assert.equal(await accounts.userForSession(token), null);
});
