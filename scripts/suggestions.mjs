// Read-only local inbox. Never serve these files via HTTP.
import {readFile, readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {inbox, stores, validateSuggestion} from '../lib/suggestions.mjs';

const when = new Intl.DateTimeFormat('pt-PT', {
  timeZone:'Europe/Lisbon', dateStyle:'short', timeStyle:'short'
});
const all = process.argv.includes('--todas');

async function list() {
  let files;
  try { files = await readdir(inbox, {withFileTypes:true}); }
  catch(e) { if(e.code !== 'ENOENT') throw e; files = []; }
  const names = files.filter(e=>e.isFile() && e.name.endsWith('.json')).map(e=>e.name).sort().reverse();
  console.log('Preço à Vista  |  Sugestões de produtos');
  if(!names.length) return console.log('\nAinda não há sugestões.');
  console.log('\nMensagens recebidas: ' + names.length + '  |  Hora de Lisboa  |  Mais recentes primeiro');
  if(!all && names.length > 30) console.log('A mostrar as 30 mais recentes. Para ver todas: node scripts/suggestions.mjs --todas');
  for(const name of all ? names : names.slice(0,30)) {
    try {
      const {receivedAt,...raw} = JSON.parse(await readFile(join(inbox,name),'utf8'));
      const entry = validateSuggestion(raw);
      if(!entry || typeof receivedAt !== 'string') throw new Error();
      const date = when.format(new Date(receivedAt));
      console.log('\n' + date + '  |  ' + stores.get(entry.store));
      console.log('  Produto: ' + entry.product);
      if(entry.message) console.log('  Mensagem: ' + entry.message);
    } catch { console.warn('\nUma mensagem não pôde ser lida.'); process.exitCode = 1; }
  }
}

list().catch(() => {
  console.error('Não foi possível ler a pasta de sugestões.');
  process.exitCode = 1;
});
