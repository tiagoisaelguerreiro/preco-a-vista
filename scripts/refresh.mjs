import { mkdir, writeFile, readFile, readdir, stat, rename, rm, rmdir } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { setTimeout as wait } from 'node:timers/promises';

const root = fileURLToPath(new URL('../', import.meta.url));
export function dataDirectory() {
  if (process.env.PRICE_DATA_DIR) return resolve(process.env.PRICE_DATA_DIR);
  if (process.env.PRICE_CATALOG_FILE) return dirname(resolve(process.env.PRICE_CATALOG_FILE));
  return join(root, 'data');
}
const timeZone = 'Europe/Lisbon';
const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone, year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit', hourCycle:'h23'
});
const when = date => {
  const values = Object.fromEntries(clock.formatToParts(date).map(({ type, value }) => [type, value]));
  return { day: values.year + '-' + values.month + '-' + values.day, mins: +values.hour * 60 + +values.minute };
};
const firstMinute = 7 * 60;
// Allow the broader Lidl public-page check while retaining the scheduler's 12-minute limit.
const defaultTimeoutMs = 510_000;
const maxAttempts = 4;
const retryMs = 20 * 60_000;
const maxLogEntries = 180;
const statePath = dir => join(dir, 'refresh-status.json');

function dueReason(state, now) {
  const { day, mins } = when(now);
  if (mins < firstMinute) return 'before-morning';
  if (!state || state.attemptDay !== day) return 'due';
  const last = state.finishedAt || state.startedAt;
  // A manual check before 07:00 doesn't consume this morning's scheduled check.
  if (last && Number.isFinite(Date.parse(last)) && when(new Date(last)).mins < firstMinute) return 'due';
  if (state.status === 'ok' || (state.status === 'partial' && Array.isArray(state.stores) &&
      state.stores.length && state.stores.every(s => s?.status === 'ok'))) return 'complete';
  if (state.attemptsToday >= maxAttempts) return 'daily-limit';
  // A hard interruption must not block catch-up at the next login. A live
  // run is still protected by the process-owned lock below.
  if (state.status === 'running' || state.interrupted) return 'due';
  if (last && now.getTime() - Date.parse(last) < retryMs) return 'retry-later';
  return 'due';
}

export function shouldRefresh(state, now = new Date()) {
  return dueReason(state, now) === 'due';
}

async function readOr(file, fallback) {
  try { return await readFile(file, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return fallback; throw error; }
}

export async function readRefreshStatus(dataDir = dataDirectory()) {
  const raw = await readOr(statePath(dataDir), '');
  if (!raw) return { status:'never', lastSuccessAt:null, stores:[] };
  try {
    const state = JSON.parse(raw.replace(/^\uFEFF/, ''));
    if (!state || typeof state !== 'object' || Array.isArray(state)) throw new TypeError('state');
    if (state.status === 'running' && !await hasLiveOwner(dataDir)) {
      return { ...state, status:'error', interrupted:true, error:'A última atualização foi interrompida.' };
    }
    return state;
  }
  catch { return { status:'error', error:'O estado anterior estava incompleto.', lastSuccessAt:null, stores:[] }; }
}

async function replaceFile(file, value) {
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, value, { encoding:'utf8', flag:'wx', flush:true });
    for (let i=0;;i++) {
      try { await rename(temp, file); break; }
      catch (error) {
        if (i>=5 || !['EPERM','EBUSY','EACCES'].includes(error.code)) throw error;
        await wait(15*2**i);
      }
    }
  } finally { await rm(temp, { force:true }); }
}

async function saveStatus(dataDir, status) {
  await replaceFile(statePath(dataDir), JSON.stringify(status, null, 2) + '\n');
  try {
    const file = join(dataDir, 'refresh.log');
    const rows = (await readOr(file, '')).trim().split(/\r?\n/).filter(Boolean);
    const { status: result, startedAt, finishedAt, offers, attemptOffers, products, error, stores } = status;
    rows.push(JSON.stringify({ result, startedAt, finishedAt, offers, attemptOffers, products, error,
      stores: stores.map(s => [s.store, s.status, s.count]) }));
    await replaceFile(file, rows.slice(-maxLogEntries).join('\n') + '\n');
  } catch {
    // Successful ingest and durable status are authoritative, even if a log is open in another app.
    console.warn('Não foi possível escrever o registo auxiliar de atualizações.');
  }
}

const ownerPattern = /^(\d+)-[a-f0-9-]{36}\.pid$/i;
function alive(pid) {
  try { process.kill(+pid, 0); return true; }
  catch (error) { return error.code !== 'ESRCH'; }
}
async function hasLiveOwner(dir) {
  try {
    const entries = await readdir(join(dir, '.refresh.lock'));
    const owner = ownerPattern.exec(entries[0]);
    return owner && alive(owner[1]);
  } catch (error) { return error.code !== 'ENOENT'; }
}

