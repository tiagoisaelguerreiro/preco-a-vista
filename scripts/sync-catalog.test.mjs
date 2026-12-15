import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { syncCatalog } from './sync-catalog.mjs';

test('sync replaces the catalog only after valid JSON arrives', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'preco-sync-'));
  const catalogFile = join(dir, 'catalog.json');
  const refreshFile = join(dir, 'refresh-status.json');
  const request = async url => {
    const body = url.startsWith('https://example.test/catalog')
      ? '{"products":[]}'
      : url.startsWith('https://example.test/bad')
        ? 'nao-json'
        : '{"status":"ok"}';
    return { ok:true, arrayBuffer: async () => Buffer.from(body) };
  };
  await syncCatalog({
    catalogFile, refreshFile,
    catalogUrl:'https://example.test/catalog',
    statusUrl:'https://example.test/status',
    request
  });
  assert.equal(await readFile(catalogFile, 'utf8'), '{"products":[]}');
  assert.equal(await readFile(refreshFile, 'utf8'), '{"status":"ok"}');
  await assert.rejects(() => syncCatalog({
    catalogFile, catalogUrl:'https://example.test/bad', request
  }));
  assert.equal(await readFile(catalogFile, 'utf8'), '{"products":[]}');
  await rm(dir, { recursive:true, force:true });
});
