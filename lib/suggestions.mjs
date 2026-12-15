// Same-origin inbox. Deliberately independent of the catalogue and its refresh.
import {createHash, randomUUID} from 'node:crypto';
import {mkdir, readdir, rename, writeFile} from 'node:fs/promises';
import {dirname, isAbsolute, join, relative, resolve, sep} from 'node:path';
import {fileURLToPath} from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const data = process.env.PRICE_DATA_DIR || (process.env.PRICE_CATALOG_FILE
  ? dirname(process.env.PRICE_CATALOG_FILE) : join(root, 'data'));
export const inbox = resolve(process.env.PRICE_SUGGESTIONS_DIR || join(data, 'suggestions'));
export const stores = new Map([
  ['', 'Sem preferência'], ['continente', 'Continente'], ['pingo-doce', 'Pingo Doce'],
  ['lidl', 'Lidl'], ['auchan', 'Auchan'], ['el-corte-ingles', 'El Corte Inglés'],
  ['froiz', 'Froiz'], ['aldi', 'ALDI'], ['celeiro', 'Celeiro']
]);

const maxBytes = 8192;
const recent = new Map();
const error = (status, message) => ({status, body:{error:message}});
const invalid = () => error(400, 'Verifica o nome do produto, a loja e a mensagem.');

function clean(value, limit) {
  if(typeof value !== 'string' || value.length > limit) return null;
  const text = value.normalize('NFC').replace(/[\n\r\t]+/g, ' ');
  if(text.length > limit || /[\p{Cc}\p{Cf}\p{Cs}]/u.test(text)) return null;
  return text.replace(/\s+/gu, ' ').trim();
}

export function validateSuggestion(input) {
  if(!input || typeof input !== 'object' || Array.isArray(input) ||
    Object.keys(input).some(k => !['product','store','message'].includes(k))) return null;
  const {product, store='', message=''} = input;
  const name = clean(product, 160);
  const note = clean(message, 500);
  if(!name || !/[\p{L}\p{N}]/u.test(name) || !stores.has(store) || note === null) return null;
  return {product:name, store, message:note};
}

export function isSameOrigin(req) {
  const host = req.headers.host;
  const origin = req.headers.origin;
  const site = req.headers['sec-fetch-site'];
  if (typeof host !== 'string' || typeof origin !== 'string') return false;
  if (site && site !== 'same-origin') return false;
  let page;
  try { page = new URL(origin); } catch { return false; }
  if (page.origin !== origin || (page.protocol !== 'http:' && page.protocol !== 'https:')) return false;
  return host.toLowerCase() === page.host.toLowerCase();
}

async function save(entry, now) {
  const fromPublic = relative(join(root,'public'), inbox);
  if(fromPublic !== '..' && !fromPublic.startsWith('..' + sep) && !isAbsolute(fromPublic)) {
    throw new Error('Caixa inválida.');
  }
  await mkdir(inbox,{recursive:true, mode:0o700});
  const receivedAt = new Date(now).toISOString();
  const file = join(inbox, receivedAt.replaceAll(':', '-') + '-' + randomUUID());
  // Only fully written, flushed files ever appear in the owner's reader.
  await writeFile(file + '.tmp', JSON.stringify({receivedAt,...entry}) + '\n',
    {flag:'wx',mode:0o600,flush:true});
  await rename(file + '.tmp', file + '.json');
}

export async function postSuggestion(req) {
  if(!isSameOrigin(req)) return error(403, 'Abre o formulário no próprio site e tenta novamente.');
  if(!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers['content-type'] || '') ||
    req.headers['content-encoding']) return error(415, 'Formato inválido.');
  const oversized = () => error(413, 'A mensagem é demasiado longa.');
  if(Number(req.headers['content-length']) > maxBytes) return oversized();
  const parts = [];
  let size = 0, entry;
  try {
    for await(const part of req) {
      size += part.length;
      if(size > maxBytes) return oversized();
      parts.push(part);
    }
    const raw = new TextDecoder('utf-8',{fatal:true}).decode(Buffer.concat(parts));
    entry = validateSuggestion(JSON.parse(raw));
  } catch {return invalid();}
  if(!entry) return invalid();
  try {
    const stored = await readdir(inbox);
    if(stored.filter(name => name.endsWith('.json')).length >= 400)
      return error(429, 'A caixa de sugestões está cheia.');
  } catch(e) { if(e.code !== 'ENOENT') return error(503, 'Não foi possível guardar a sugestão. Tenta novamente.'); }

  // Coalesce retries and bound disk use without storing IPs or contact details.
  const now = Date.now();
  for(const [key, val] of recent) if(now - val.at >= 60_000) recent.delete(key);
  const key = createHash('sha256').update(JSON.stringify(entry)).digest('hex');
  if(!recent.has(key)) {
    if(recent.size >= 12) return error(429, 'Muitas sugestões seguidas. Tenta novamente daqui a um minuto.');
    recent.set(key, {at:now, work:save(entry,now)});
  }
  const task = recent.get(key);
  try {await task.work;}
  catch {
    if(recent.get(key) === task) recent.delete(key);
    return error(503, 'Não foi possível guardar a sugestão. Tenta novamente.');
  }
  return {status:201, body:{ok:true}};
}
