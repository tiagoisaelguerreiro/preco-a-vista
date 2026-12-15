import {spawn} from 'node:child_process';
import fs from 'node:fs/promises';
const url='http://127.0.0.1:3217/';
const project=new URL('.',import.meta.url);
const probe=async()=>{try{const r=await fetch(url+'api/health',{signal:AbortSignal.timeout(1500)});if(!r.ok)return false;return (await r.json()).app==='preco-a-vista';}catch{return false;}};
if(!await probe()){
  await fs.mkdir(new URL('data/',project),{recursive:true});
  const log=await fs.open(new URL('data/servidor.log',project),'a');
  const child=spawn(process.execPath,['server.mjs'],{cwd:project,detached:true,windowsHide:true,stdio:['ignore',log.fd,log.fd]});
  child.unref();
  await log.close();
  for(let n=0;n<40&&!await probe();n++)await new Promise(r=>setTimeout(r,250));
}
if(!await probe()){
  console.error('Não foi possível iniciar o site na porta 3217. Vê data/servidor.log.');
  process.exitCode=1;
}else if(!process.argv.includes('--sem-browser')){
  const app=process.platform==='win32'?'rundll32.exe':process.platform==='darwin'?'open':'xdg-open';
  const args=process.platform==='win32'?['url.dll,FileProtocolHandler',url]:[url];
  const child=spawn(app,args,{detached:true,windowsHide:true,stdio:'ignore'});child.on('error',()=>console.error('Abre '+url+' no navegador.'));child.unref();
}else console.log(url);
