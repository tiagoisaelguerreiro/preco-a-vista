// Só GET sem cookies nem credenciais. Um pedido de cada vez por loja;
// relógio independente por domínio, limite de memória e recusa de redirects.
import {gunzipSync} from 'node:zlib';
import {setTimeout as wait} from 'node:timers/promises';
const bot='ComparadorDePrecosPT';
const maxBytes=8*1024*1024;
function rejectFeed(message) {return Object.assign(new Error(message), {stopFeed:true});}

export function policy(body) {
  if (!/^user-agent\s*:/im.test(body)) throw rejectFeed('robots.txt não reconhecido.');
  let agents=[],active=false,rules=[],delay=900;
  for (const raw of body.split('\n')) {
    const [,key,value]=raw.split('#')[0].trim().match(/^([a-z-]+)\s*:\s*(.*)$/i)||[];
    if (!key) continue;
    if (key.toLowerCase()==='user-agent') {
      if (active) agents=[];
      agents.push(value.toLowerCase());
      active=false;
    } else {
      active=true;
      if (!agents.includes('*') && !agents.includes(bot.toLowerCase())) continue;
      if (key.toLowerCase()==='crawl-delay' && Number.isFinite(+value)) delay=Math.max(delay,1000*value);
      if (key.toLowerCase()!=='disallow'||!value) continue;
      // Ambas as regras (* e agente) restringem a recolha; não alargar
      // permissões quando a política muda ou há um Allow mais específico.
      const pattern=value.replace(/\$$/,'').split('*').map(part=>part.replace(/[|\\{}()[\]^$+?.]/g,'\\$&')).join('.*');
      rules.push(new RegExp('^'+pattern+(value.endsWith('$')?'$':'')));
    }
  }
  if(delay>10_000) throw rejectFeed('Intervalo de acesso fora do limite desta recolha.');
  return {delay,allowed:path=>!rules.some(rule=>rule.test(path))};
}

const froizSection=/^\/(?:animais|bebidas|charcutaria-queijos-e-fatiados-vegetais|congelados|frutas-e-legumes|higiene-e-limpeza|infantil|laticinios-produtos-vegetais-e-outros|mercearia|natal|padaria-e-pastelaria|peixaria|talho)\/[a-z0-9]+(?:-[a-z0-9]+)*$/;

export async function reader(origin, signal, request=fetch) {
  let prev=0, guard={allowed:()=>true,delay:900};
  async function get(url) {
    const u=new URL(url);
    // Froiz publica ligações de paginação simples. Só números em categorias autorizadas.
    const numberedPage=origin==='https://loja.froiz.com'&&froizSection.test(u.pathname)&&/^\?page=(?:[2-9]|[1-9]\d)$/.test(u.search);
    if(u.origin!==origin||u.username||u.password||(u.search&&!numberedPage)||u.hash||!guard.allowed(u.pathname+u.search)) throw rejectFeed('Endereço não autorizado para esta recolha.');
    signal?.throwIfAborted();
    const ms=prev+guard.delay-Date.now();
    if(ms>0) await wait(ms,undefined,{signal});
    prev=Date.now();
    const timer=AbortSignal.timeout(16_000);
    const response=await request(u.href,{
      headers:{'user-agent':bot+'/1.0 (personal local use)','accept-language':'pt-PT,pt;q=0.9'},
      redirect:'manual',credentials:'omit',
      signal:signal?AbortSignal.any([signal,timer]):timer,
    });
    if(!response.ok) {
      await response.body?.cancel();
      if([401,403,407,429,451,503].includes(response.status)) throw rejectFeed('Fonte temporariamente indisponível: HTTP '+response.status+'.');
      throw new Error('HTTP '+response.status);
    }
    const chunks=[];
    let size=0;
    for await(const piece of response.body) {
      if((size+=piece.byteLength)>maxBytes) throw new Error('Página demasiado grande.');
      chunks.push(piece);
    }
    let bytes=Buffer.concat(chunks,size);
    if(bytes[0]===31 && bytes[1]===139) bytes=gunzipSync(bytes,{maxOutputLength:maxBytes});
    const text=bytes.toString('utf8');
    if(/<title[^>]*>[^<]*(?:captcha|access denied|just a moment|acesso negado|verifica..o de seguran.a)|<form[^>]*action=["'][^"']*(?:challenge|captcha)/i.test(text))
      throw rejectFeed('A loja pede validação no navegador.');
    return text;
  }
  guard=policy(await get(origin+'/robots.txt'));
  return get;
}
