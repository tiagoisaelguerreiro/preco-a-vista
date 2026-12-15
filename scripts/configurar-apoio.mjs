import { createInterface } from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { writeFile, rename, unlink } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { supportLink } from '../public/support-link.mjs';

const file = new URL('../public/support-config.json', import.meta.url);

async function configure(ui) {
  console.log('Preço à Vista · Donativos\n');
  console.log('Usa uma ligação pública tua: PayPal, Stripe, Ko-fi ou Buy Me a Coffee.');
  console.log('Não introduzas senhas, chaves nem dados bancários.');
  console.log('Para desativar escreve DESLIGAR. Para sair carrega só em Enter.\n');
  const input = (await ui.question('Ligação pública: ')).trim();
  if (!input) return;
  const disable = input.toUpperCase() === 'DESLIGAR';
  const link = supportLink(input);
  if (!disable && !link) {
    console.error('Ligação não aceite. Confirma o formato em DONATIVOS.md. Nada foi alterado.');
    process.exitCode = 1;
    return;
  }
  console.log(disable ? 'O site deixará de mostrar o botão de pagamento.' :
    'Destino público no site: ' + link.href + '\nConfirma que a ligação é tua, está ativa e não cobra uma subscrição.');
  if ((await ui.question('Escreve SIM para guardar: ')).trim().toUpperCase() !== 'SIM') {
    console.log('Nada foi alterado.');
    return;
  }
  const temp = new URL('./support-' + randomUUID() + '.tmp', file);
  await writeFile(temp, JSON.stringify({url: disable ? '' : link.href}) + '\n', {flag:'wx',flush:true});
  try { await rename(temp, file); }
  catch (error) { await unlink(temp).catch(() => {}); throw error; }
  console.log('Guardado. Recarrega a página «Apoiar o projeto» para ver a alteração.');
}

const ui = createInterface({input: stdin, output: stdout});
try { await configure(ui); }
catch { console.error('Não foi possível guardar a configuração.'); process.exitCode = 1; }
finally { ui.close(); }
