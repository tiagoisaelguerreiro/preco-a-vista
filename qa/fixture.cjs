'use strict';
// Deliberately artificial. Every observation and file exists inside qa/output only.
// No remote page is fetched and the public catalog must never import these rows.
const {resolve,join}=require('node:path');
const {mkdtempSync,mkdirSync,readFileSync}=require('node:fs');
const {pathToFileURL}=require('node:url');
const {spawn}=require('node:child_process');
const {createServer}=require('node:net');
const {once}=require('node:events');
const {setTimeout:wait}=require('node:timers/promises');
const assert=require('node:assert/strict');

const root=resolve(__dirname,'..'), output=resolve(__dirname,'output');
mkdirSync(output,{recursive:true});
const src=name=>import(pathToFileURL(join(root,name)).href);
const id=(n)=>{const s='200'+String(n).padStart(9,'0');return s+(10-[...s].reduce((t,d,i)=>t+Number(d)*(i%2?3:1),0)%10)%10;};
const stores=['continente','pingo-doce','lidl'];
const domains=['www.continente.pt','www.pingodoce.pt','www.lidl.pt'];
const info={
  1:['Café Moído Seleção','Fábrica QA','250 g','Café e chá'],
  2:['Café Moído Seleção','Fábrica QA','500 g','Café e chá'],
  3:['Leite Meio-Gordo','Vale QA','1 L','Laticínios'],
  4:['Leite Meio-Gordo','Vale QA','6 x 1 L','Laticínios'],
  5:['Água Mineral Sem Gás','Fonte QA','1,5 L','Bebidas'],
  6:['Pão Ralado Antigo','Forno QA','400 g','Despensa'],
  7:['Pimenta Preta','Horta QA','30 g','Despensa'],
  8:['Maçã Fuji','Quinta QA','1 kg','Fruta'],
  9:['Maçã Golden','Quinta QA','1 kg','Fruta'],
  10:['Arroz Agulha','Grão QA','1 kg','Despensa'],
  11:['Sumo de Romã','Terra QA','6 x 330 ml','Sumos'],
  12:['Sumo de Laranja','Terra QA','1 L','Sumos'],
  13:['Manteiga Sem Sal','Vale QA','250 g','Laticínios'],
  14:['Manteiga Com Sal Sem Lactose','Vale QA','250 g','Laticínios'],
  15:['Chá Verde','Floresta QA','10 un','Café e chá'],
  16:['Chávena Lisa','Pires QA','1 un','Casa'],
  17:['Água Mineral Com Gás','Fonte QA','1,5 L','Bebidas com gás'],
  18:['Ovos de Galinhas do Campo','Quinta QA','12 un','Ovos'],
  19:['Ovos de Galinhas do Campo','Quinta QA','6 un','Ovos'],
  20:['Azeite Virgem Extra','Olival QA','750 ml','Despensa'],
  21:['Azeite Virgem Extra','Olival QA','1 L','Despensa'],
  22:['Tomate Coração de Boi · ao peso','Quinta QA','1 kg','Fruta']
};
for(let n=23;n<=41;n++)info[n]=['Produto de teste '+String(n).padStart(2,'0'),'Fictícia QA','1 kg','Outros'];
const dayStamp=(date=new Date())=>new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Lisbon',year:'numeric',month:'2-digit',day:'2-digit'}).format(date);
const clock=new Date(), now=clock.toISOString();
// Subtract Lisbon calendar days, not 24-hour spans near a daylight-saving change.
const isoAgo=(days,minutes=0)=>{
 if(days>0)return new Date(Date.parse(dayStamp(clock)+'T12:00:00Z')-days*86400000).toISOString();
 const earlier=new Date(clock.getTime()-minutes*60000);
 return dayStamp(earlier)===dayStamp(clock)?earlier.toISOString():now;
};
const makeRow=(n,s,price,capturedAt=isoAgo(0,4),extra={})=>{
 const [name,brand,quantity,category]=info[n];
 return {name,brand,quantity,category,ean:id(n),store:stores[s],price,capturedAt,
 image:n===1?'https://www.continente.pt/qa-cafe.svg':null,
 url:'https://'+domains[s]+'/produto/qa-nao-existe-'+n+'.html',...extra};
};
function batch(rows,baseline=[]) {
 return {offers:rows,stores:stores.map((store,i)=>({store,status:baseline[i]||'ok',count:rows.filter(x=>x.store===store).length,sourceUrl:'https://'+domains[i]+'/'})),capturedAt:rows.map(r=>r.capturedAt).sort().at(-1)||now};
}
function earlier() {
 return [
 batch([makeRow(1,0,3.8,isoAgo(7)),makeRow(1,1,3.20,isoAgo(7)),makeRow(1,2,1.75,isoAgo(7)),makeRow(6,2,.77,isoAgo(7))]),
 batch([makeRow(1,0,3.91,isoAgo(1)),makeRow(1,1,3.40,isoAgo(1)),makeRow(3,0,.99,isoAgo(1)),makeRow(3,1,1.04,isoAgo(1))],['ok','ok','error'])
 ];
}
function current(corrected=false){
 const at=isoAgo(0,corrected?0:1);
 const rows=[
  makeRow(1,0,corrected?3.25:3.27,at),makeRow(1,1,3.49,at),
  makeRow(2,0,5.45,at),makeRow(3,0,.99,at),makeRow(3,1,1.04,at),
  makeRow(4,0,5.94,at),makeRow(4,1,6.30,at),makeRow(5,1,.75,at),
  makeRow(5,2,.90,at),makeRow(7,1,1.99,at),makeRow(8,0,2.13,at),makeRow(9,1,2.09,at),
  makeRow(10,0,1.30,at),makeRow(10,1,1.30,at),
  makeRow(11,0,2.45,at,{deposit:.60}),makeRow(11,1,2.15,at,{deposit:.60}),makeRow(11,2,2.29,at,{deposit:.60}),
  makeRow(12,0,1.40,at,{deposit:.10}),makeRow(12,1,1.10,at,{depositRequired:true}),
  makeRow(20,1,6.45,at),makeRow(21,0,7.99,at)
 ];
 for(let n=13;n<=19;n++)rows.push(makeRow(n,n%3,Number((1+n/100).toFixed(2)),at));
 for(let n=22;n<=41;n++)rows.push(makeRow(n,n%3,Number((1+n/100).toFixed(2)),at));
 return batch(rows);
}
async function createFixture(mode='full'){
 const dir=mkdtempSync(join(output,'isolated-'+mode+'-'));
 const file=join(dir,'catalog.json');
 const {readCatalog,recordObservations}=await src('lib/catalog.mjs');
 if(mode==='empty')return {dir,file,catalog:await readCatalog({file,now})};
 if(mode==='stale'){
   await recordObservations(earlier()[0],{file,now});
 }else{
   // Include a true low outside both short chart windows, without extra files.
   const archive=Array.from({length:100},(_,i)=>makeRow(23,2,i===1 ? .49 : 1.40+(i%9)/100,isoAgo(100-i)));
   await recordObservations(batch(archive),{file,now});
   for(const set of [...earlier(),current(false),current(true)])await recordObservations(set,{file,now});
 }
 const catalog=await readCatalog({file,now});
 return {dir,file,catalog};
}
async function port(){
 const s=createServer();s.listen(0,'127.0.0.1');await once(s,'listening');const p=s.address().port;
 s.close();await once(s,'close');return p;
}
async function launch(fixture) {
 const p=await port(),origin='http://127.0.0.1:'+p;
 const env={...process.env,PORT:String(p),PRICE_CATALOG_FILE:fixture.file,
 PRICE_REFRESH_STATUS:join(fixture.dir,'refresh-status.json'),PRICE_DATA_DIR:fixture.dir};
 const child=spawn(process.execPath,['server.mjs'],{cwd:root,env,windowsHide:true,stdio:['ignore','pipe','pipe']});
 let output='';
 child.stdout.on('data',d=>output+=d);child.stderr.on('data',d=>output+=d);
 const stop=async()=>{
   if(child.exitCode!==null||child.signalCode!==null)return;
   const stopped=once(child,'exit');child.kill();await stopped;
 };
 try{
  for(let i=0;i<80;i++){
   if(child.exitCode!==null)break;
   try{const x=await fetch(origin+'/api/health',{signal:AbortSignal.timeout(700)});if(x.ok||x.status===503)return {origin,stop,logs:()=>output};}catch{}
   await wait(85);
  }
  throw Error('Fixture server did not start: '+output);
 }catch(e){await stop();throw e;}
}
async function get(origin,route,expected=200) {
 const r=await fetch(origin+route,{signal:AbortSignal.timeout(10000)});
 assert.equal(r.status,expected,route+' HTTP '+r.status);
 assert.match(r.headers.get('content-type')||'',/json/i,'Expected JSON at '+route);
 return r.json();
}
module.exports={root,output,id,info,dayStamp,now,isoAgo,makeRow,batch,stores,earlier,current,createFixture,launch,get,src};
