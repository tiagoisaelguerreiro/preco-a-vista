import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dataDirectory, readRefreshStatus, shouldRefresh } from './refresh.mjs';

// Used only when PRICE_SCHEDULE=1, on a machine that stays on.
// The published site uses the GitHub morning job instead, because a free
// web service sleeps and would lose prices written only to its own disk.
export function startMorningSchedule() {
  const script = fileURLToPath(new URL('./refresh.mjs', import.meta.url));
  let child = null;
  const tick = async () => {
    if (child) return;
    let state;
    try { state = await readRefreshStatus(dataDirectory()); }
    catch { return; }
    if (!shouldRefresh(state)) return;
    child = spawn(process.execPath, [script, '--if-due'], { stdio:'inherit', windowsHide:true, env:process.env });
    const clear = () => { child = null; };
    child.on('exit', clear);
    child.on('error', clear);
  };
  tick();
  const timer = setInterval(tick, 60_000);
  timer.unref();
  return timer;
}