// Exclusive lock for the scheduler, startup catch-up and manual invocations.
// Only reap an exact, uniquely named marker of a dead process. Never delete
// a directory recursively or reclaim a live process because a feed is slow.
async function takeLock(dir) {
  const folder = join(dir, '.refresh.lock');
  const key = process.pid + '-' + randomUUID() + '.pid';
  const marker = join(folder, key);
  for (let i=0; i<3; i++) {
    try {
      await mkdir(folder);
      try { await writeFile(marker, '', { flag:'wx' }); }
      catch (error) { await rmdir(folder).catch(() => {}); throw error; }
      return async () => { await rm(marker,{force:true}); await rmdir(folder); };
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
      try {
        const entries = await readdir(folder);
        if (!entries.length) {
          if (Date.now() - (await stat(folder)).mtimeMs < 120_000) return null;
        } else {
          const owner = ownerPattern.exec(entries[0]);
          if (entries.length !== 1 || !owner) return null;
          if (alive(owner[1])) return null;
          await rm(join(folder, entries[0]));
        }
        await rmdir(folder);
      } catch (err) {
        if (err.code === 'ENOTEMPTY') return null;
        if (err.code !== 'ENOENT') throw err;
      }
    }
  }
  return null;
}

function sourceReport(stores, acceptedByStore = {}, capturedAt = null) {
  const out = [];
  for (const row of Array.isArray(stores) ? stores : []) {
    const store = String(row?.store || row?.id || '').toLowerCase();
    if (!/^[a-z0-9_-]{1,60}$/.test(store)) continue;
    const count = +acceptedByStore[store] || 0;
    const status = !count ? 'error' : row.status === 'ok' ? 'ok' : 'partial';
    const result = { store, status, count, capturedAt:count ? row.capturedAt || capturedAt : null };
    if (status === 'error') result.error = 'Sem registos válidos nesta recolha.';
    if (status === 'partial') result.error = 'Recolha incompleta.';
    out.push(result);
  }
  for (const [store, count] of Object.entries(acceptedByStore)) {
    if (+count > 0 && !out.some(s => s.store === store)) out.push({ store, status:'ok', count, capturedAt });
  }
  return out;
}

// Same-day retries may query a subset, but the status should still describe
// the whole morning. Manual checks and new mornings always query all shops.
function earlierStores(previous, day) {
  if (previous.attemptDay !== day || !Array.isArray(previous.stores) ||
      !Number.isFinite(Date.parse(previous.startedAt)) || when(new Date(previous.startedAt)).mins < firstMinute) return [];
  const rows = previous.stores.filter(s => /^[a-z0-9_-]{1,60}$/.test(s?.store || '') && Number.isSafeInteger(s.count));
  if (!rows.some(s => s.count > 0) || !rows.some(s => s.status !== 'ok')) return [];
  return sourceReport(rows, Object.fromEntries(rows.map(s => [s.store, s.count])), previous.capturedAt);
}
function mergeStores(prior,current) {
  const byShop = new Map(prior.map(s => [s.store,s]));
  for (const shop of current) {
    if (shop.count || !byShop.get(shop.store)?.count) byShop.set(shop.store,shop);
  }
  return [...byShop.values()];
}
const offerTotal = stores => stores.reduce((sum,s) => sum + s.count,0);

async function fetchBatch(collect, timeoutMs, storeIds) {
  const controller = new AbortController();
  let timer;
  const expired = new Promise((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Object.assign(new Error('timeout'), { code:'REFRESH_TIMEOUT' }));
    }, timeoutMs);
  });
  try {
    return await Promise.race([Promise.resolve().then(() => collect({signal:controller.signal,storeIds})), expired]);
  } finally { clearTimeout(timer); }
}

