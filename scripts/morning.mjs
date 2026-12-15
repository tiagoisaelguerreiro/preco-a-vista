import { setTimeout as wait } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { readRefreshStatus, runRefresh, shouldRefresh } from './refresh.mjs';

// One morning run, plus the same later attempts the Windows task would retry.
// A completed morning returns without contacting the shops again.
export async function runMorning({
  attempts = 4,
  pauseMs = 20 * 60_000,
  sleep = wait,
  now = () => Date.now(),
  read = () => readRefreshStatus(),
  due = shouldRefresh,
  refresh = () => runRefresh({ ifDue:true }),
  onStatus = () => {}
} = {}) {
  let latest = { status:'skipped', reason:'not-due' };
  for (let n = 0; n < attempts; n++) {
    const state = await read();
    if (!due(state, new Date(now()))) return latest;
    if (n > 0) {
      const last = Date.parse(state.finishedAt || state.startedAt || '');
      const delay = Number.isFinite(last) ? pauseMs - (now() - last) : 0;
      if (delay > 0) await sleep(delay);
      if (!due(await read(), new Date(now()))) return latest;
    }
    latest = await refresh();
    onStatus(latest);
    if (latest.status === 'ok' || latest.status === 'skipped') return latest;
  }
  return latest;
}

if (import.meta.main ?? (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))) {
  runMorning({ onStatus: status => console.log(JSON.stringify(status)) }).then(status => {
    if (status.status === 'error') process.exitCode = 1;
    else if (status.status === 'partial') process.exitCode = 2;
  }).catch(() => {
    console.error('A atualização da manhã não pôde começar.');
    process.exitCode = 1;
  });
}
