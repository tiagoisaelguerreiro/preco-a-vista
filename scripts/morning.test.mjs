import { test } from 'node:test';
import assert from 'node:assert/strict';
import { runMorning } from './morning.mjs';

test('morning does not collect when the day is already complete', async () => {
  let calls = 0;
  const status = await runMorning({
    read: async () => ({ status:'ok' }),
    due: () => false,
    refresh: async () => { calls += 1; return { status:'ok' }; },
    sleep: async () => { throw new Error('não devia esperar'); }
  });
  assert.equal(calls, 0);
  assert.deepEqual(status, { status:'skipped', reason:'not-due' });
});

test('morning pauses before a retry and stops when the collection succeeds', async () => {
  const finished = Date.parse('2026-12-16T07:05:00.000Z');
  let clock = finished + 100;
  const waits = [];
  const seen = [];
  const status = await runMorning({
    pauseMs: 1_000,
    now: () => clock,
    sleep: async ms => { waits.push(ms); clock += ms; },
    read: async () => ({ status:'partial', finishedAt:new Date(finished).toISOString() }),
    due: () => true,
    refresh: async () => (seen.length ? { status:'ok' } : { status:'partial' }),
    onStatus: value => seen.push(value.status)
  });
  assert.deepEqual(waits, [900]);
  assert.deepEqual(seen, ['partial', 'ok']);
  assert.equal(status.status, 'ok');
});