// Calling with no arguments always performs a manual check. Importing the
// module never does network I/O; tests can inject sources, time and dataDir.
export async function runRefresh({
  dataDir = dataDirectory(), collect, record, now = () => new Date(),
  ifDue = false, timeoutMs = defaultTimeoutMs, verifyOfficial = !collect
} = {}) {
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) throw new RangeError('Tempo limite inválido.');
  if (ifDue) {
    const reason = dueReason(await readRefreshStatus(dataDir), now());
    if (reason !== 'due') return { status:'skipped', reason };
  }
  await mkdir(dataDir, {recursive:true});
  const unlock = await takeLock(dataDir);
  if (!unlock) return { status:'skipped', reason:'busy' };
  try {
    const previous = await readRefreshStatus(dataDir);
    const at = now();
    const reason = dueReason(previous, at);
    if (ifDue && reason !== 'due') return { status:'skipped', reason };
    const attemptDay = when(at).day;
    const prior = ifDue ? earlierStores(previous,attemptDay) : [];
    const storeIds = prior.length ? prior.filter(s => s.status !== 'ok').map(s => s.store) : undefined;
    const started = {
      status:'running', startedAt:at.toISOString(), finishedAt:null,
      lastSuccessAt:previous.lastSuccessAt || null,
      capturedAt:previous.capturedAt || null,
      attemptDay, attemptsToday:1 + (previous.attemptDay === attemptDay ? Number(previous.attemptsToday) || 0 : 0),
      offers:offerTotal(prior), attemptOffers:0, products:previous.products || 0, stores:prior
    };
    await saveStatus(dataDir, started);
    let status, batch, stage = 'sources';
    try {
      collect ||= (await import('../sources/index.mjs')).collectPrices;
      record ||= (await import('../lib/catalog.mjs')).recordObservations;
      batch = await fetchBatch(collect, timeoutMs, storeIds);
      if (!Array.isArray(batch?.offers) || batch.offers.length === 0) {
        throw Object.assign(new Error('empty'), {code:'EMPTY_BATCH'});
      }
      if(verifyOfficial){
        const {auditLiveBatch}=await import('./audit-live.mjs');
        const result=auditLiveBatch(batch,{now:now(),requireAll:storeIds===undefined});
        if(!result.ok)throw Object.assign(new Error('A recolha não passou a validação de origem.'),{code:'SOURCE_AUDIT'});
      }
      stage = 'storage';
      const catalog = await record(batch, {file:join(dataDir, 'catalog.json'), now:now()});
      const accepted = Number(catalog?.acceptedCount);
      if (!Number.isSafeInteger(accepted) || accepted <= 0) {
        throw Object.assign(new Error('empty'), {code:'EMPTY_BATCH'});
      }
      const capturedAt = batch.capturedAt || catalog.updatedAt || null;
      const stores = mergeStores(prior,sourceReport(batch?.stores,catalog?.acceptedByStore,capturedAt));
      const partial = stores.some(s => s.status !== 'ok') || catalog.rejectedCount > 0;
      const finishedAt = now().toISOString();
      status = {
        ...started, status: partial ? 'partial' : 'ok', finishedAt,
        lastSuccessAt:finishedAt, capturedAt,
        offers:offerTotal(stores) || accepted, attemptOffers:accepted, products:catalog.products?.length || 0,
        rejected:Number(catalog.rejectedCount) || 0, stores
      };
    } catch (cause) {
      const error = cause?.code === 'SOURCE_AUDIT' ? 'Origem ou formato da recolha não confirmados. Mantido o último catálogo.'
        : cause?.code === 'EMPTY_BATCH' ? 'Nenhum preço válido. Mantido o último catálogo.'
        : cause?.code === 'REFRESH_TIMEOUT' || cause?.name === 'AbortError' ? 'Tempo de recolha excedido. Mantido o último catálogo.'
        : stage === 'storage' ? 'Não foi possível guardar a recolha. Confirma o ficheiro do catálogo.'
        : 'Não foi possível recolher os preços. Confirma as fontes e a ligação à internet.';
      status = { ...started, status:prior.length ? 'partial' : 'error', finishedAt:now().toISOString(),
        error, stores:mergeStores(prior,sourceReport(batch?.stores)) };
    }
    await saveStatus(dataDir, status);
    return status;
  } finally { await unlock(); }
}

async function main(args) {
  const valid = new Set(['--status','--if-due','--help']);
  let timeoutMs = defaultTimeoutMs;
  const parsed = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--timeout-sec') {
      const n = Number(args[++i]);
      if (!Number.isSafeInteger(n) || n < 1 || n > 900) throw new RangeError('timeout');
      timeoutMs = n * 1000;
    } else if (valid.has(args[i])) parsed.push(args[i]);
    else throw new RangeError('argument');
  }
  if (parsed.includes('--help')) {
    console.log('node scripts/refresh.mjs [--status | --if-due] [--timeout-sec 510]');
    return;
  }
  if (parsed.includes('--status')) {
    console.log(JSON.stringify(await readRefreshStatus(), null, 2));
    return;
  }
  const ifDue = parsed.includes('--if-due');
  const status = await runRefresh({ifDue, timeoutMs});
  console.log(JSON.stringify(status, null, 2));
  if (status.status === 'error') process.exitCode = 1;
  else if (ifDue && status.status === 'partial') process.exitCode = 2;
}

if (import.meta.main ?? (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2)).catch(error => {
    console.error(error instanceof RangeError ?
      'Argumentos inválidos. Consulta: node scripts/refresh.mjs --help' :
      'A atualização não pôde iniciar ou guardar o estado. Verifica o acesso à pasta data.');
    process.exitCode = 1;
  });
}


