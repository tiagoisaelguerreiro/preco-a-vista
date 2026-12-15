import { rename, rm, writeFile } from 'node:fs/promises';

const maxBytes = 80_000_000;

async function pull(request, url, file) {
  const fresh = url + (url.includes('?') ? '&' : '?') + 'v=' + Date.now();
  const response = await request(fresh, {
    headers: { accept:'application/json', 'user-agent':'preco-a-vista' },
    signal: AbortSignal.timeout(60_000),
    redirect: 'follow'
  });
  if (!response.ok) throw new Error('HTTP ' + response.status);
  const body = Buffer.from(await response.arrayBuffer());
  if (body.length < 2 || body.length > maxBytes) throw new Error('tamanho');
  const parsed = JSON.parse(body.toString('utf8'));
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('formato');
  const temp = file + '.download';
  try {
    await writeFile(temp, body);
    await rename(temp, file);
  } finally {
    await rm(temp, { force:true });
  }
}

export async function syncCatalog({ catalogFile, refreshFile, catalogUrl, statusUrl, request = fetch } = {}) {
  if (catalogUrl) await pull(request, catalogUrl, catalogFile);
  if (statusUrl && refreshFile) await pull(request, statusUrl, refreshFile);
}

export function startCatalogSync({ catalogFile, refreshFile, catalogUrl = process.env.PRICE_CATALOG_URL, statusUrl = process.env.PRICE_STATUS_URL } = {}) {
  if (!catalogUrl) return null;
  let busy = false;
  const run = () => {
    if (busy) return;
    busy = true;
    syncCatalog({ catalogFile, refreshFile, catalogUrl, statusUrl }).catch(error => {
      console.warn('Não foi possível atualizar o catálogo publicado.');
      console.warn(error instanceof SyntaxError ? 'O ficheiro recebido não era JSON.' : error.message);
    }).finally(() => { busy = false; });
  };
  run();
  const timer = setInterval(run, 5 * 60_000);
  timer.unref();
  return timer;
}
