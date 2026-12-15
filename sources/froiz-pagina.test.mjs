
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {reader} from './http.mjs';
test('Froiz: páginas numeradas apenas nas categorias públicas previstas, com a regra robots',async()=>{
 const origin='https://loja.froiz.com', requests=[];
 const get=await reader(origin,undefined,async u=>{
   requests.push(u);
   return new Response(u.endsWith('/robots.txt')?'User-agent: *\nDisallow: /mercearia/privada\n':'folheto');
 });
 for(const path of ['/mercearia/privada?page=2','/mercearia/arroz?page=100','/mercearia/arroz?page=1','/mercearia/arroz?page=2&x=3','/product/1-arroz?page=2','/admin/arroz?page=2','/mercearia/arroz?page=2#outro']) await assert.rejects(get(origin+path),/não autorizado/);
 assert.equal(await get(origin+'/mercearia/arroz?page=2'),'folheto');
 assert.deepEqual(requests,[origin+'/robots.txt',origin+'/mercearia/arroz?page=2']);
});
