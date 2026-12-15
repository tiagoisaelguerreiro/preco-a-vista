/* A pesquisa e o histórico são servidos pelo catálogo local.
   Guardamos no navegador apenas identificadores e quantidades, nunca preços. */
(() => {
  'use strict';
  const $ = (selector, root=document) => root.querySelector(selector);
  const el = id => document.getElementById(id);
  const text = (value) => String(value ?? '').replace(/[&<>"']/g, c => (
    {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const shape = {
    cart:'<path d="M2 3h3l3.2 12h10.4l2.2-8.5H6"/><circle cx="9.5" cy="19.3" r="1.25"/><circle cx="17.5" cy="19.3" r="1.25"/>',
    plus:'<path d="M5 12h14M12 5v14"/>',
    minus:'<path d="M5 12h14"/>',
    trash:'<path d="M4 6h16M9 6V3h6v3m-9 0 1 15h10l1-15m-8 4v7m4-7v7"/>',
    zoom:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5M7 10.5h7m-3.5-3.5v7"/>',
    stores: '<path d="M3 9h18l-2-6H5L3 9Zm1 5v7h16v-7M9 21v-6h6v6M3 9c0 4 6 4 6 0 0 4 6 4 6 0 0 4 6 4 6 0"/>',
    message:'<path d="M5 4h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9l-5 3V6a2 2 0 0 1 1-2Z"/><path d="M8 9h9m-9 4h6"/>',
    heart:'<path d="M12 21C9 18 2 14 2 8a5.2 5.2 0 0 1 10-2A5.2 5.2 0 0 1 22 8c0 6-7 10-10 13Z"/>',
    sun:'<path d="M3 17h18M6 20h12M12 2v3M3.5 6l2 2M20.5 6l-2 2M6 15a6 6 0 0 1 12 0M2 12h1m18 0h1"/>',
    search:'<circle cx="10.5" cy="10.5" r="7.5"/><path d="m16 16 5 5"/>',
    x:'<path d="m6 6 12 12M6 18 18 6"/>',
    arrow:'<path d="M4 12h16m-6-6 6 6-6 6"/>',
    back:'<path d="M20 12H4m6-6-6 6 6 6"/>',
    clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    grid:'<rect x="3" y="3" width="7" height="7" rx="1.7"/><rect x="14" y="3" width="7" height="7" rx="1.7"/><rect x="3" y="14" width="7" height="7" rx="1.7"/><rect x="14" y="14" width="7" height="7" rx="1.7"/>',
    category:'<path d="M3 5a2 2 0 0 1 2-2h7l9 9-9 9-9-9Z"/><circle cx="8" cy="8" r="1"/>',
    'chevron-down':'<path d="m6 9 6 6 6-6"/>',
    sort:'<path d="M3 6h13M3 12h9M3 18h5M18 10v10m-3-3 3 3 3-3"/>',
    info:'<circle cx="12" cy="12" r="9"/><path d="M11 11h1v5h1M12 7v.1"/>',
    chart:'<path d="M3 3v18h18M6 15l4-4 4 3 7-8M16 6h5v5"/>',
    out:'<path d="M14 4h6v6m0-6L10 14M18 14v4a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4"/>',
    down:'<path d="M5 5l14 14m-9 0h9v-9"/>',
    up:'<path d="M5 19 19 5m-9 0h9v9"/>',
    check:'<path d="m4 12 5 5L20 6"/>',
    reload:'<path d="M20 11a8 8 0 1 0-2 6m2-13v7h-7"/>',
    bag:'<path d="M4 7h16l1 14H3L4 7Zm4 1V6a4 4 0 1 1 8 0v2m-8 5a4 4 0 0 0 8 0"/>'
  };
  const icon = key => '<svg aria-hidden="true" focusable="false" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">'+(shape[key] || '')+'</svg>';
  document.querySelectorAll('[data-icon]').forEach(node=>node.innerHTML=icon(node.dataset.icon));
  const priceFormat = new Intl.NumberFormat('pt-PT',{style:'currency',currency:'EUR',minimumFractionDigits:2});
  const quantities = new Intl.NumberFormat('pt-PT');
  const labelDate = new Intl.DateTimeFormat('pt-PT',{day:'2-digit',month:'2-digit',year:'numeric',timeZone:'Europe/Lisbon'});
  const labelTime = new Intl.DateTimeFormat('pt-PT',{hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'Europe/Lisbon'});
  function money(n){return Number.isFinite(n) ? priceFormat.format(n) : '—';}
  function fmt(n){return quantities.format(Number(n)||0);}
  function date(v, time=false) {
    if (!v) return 'Sem data';
    const d = new Date(v);
    if (!Number.isFinite(d.getTime())) return 'Sem data';
    return labelDate.format(d) + (time ? ' às '+labelTime.format(d) : '');
  }
  function safeLink(raw) {
    if(!raw) return '';
    try {
      const u = new URL(String(raw));
      return u.protocol === 'https:' && !u.username && !u.password ? u.href : '';
    } catch {return '';}
  }
  const shopNames = {'pingo-doce':'Pingo Doce',continente:'Continente',lidl:'Lidl',auchan:'Auchan',aldi:'ALDI',mercadona:'Mercadona',minipreco:'Minipreço',intermarche:'Intermarché','el-corte-ingles':'El Corte Inglés',froiz:'Froiz',celeiro:'Celeiro'};
  const shopCodes = {'pingo-doce':'PD',continente:'C',lidl:'L',auchan:'A',aldi:'AL',mercadona:'M',minipreco:'MP',intermarche:'I','el-corte-ingles':'EC',froiz:'F',celeiro:'Ce'};
  function shopName(o){return o.storeName || shopNames[o.store] || o.store || 'Loja';}
  function badge(id) {
    const known = Object.hasOwn(shopCodes,id);
    return '<span class="shop-mark shop-'+(known?id:'other')+'" aria-hidden="true">'+text(known?shopCodes[id]:String(id || '+').charAt(0).toUpperCase())+'</span>';
  }
  const unitText = o => Number.isFinite(o?.unitPrice) && o.unitPrice>0 && o.unit ? money(o.unitPrice)+'/'+text(o.unit) : '';
  const definedPrice = value => Number.isFinite(value)&&value>0;
  const isStale = o => !!(o.stale || o.expired || o.available===false || o.inStock===false);
  const cleanOffers = p => (Array.isArray(p?.offers)?p.offers:[]).filter(o=>o&&o.store&&definedPrice(o.price));
  const freshOffers = p => cleanOffers(p).filter(o=>!isStale(o)).sort((a,b)=>a.price-b.price);
  const oldOffers = p => cleanOffers(p).filter(isStale).sort((a,b)=>String(b.observedAt||'').localeCompare(String(a.observedAt||'')));
  const whyOld = o => o.expired || o.staleReason==='expired' ? 'Oferta terminada' : o.staleReason==='missing' ? 'Não confirmado na última recolha' : 'Preço desatualizado';
  const hasPrior = o => o && definedPrice(o.previousPrice);
  const delta = o => hasPrior(o) ? Math.round((o.price-o.previousPrice)*100)/100 : null;
  const depositText = o => (o?.depositRequired===true||o?.depositUnconfirmed===true) ? (definedPrice(o.deposit)?'+ '+money(o.deposit)+' de depósito reembolsável':'Depósito reembolsável por confirmar') : '';
  function trend(o) {
    const d=delta(o);
    if (isStale(o)||d===null||d===0) return '';
    return '<span class="trend '+(d<0?'lower':'higher')+'">'+icon(d<0?'down':'up')+
      '<span class="sr">'+(d<0?'Baixou ':'Subiu ')+'</span>'+money(Math.abs(d))+'</span>';
  }
  const key='precoavista.guardados.v1';
  function loadSaved() {
    try {const ids=JSON.parse(localStorage.getItem(key)||'[]');
      return new Set((Array.isArray(ids)?ids:[]).filter(x=>typeof x==='string' && x.length<180).slice(0,50));}
    catch{return new Set();}
  }
  const saved=loadSaved();
  const state={health:null,result:null,selected:new Set(),page:1,category:'',savedPreview:new Map(),detail:null,seq:0,detailSeq:0};
  const defaultScope=new Map([
    ['continente','Seleção do Continente Online. Os preços podem mudar de um dia para o outro.'],
    ['pingo-doce','Preços públicos sem código postal indicado. Confirma o valor na tua loja.'],
    ['lidl','Seleção do site Lidl para lojas físicas. Não inclui todo o sortido.'],
    ['auchan','Sem código postal indicado, a Auchan usa Amadora (2650-435).']
  ]);
  const storeInfo=id=>state.health?.stores.find(s=>s.id===id);
  const storeScope=s=>s.scope||storeInfo(s.store||s.id)?.scope||defaultScope.get(s.store||s.id)||'';
  const isRegional=o=>o.regionalOnly||storeInfo(o.store)?.regionalOnly;
  let timer=0,controller,notification=0;
  const showToast=(message)=>{
    const node=el('toast');clearTimeout(notification);node.textContent=message;
    node.classList.add('visible');
    notification=setTimeout(()=>{node.classList.remove('visible');node.textContent='';},2800);
  };
  async function request(url,signal,body) {
    const abort = new AbortController();
    const timeout=setTimeout(()=>abort.abort(),18000);
    const stop=()=>abort.abort();
    signal?.addEventListener('abort',stop,{once:true});
    try{
      const options={headers:{Accept:'application/json'},cache:'no-store',signal:abort.signal};
      if(body!==undefined){
        options.method='POST';
        options.headers['Content-Type']='application/json';
        options.body=JSON.stringify(body);
      }
      const response=await fetch(url,options);
      if(!response.ok)throw new Error('HTTP '+response.status);
      return await response.json();
    } finally {clearTimeout(timeout);signal?.removeEventListener('abort',stop);}
  }
  const get=(url,signal)=>request(url,signal);
  function saveButton(id,title) {
    const on=saved.has(id);
    return '<button type="button" class="save icon-button" data-save="'+text(id)+'" data-save-title="'+text(title)+'" aria-pressed="'+on+'" aria-label="'+
      (on?'Remover dos guardados: ':'Guardar: ')+text(title)+'">'+icon('heart')+'</button>';
  }
  function syncSaved() {
    el('saved-count').hidden=!saved.size;el('saved-count').textContent=String(saved.size);
    for(const n of document.querySelectorAll('[data-save]')){
      const on=saved.has(n.dataset.save);
      n.setAttribute('aria-pressed',String(on));
      n.setAttribute('aria-label',(on?'Remover dos guardados: ':'Guardar: ')+n.dataset.saveTitle);
    }
  }
  function focusSaved(index) {
    const buttons=el('saved-body').querySelectorAll('[data-save]');
    const next=buttons[Math.min(index,buttons.length-1)]||$('#saved-body [data-action="browse"]');
    if(!next)return;
    next.focus();
    if(next.getBoundingClientRect().top<$('#saved .dialog-head').getBoundingClientRect().bottom)
      next.scrollIntoView({block:'center'});
  }
  // When details are open over Guardados, restore focus only after they close.
  let pendingSavedFocus=-1;
  el('detail').addEventListener('close',()=>{
    if(el('detail').open||pendingSavedFocus<0)return;
    if(el('saved').open)focusSaved(pendingSavedFocus);
    pendingSavedFocus=-1;
  });
  function toggleSaved(id) {
    if(!saved.has(id)&&saved.size>=50){showToast('Podes guardar até 50 produtos. Remove um para continuar.');return;}
    const index=el('saved').open?[...saved].indexOf(id):-1;
    if(saved.has(id))saved.delete(id);else saved.add(id);
    let ok=true;try{localStorage.setItem(key,JSON.stringify([...saved]));}catch{ok=false;}
    showToast(ok?(saved.has(id)?'Produto guardado neste navegador.':'Produto removido dos guardados.'):'Alteração válida apenas nesta página.');
    syncSaved();
    if(el('saved').open){
      renderSaved();
      if(el('detail').open)pendingSavedFocus=saved.has(id)?[...saved].indexOf(id):index;
      else if(index>=0)focusSaved(index);
    }
  }
  function modal(node) {
    if(!node.open)node.showModal();
    node.scrollTop=0;
    document.documentElement.classList.add('modal-open');
  }
  document.querySelectorAll('dialog').forEach(node=>{
    node.addEventListener('close',()=>{document.documentElement.classList.toggle('modal-open',!!document.querySelector('dialog[open]'));});
    node.addEventListener('click',e=>{
      if(e.target!==node)return;
      const r=node.getBoundingClientRect();
      if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)node.close();
    });
  });


  // Neutral drawings represent categories, never a fake branded pack.
  const glyphs={
    milk:'<path fill="#f3fff9" d="M25 29 36 13h31l9 16v58H25Z"/><path fill="#9ccde3" d="M25 29h51v9H25zM36 13V9h31v4zM25 67c12-8 20 8 38 0v20H25z"/><path fill="#5a9bbe" d="M63 29 67 13l9 16v58H63ZM45 42c8 11 12 13 9 19-4 7-14 6-17 0-2-6 2-9 8-19Z"/>',
    fruit:'<path fill="#f18253" d="M46 35C15 16 6 50 22 72q14 21 29 12c18 9 35-10 37-30-1-20-20-29-35-20Z"/><path stroke="#794731" stroke-width="4" fill="none" d="M50 38q3-14-6-21"/><path fill="#528454" d="M52 29q3-23 27-16-2 17-27 16"/><path stroke="#ffbf90" stroke-width="6" fill="none" d="M26 50q1-8 9-9"/>',
    bottle:'<path fill="#50886a" d="M42 20v16C42 43 31 44 31 54v31q0 4 5 4h28q5 0 5-4V54c0-10-11-11-11-18V20Z"/><path fill="#e1b054" d="M41 11h18v13H41z"/><path fill="#f9edc9" d="M31 55h38v25H31z"/><path d="M47 73q-4-10 10-12-1 11-10 12" fill="#789c5d"/><path d="M36 52q1-5 5-6" fill="none" stroke="#bfd8a0" stroke-width="3"/>',
    water:'<path fill="#89c3d6" d="M42 20v13l-9 10-2 14 2 7-2 15 3 8h32l3-8-2-15 2-7-2-14-9-10V20Z"/><path fill="#326e9d" d="M40 11h20v12H40z"/><path fill="#d7eff3" d="M31 52h38v16H31z"/><path fill="#387da5" d="M50 53c7 9 6 12 0 12s-7-3 0-12"/><path d="M37 50q0-5 5-8" stroke="#d7eff3" stroke-width="4" fill="none"/>',
    beans:'<rect x="25" y="23" width="50" height="58" rx="5" fill="#b9c9b9"/><ellipse cx="50" cy="24" rx="25" ry="7" fill="#d9e3dd"/><ellipse cx="50" cy="24" rx="21" ry="4" fill="#9fae9e"/><rect x="25" y="31" width="50" height="43" fill="#dc704c"/><ellipse cx="50" cy="52" rx="16" ry="12" fill="#f8eab9"/><path fill="#ac503a" d="M55 45c-8-4-17 5-12 11 5 7 11 3 9-2-2-4 6-5 3-9"/><path fill="#9c5e33" opacity=".3" d="M65 31h10v43H65z"/>',
    bread:'<g transform="rotate(32 50 50)"><rect x="32" y="8" width="36" height="84" rx="18" fill="#e5a14f"/><path d="M39 32 59 21M39 51 59 40M39 71 59 60" fill="none" stroke="#ffe0a2" stroke-width="7"/><path d="M43 37 61 24M43 56 61 43M43 76 61 63" fill="none" stroke="#b97631" stroke-width="2.8"/></g>',
    pack:'<path fill="#efb25f" d="M26 17h48l-4 22 5 30-2 15H27l-2-15 5-30Z"/><path d="M28 22h44M28 79h44" fill="none" stroke="#ba7d3a" stroke-width="2"/><ellipse cx="50" cy="51" rx="17" ry="20" fill="#fff1cd"/><path stroke="#66894b" stroke-width="3" d="M50 38v25m-7-20 7 6 7-6m-14 9 7 6 7-6" fill="none"/>',
    coffee:'<path fill="#6c4a36" d="M25 15h49l-4 16 5 50H25l5-50Z"/><path fill="#e0b96c" d="M29 36h43l1 29H27ZM25 15h49v6H25z"/><ellipse cx="50" cy="50" rx="9" ry="13" transform="rotate(34 50 50)" fill="#6f4528"/><path d="M57 39c2 6-14 10-14 22" fill="none" stroke="#fff4cc" stroke-width="2.5"/>',
    bag:'<path fill="#5a997b" d="M19 30h62l5 52H14Z"/><path d="M33 36V24c0-15 34-15 34 0v12" fill="none" stroke="#295b43" stroke-width="6"/><path d="M34 52q16 22 32 0" fill="none" stroke="#e8f4b4" stroke-width="6"/>'
  };
  function drawing(p) {
    const q=(p.name+' '+(p.category||'')).toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
    const codes=[['milk',/leite|lacticinio|laticinio|natas|iogurte|vegetal|bebida de/],['water',/agua|bebida|sumo/],['coffee',/cafe|chocolate|cha /],['bottle',/azeite|vinho|oleo|vinagre|molho|cerveja|champ[oô]|garrafa/],['fruit',/maca|pera|laranja|fruta|limao|tomate/],['beans',/atum|conserva|feijao|grao de bico/],['bread',/pao|padaria|pastelaria/],['pack',/arroz|massa|cereal|farinha|a[cç]ucar|bolacha|despensa|sal /]];
    const k=codes.find(x=>x[1].test(q))?.[0]||'bag';
    return '<svg class="product-art" aria-hidden="true" viewBox="0 0 100 100" stroke-linecap="round" stroke-linejoin="round"><ellipse cx="50" cy="88" rx="33" ry="4.8" fill="#174735" opacity=".1"/>'+glyphs[k]+'</svg>';
  }
  function picture(p,lazy=true) {
    const src=safeLink(p.image);
    return '<span class="picture">'+drawing(p)+(src?'<img referrerpolicy="no-referrer" alt="" '+(lazy?'loading="lazy" ':'')+'decoding="async" src="'+text(src)+'">':'')+'</span>';
  }
  document.addEventListener('load',e=>{
    if(e.target instanceof HTMLImageElement && e.target.parentNode?.classList.contains('picture')){
      e.target.parentNode.classList.add('with-photo');
    }
  },true);
  document.addEventListener('error',e=>{
    if(e.target instanceof HTMLImageElement && e.target.parentNode?.classList.contains('picture'))e.target.remove();
  },true);

  function card(p) {
    const live=freshOffers(p),old=oldOffers(p),best=live[0]||old[0];
    const count=live.length;
    const desc=[p.brand,p.pack].filter(Boolean).map(text).join(' · ');
    const difference=count>=2?Math.round((live.at(-1).price-best.price)*100)/100:0;
    const savings=difference>0?'Diferença de '+money(difference):'';
    const oldOnly=count===0, crossed=hasPrior(best)&&!oldOnly&&delta(best)!==0;
    const status=oldOnly?'Último preço conhecido':count===1?(isRegional(best)?'Preço de referência regional':'1 loja com preço'):count+' lojas com preço';
    const below=oldOnly?(best?date(best.observedAt):''):(unitText(best)||'');
    return '<article class="product'+(oldOnly?' is-old':'')+'" data-id="'+text(p.id)+'">'+
      '<div class="product-top"><button class="photo-button" type="button" aria-label="Ver produto: '+text(p.name)+'" data-open="'+text(p.id)+'">'+picture(p)+icon('zoom')+'</button>'+
      saveButton(p.id,p.name)+(savings?'<span class="saving-pill">'+savings+'</span>':'')+'</div>'+
      '<div class="product-info"><p class="product-meta">'+(desc||text(p.category||'Produto'))+'</p>'+
      '<h3><button type="button" class="name-button" data-open="'+text(p.id)+'">'+text(p.name)+'</button></h3>'+
      '<p class="stock-state">'+(oldOnly?icon('clock'):'')+status+'</p>'+
      (best?'<div class="product-buy"><div><div class="price-line"><strong>'+money(best.price)+'</strong>'+trend(best)+
      (crossed?'<span class="last-value" title="Preço anterior na mesma loja">antes '+money(best.previousPrice)+'</span>':'')+'</div>'+
      '<p class="unit-line">'+below+'</p></div>'+(oldOnly?'':'<div class="card-basket" data-product="'+text(p.id)+'" data-title="'+text(p.name)+'">'+cardControl(p.id,p.name)+'</div>')+'</div>'+
      (depositText(best)?'<p class="unit-line">'+depositText(best)+'</p>':'')+'<div class="short-offers">'+
      (count?live:[best]).map((o,i)=>'<div class="short-offer'+(i===0&&!oldOnly?' best':'')+'">'+
      '<span>'+badge(o.store)+'<span>'+text(shopName(o))+(count>1&&isRegional(o)?'<small class="regional-label">Preço regional</small>':'')+'</span></span><b>'+(i>0&&delta(o)<0?'<span class="drop" title="Baixou '+money(-delta(o))+'">'+icon('down')+'<span class="sr">Baixou '+money(-delta(o))+', agora </span></span>':'')+money(o.price)+'</b></div>').join('')+
      '</div>':'<p class="stock-state">Sem registos válidos.</p>')+
      '<button class="history-button" type="button" data-open="'+text(p.id)+'" aria-label="Ver histórico de '+text(p.name)+'">'+
      icon('chart')+'Ver histórico'+icon('arrow')+'</button></div></article>';
  }
  function empty(iconName,title,copy,button,action){
    return '<div class="empty"><div class="empty-symbol">'+icon(iconName)+'</div><h3>'+text(title)+'</h3><p>'+
      text(copy)+'</p>'+(button?'<button type="button" class="outline" data-action="'+action+'">'+text(button)+'</button>':'')+'</div>';
  }
  // Only public storefronts and observed search forms. These are navigation
  // links, never offer records or automatic requests to a merchant.
  function storeSearch(q) {
    if (!q) return '';
    const destinations=[
      ['continente','https://www.continente.pt/pesquisa/','Pesquisar no Continente'],
      ['auchan','https://www.auchan.pt/pt/pesquisa','Pesquisar na Auchan'],
      ['pingo-doce','https://www.pingodoce.pt/home/','Abrir o Pingo Doce'],
      ['lidl','https://www.lidl.pt/','Abrir o Lidl']
    ];
    for(const shop of state.health?.stores||[]){
      const base=safeLink(shop.sourceUrl);
      if(base&&shop.count>0&&!shop.stale&&!destinations.some(([id])=>id===shop.id)){
        destinations.push([shop.id,base,'Abrir '+(shop.name||shop.id)]);
      }
    }
    const links=destinations.filter(([id])=>!state.selected.size||state.selected.has(id)).map(([id,base,label])=>{
      const url=new URL(base);
      if(id==='continente'||id==='auchan')url.searchParams.set('q',q);
      return '<a href="'+text(url.href)+'" rel="noopener noreferrer" target="_blank">'+badge(id)+text(label)+icon('out')+
        '<span class="sr"> (abre num novo separador)</span></a>';
    });
    return '<nav class="store-search" aria-label="Consultar nos sites oficiais" data-query="'+text(q)+'"'+(links.length?'':' hidden')+'>'+links.join('')+'</nav>';
  }
  function loadShell() {
    el('loading-status').textContent='A carregar resultados.';
    el('results').setAttribute('aria-busy','true');
    if(!state.result)el('results').innerHTML=Array.from({length:4},()=>'<div class="skeleton" aria-hidden="true"><div></div><i></i><i></i><i></i></div>').join('');
  }
  function busyEnd() {
    el('loading-status').textContent='';
    el('results').setAttribute('aria-busy','false');
  }
  function showStores() {
    const facets=state.result?.facets?.stores||[];
    const shops=new Map();
    const meta=state.health?.stores||[];
    for(const s of [...meta,...facets])if(s.id)shops.set(s.id,{...shops.get(s.id),...s});
    for(const id of state.selected)if(!shops.has(id))shops.set(id,{id,name:shopNames[id]||id,count:0,stale:true});
    const oldId=document.activeElement?.dataset?.store;
    const label='Todos';
    el('store-filter').innerHTML='<button type="button" class="chip" data-store="" aria-pressed="'+(!state.selected.size)+'">'+icon('grid')+label+'</button>'+
      [...shops.values()].map(s=>{
        const found=storeInfo(s.id),n=found?.count;
        const historical=found?.stale&&found.updatedAt;
        const unavailable=found?(found.stale||!n):s.stale;
        const hint=unavailable?(historical?'Só há preços antigos':'Sem preços disponíveis'):storeScope(s);
        return '<button class="chip'+(unavailable?' unavailable':'')+'" type="button" data-store="'+text(s.id)+'" aria-pressed="'+state.selected.has(s.id)+'"'+
          (hint?' title="'+text(hint)+'"':'')+'>'+badge(s.id)+'<span>'+text(s.name||s.id)+'</span>'+
          (unavailable?'<span class="store-unavailable">'+(historical?'Antigos':'Sem dados')+'</span>':'')+'</button>';
      }).join('');
    if(oldId!==undefined)Array.from(el('store-filter').children).find(n=>n.dataset.store===oldId)?.focus({preventScroll:true});
    const selected=meta.filter(s=>state.selected.has(s.id));
    const regional=selected.filter(s=>s.regionalOnly).map(s=>s.name||s.id);
    const scope=state.selected.size===1&&selected.length?storeScope(selected[0]):'';
    const area=el('store-scope');
    const reference=regional.length?(scope?'':regional.join(', ')+': ')+'Preços regionais apenas para consulta no carrinho.':'';
    area.textContent=[scope,reference].filter(Boolean).join(' ');
    area.hidden=!area.textContent;
  }


  function readParams(){
    const p=new URLSearchParams(location.search);
    el('search-input').value=(p.get('q')||'').slice(0,160);
    state.selected=new Set([...p.getAll('store'),...p.getAll('stores')].flatMap(x=>x.split(',')).map(x=>x.trim()).filter(x=>/^[a-z0-9_%.-]{1,60}$/i.test(x)).slice(0,30));
    state.category=(p.get('category')||'').slice(0,100);
    state.page=Math.max(1,Math.min(1e6,parseInt(p.get('page'),10)||1));
    el('comparable').checked=p.get('comparable')==='1';
    el('promo').checked=p.get('promo')==='1';
    el('sort').value=p.get('sort')||'relevance';
    if(!el('sort').value)el('sort').value='relevance';
    el('clear-search').hidden=!el('search-input').value;
  }
  function params() {
    const p=new URLSearchParams();
    const q=el('search-input').value.trim();
    if(q)p.set('q',q);
    if(state.selected.size)p.set('stores',[...state.selected].join(','));
    if(state.category)p.set('category',state.category);
    if(el('comparable').checked)p.set('comparable','1');
    if(el('promo').checked)p.set('promo','1');
    if(el('sort').value!=='relevance')p.set('sort',el('sort').value);
    if(state.page>1)p.set('page',String(state.page));
    return p;
  }
  function updateURL(replace) {
    const q=params().toString();
    updateProjectLinks(q);
    const url=location.pathname+(q?'?'+q:'');
    if (location.pathname+location.search!==url)history[replace?'replaceState':'pushState'](null,'',url);
  }
  function reset({preserveQuery=false}={}){
    const q=preserveQuery?el('search-input').value:'';
    el('search-form').reset();
    el('search-input').value=q;el('clear-search').hidden=!q;
    state.selected.clear();state.category='';state.page=1;
    el('sort').value='relevance';el('comparable').checked=false;el('promo').checked=false;
    search({scroll:preserveQuery});if(!preserveQuery)focusSearch();
  }
  function pagination(data) {
    const n=el('pagination'),p=data.page,pages=data.pages;
    n.hidden=pages<2;
    if(n.hidden) {n.replaceChildren();return;}
    const link=(i,body,label,cls='')=>'<button type="button" class="'+cls+'" data-page="'+i+'"'+
      (i===p?' aria-current="page"':'')+(i<1||i>pages?' disabled':'')+' aria-label="'+label+'">'+body+'</button>';
    let html=link(p-1,icon('back'),'Página anterior');
    let prior=0;
    for(const i of [...new Set([1,p-1,p,p+1,pages])].filter(x=>x>0&&x<=pages).sort((a,b)=>a-b)){
      if(prior&&i>prior+1)html+='<span aria-hidden="true">…</span>';
      html+=link(i,i,'Página '+i);prior=i;
    }
    n.innerHTML=html+link(p+1,icon('arrow'),'Página seguinte');
  }
  function updateProjectLinks(query){
    // Keep catalogue context local and independent from the search response.
    const fragment=query?'#'+query:'';
    el('suggest-search').href='/suggest.html'+fragment;
    $('.support-link').href='/support.html'+fragment;
  }
  function updateResults(data) {
    const q=el('search-input').value.trim(),filtered=!!(state.selected.size||state.category||el('comparable').checked||el('promo').checked);
    const any=!!q||filtered;
    el('reset-filters').hidden=!any&&el('sort').value==='relevance';
    const correction=q && typeof data.correction==='string' && data.correction!==q ? data.correction : '';
    el('catalog-title').textContent=q?'Resultados para “'+(correction||q)+'”':any?'Resultados':'Catálogo';
    el('search-hint').hidden=!correction;
    el('search-hint').textContent=correction?'Não encontrámos “'+q+'”. A mostrar resultados para “'+correction+'”.':'';
    el('result-count').textContent=fmt(data.total)+(data.total===1?' produto':' produtos');
    const cats=data.facets?.categories||[];
    el('category').innerHTML='<option value="">Todas as categorias</option>'+cats.map(c=>{
      const count=state.selected.size&&Number.isInteger(c.count)?' ('+fmt(c.count)+')':'';
      return '<option value="'+text(c.id)+'">'+text(c.name)+count+'</option>';
    }).join('');
    if(state.category&& !cats.some(c=>c.id===state.category)){
      el('category').append(new Option(state.category,state.category));
    }
    el('category').value=state.category;
    showStores();
    if (data.items.length){
      const notice=q&&data.currentTotal===0?'<div class="history-notice"><strong>Sem preços atuais nesta pesquisa</strong>'+
        '<p>Os valores abaixo são de recolhas anteriores. Não entram no cálculo do carrinho.</p>'+storeSearch(correction||q)+'</div>':'';
      el('results').innerHTML=notice+data.items.map(card).join('');
    }else if(!any){
      el('results').innerHTML=empty('clock','Ainda não há preços confirmados','O catálogo aparece depois da primeira recolha com preços válidos. Consulta as fontes para ver o estado de cada loja.','Tentar novamente','retry');
    }else{
      const noStore=state.selected.size&&state.health?.stores?.filter(s=>state.selected.has(s.id)&&(s.count>0||s.updatedAt)).length===0;
      const noCommon=el('comparable').checked&&state.selected.size===1;
      const reason=noStore?'Ainda não há preços para a loja selecionada. Escolhe outra ou vê o estado das fontes.':
        noCommon?'Seleciona pelo menos duas lojas ou desmarca “Em duas ou mais lojas”.':
        filtered?'Nenhum artigo corresponde a estes filtros.':'Experimenta pesquisar só pela marca ou sem o tamanho da embalagem.';
      el('results').innerHTML=q&&filtered ? empty('search','Sem resultados',reason,'Pesquisar sem filtros','widen'):
        empty('search','Sem resultados',reason,'Limpar pesquisa e filtros','reset');
      $('.empty',el('results')).insertAdjacentHTML('beforeend','<p>O catálogo é parcial. Se o produto estiver em falta, usa «Sugerir produto» no topo da página.</p>'+
        '<button type="button" class="text-button browse-sources" data-action="sources">Ver fontes oficiais '+icon('arrow')+'</button>'+storeSearch(q));
    }
    pagination(data);
  }
  async function search({resetPage=true,replace=false,scroll=false}={}) {
    clearTimeout(timer);
    if(resetPage)state.page=1;
    controller?.abort();
    controller=new AbortController();
    const seq=++state.seq;
    loadShell();updateURL(replace);
    const p=params();p.set('limit','24');
    try{
      const data=await get('/api/search?'+p,controller.signal);
      if(seq!==state.seq)return;
      if(!Array.isArray(data?.items)||!Number.isInteger(data.total))throw new Error('Catálogo inválido');
      state.result=data;state.page=data.page||1;
      updateURL(true);
      updateResults(data);
      if(scroll){el('catalog-title').focus({preventScroll:true});el('catalog').scrollIntoView({block:'start'});}
    }catch{
      if(seq!==state.seq)return;
      state.result=null;
      el('result-count').textContent='';el('pagination').hidden=true;el('search-hint').hidden=true;
      el('results').innerHTML=empty('reload','Não foi possível carregar os preços','Confirma que o servidor está ligado e tenta novamente. Os dados guardados não foram apagados.','Tentar novamente','retry');
    }finally{if(seq===state.seq)busyEnd();}
  }

  function refreshNotice(h,withDate=false){
    const r=h?.refresh;
    const where=withDate&&(r?.finishedAt||r?.startedAt)?' ('+date(r.finishedAt||r.startedAt,true)+')':'';
    const retained=h?.updatedAt?' Mostramos os últimos preços registados.':'';
    if(['error','failed'].includes(r?.status))return 'A última recolha falhou'+where+'.'+retained;
    if(r?.status==='partial'||h?.stores?.some(s=>s.status==='partial'))return 'A última recolha foi parcial'+where+'.'+retained;
    if(r?.status==='running')return 'Recolha em curso'+where+'.';
    return '';
  }
  async function health() {
    const status=el('updated'),note=el('source-alert');
    try{
      const h=await get('/api/health');
      if(!h||!Array.isArray(h.stores))throw new Error('Estado inválido');
      state.health=h;
      const live=h.stores.filter(x=>!x.stale&&x.count>0),unavailable=h.stores.filter(x=>x.stale||!x.count);
      const sourceDate=h.updatedAt || live.map(s=>s.updatedAt).filter(Boolean).sort().at(-1);
      const message=(sourceDate?'Última recolha: '+date(sourceDate,true):'A aguardar a primeira recolha')+(live.length?' · '+live.length+(live.length===1?' loja':' lojas'):'');
      status.innerHTML=icon('clock')+'<span>'+text(message)+'</span>';
      const notice=refreshNotice(h);
      if(notice||unavailable.length){
        note.hidden=false;
        const names=unavailable.map(x=>x.name||x.id);
        const info=[notice,unavailable.length?(live.length ? (names.length>3?names.length+' lojas':names.join(', '))+': sem preços atuais.' : 'Nenhuma loja tem preços atuais.'):''].filter(Boolean).join(' ');
        note.innerHTML=icon('info')+'<span>'+text(info)+'</span> <button type="button" class="text-button" data-action="sources">Ver fontes</button>';
      }else{note.hidden=true;note.replaceChildren();}
      showStores();
      // The search can finish before the source metadata. Refresh the links
      // in place, not the product grid, when the last response arrives.
      const nav=$('.store-search',el('results'));
      if(nav&&!nav.contains(document.activeElement))nav.outerHTML=storeSearch(nav.dataset.query);
    }catch{
      state.health=null;status.innerHTML=icon('info')+'<span>Estado das fontes indisponível</span>';
      note.hidden=true;
    }
    if(el('data-info').open)renderSources();
  }
  function renderSources() {
    const h=state.health;
    const stores=h?.stores||[];
    const storeStatus=s=>h?.refresh?.stores?.find?.(x=>x.store===s.id||x.id===s.id)?.status||s.status;
    const failed=s=>['error','failed'].includes(storeStatus(s))||['error','failed'].includes(h?.refresh?.status);
    const status=s=>s.stale&&s.updatedAt?'Preços antigos':failed(s)?'Recolha falhada':storeStatus(s)==='partial'?'Recolha parcial':s.count>0?'Com preços atuais':'Sem preços';
    const when=h?.nextUpdate&&new Date(h.nextUpdate).getTime()>Date.now()?'Próxima recolha prevista: '+date(h.nextUpdate,true)+' (Lisboa).':'Recolha prevista de manhã, à hora de Lisboa.';
    const rows=stores.map(s=>{
      const href=safeLink(s.sourceUrl);
      const scope=storeScope(s);
      return '<div class="source-row"><div><strong>'+badge(s.id)+text(s.name||s.id)+'</strong><p>'+
        (s.count>0?fmt(s.count)+(s.count===1?' preço':' preços')+' · '+date(s.updatedAt,true):s.updatedAt?'Último registo: '+date(s.updatedAt,true):'Sem recolha confirmada')+'</p>'+(scope?'<p>'+text(scope)+'</p>':'')+
        (s.regionalOnly?'<p class="regional-label">Referência regional · fora da classificação do carrinho</p>':'')+'</div>'+
        '<div class="source-status"><span class="tag '+(s.count>0&&!s.stale&&!failed(s)&&storeStatus(s)!=='partial'?'good':'muted')+'">'+status(s)+'</span>'+
        (href?'<a target="_blank" rel="noopener noreferrer" href="'+text(href)+'">Ver fonte<span class="sr">: '+text(s.name||s.id)+' (abre num novo separador)</span> '+icon('out')+'</a>':'')+'</div></div>';
    }).join('');
    el('data-body').innerHTML='<p class="lead">'+text(when)+'</p>'+
      (refreshNotice(h,true)?'<p class="source-note">'+text(refreshNotice(h,true))+'</p>':'')+
      '<p class="small">A recolha automática depende da ligação à internet e do computador que a executa.</p>'+
      (rows?'<div class="source-rows">'+rows+'</div>':empty('reload','Fontes indisponíveis','Tenta consultar o servidor novamente.','Tentar novamente','health'))+
      '<h3>Como comparamos</h3><ul class="bullets"><li>Comparamos produtos equivalentes, incluindo o formato da embalagem. Usa o preço por quilo, litro ou unidade para avaliar tamanhos diferentes.</li>'+
      '<li>A diferença é a distância entre o preço mais alto e o mais baixo entre as lojas com preços atuais nos resultados.</li>'+
      '<li>“Baixou de preço” assinala uma descida face ao registo anterior de uma loja, não uma promoção garantida.</li>'+
      '<li>Os filtros só afetam a pesquisa. No carrinho, os preços marcados como regionais são apenas para consulta. Não entram na escolha da loja mais barata nem na combinação de lojas.</li>'+
      '<li>Só classificamos totais completos. Os depósitos reembolsáveis entram no total a pagar quando conhecidos. Se o valor em falta puder alterar a classificação, não indicamos um vencedor.</li>'+
      '<li>Guardar e adicionar ao carrinho não reserva produtos nem faz encomendas. As listas ficam neste navegador.</li>'+
      '<li>Os valores antigos e as ofertas terminadas ficam disponíveis para consulta, mas não entram no cálculo do melhor preço.</li></ul>'+
      '<p class="small">A recolha não cobre todos os produtos de cada loja. As ligações abrem os sites dos supermercados, onde podes confirmar preço, stock e entrega para o teu código postal.</p>';
  }
  function showSources(){renderSources();modal(el('data-info'));health();}
  function savedCard(id,p){
    if(!p)return '<div class="saved-row"><div><strong>Produto indisponível</strong><p>Não foi possível atualizar este produto.</p></div>'+saveButton(id,'Produto indisponível')+'</div>';
    const best=freshOffers(p)[0];
    return '<div class="saved-row"><button type="button" data-open="'+text(p.id)+'" aria-label="Ver produto: '+text(p.name)+'">'+picture(p)+'</button><div><button type="button" class="name-button" data-open="'+text(p.id)+'">'+text(p.name)+'</button>'+
      '<p>'+[p.brand,p.pack].filter(Boolean).map(text).join(' · ')+'</p><p><strong>'+(best?money(best.price)+'</strong> · '+text(shopName(best))+(isRegional(best)?' · Preço regional':''):'Sem preço atual</strong>')+'</p></div>'+saveButton(id,p.name)+'</div>';
  }
  function renderSaved() {
    el('saved-body').innerHTML=!saved.size?empty('heart','Ainda não guardaste produtos','Toca no coração de um produto para o encontrares aqui. Os guardados ficam neste navegador.','Ver produtos','browse'):
      '<p class="small">Só neste navegador. Os preços refletem as últimas recolhas disponíveis.</p><div class="saved-list">'+[...saved].map(id=>savedCard(id,state.savedPreview.get(id))).join('')+'</div>';
  }
  async function showSaved() {
    modal(el('saved'));
    if(!saved.size){renderSaved();return;}
    el('saved-body').innerHTML='<p class="small">A atualizar os guardados…</p>';
    try{
      const ids=[...saved];
      const groups=[];
      for(let i=0;i<ids.length;i+=5)groups.push(ids.slice(i,i+5));
      const data=await Promise.all(groups.map(part=>get('/api/search?'+new URLSearchParams({ids:part.join(','),limit:'50'}))));
      state.savedPreview=new Map(data.flatMap(d=>d.items).map(p=>[p.id,p]));
      renderSaved();
    }catch{
      el('saved-body').innerHTML=empty('reload','Não foi possível carregar os guardados','Os teus produtos continuam guardados neste navegador.','Tentar novamente','saved');
    }
  }


  function renderDetail(product) {
    el('detail-body').innerHTML=window.renderProductDetail(product,{
      text,icon,money,fmt,date,badge,shopName,picture,safeLink,saveButton,unitText,
      trend,depositText,whyOld,isStale,cleanOffers,storeScope,isRegional,selected:state.selected
    });
  }

  // The cart stores only the requested packs. The server re-prices each request.
  const basketKey='precoavista.carrinho.v1';
  const basket=el('basket'), body=el('basket-body');
  const cartID=id=>typeof id==='string' && /^[a-zA-Z0-9][a-zA-Z0-9_-]{0,127}$/.test(id);
  const euros=cents=>Number.isSafeInteger(cents)?money(cents/100):'—';
  const productLabel=item=>[item.name,item.brand&&!item.name.toLowerCase().includes(item.brand.toLowerCase())?item.brand:'',item.pack].filter(Boolean).map(text).join(' · ');
  function readBasket(){
    const items=new Map();
    try{
      const data=JSON.parse(localStorage.getItem(basketKey)||'[]');
      if(Array.isArray(data))for(const item of data){
        if(items.size===100)break;
        if(cartID(item?.id)&&Number.isInteger(item.quantity)&&item.quantity>0&&item.quantity<=99)
          items.set(item.id,item.quantity);
      }
    }catch{/* Storage may be disabled; keep using this tab. */}
    return items;
  }
  let cart=readBasket(), cartPersistent=true, basketRequest;
  const cartLines=()=>Array.from(cart,([id,quantity])=>({id,quantity}));
  const packCount=()=>Array.from(cart.values()).reduce((a,b)=>a+b,0);
  function stepper(id,title,n,compact=false){
    const name=text(title),ref=text(id);
    return '<div class="stepper" role="group" aria-label="Quantidade de '+name+'">'+
      '<button type="button" '+(compact?'data-subtract':'data-decrease')+'="'+ref+'" aria-label="'+
      (compact&&n===1?'Remover do carrinho: ':'Diminuir quantidade de ')+name+'"'+(!compact&&n<=1?' disabled':'')+'>'+
      icon(compact&&n===1?'trash':'minus')+'</button>'+
      '<span class="quantity">'+n+'</span>'+
      '<button type="button" '+(compact?'data-add':'data-increase')+'="'+ref+'" aria-label="Aumentar quantidade de '+name+'"'+
      (n>=99?' disabled':'')+'>'+icon('plus')+'</button></div>';
  }
  function cardControl(id,title){
    const n=cart.get(id);
    if(n)return stepper(id,title,n,true);
    return '<button class="add-item" type="button" data-add="'+text(id)+'" aria-label="Adicionar ao carrinho: '+text(title)+'">'+
      icon('plus')+'Adicionar</button>';
  }
  function syncCart(){
    const n=packCount(),count=fmt(n)+(n===1?' unidade':' unidades');
    el('cart-count').textContent=String(n);
    el('cart').setAttribute('aria-label','Carrinho '+count);
    el('basket-count').textContent=n?count:'';
    for(const slot of document.querySelectorAll('.card-basket')){
      const {product,title}=slot.dataset, prev=slot.querySelector('.quantity');
      if(Number(prev?.textContent||0)===(cart.get(product)||0))continue;
      const active=slot.contains(document.activeElement);
      const subtract=active && document.activeElement.hasAttribute('data-subtract');
      slot.innerHTML=cardControl(product,title);
      if(active)($(subtract?'[data-subtract]':'[data-add]:not(:disabled)',slot)||$('button',slot))?.focus({preventScroll:true});
    }
  }
  function cartNotice(message,success=false){
    if(el('detail').open){
      const note=$('[data-cart-feedback]',el('detail'));
      const view=$('[data-view-basket]',el('detail'));
      if(note){note.hidden=false;note.textContent=message;}
      if(view&&success)view.hidden=false;
    }else if(!basket.open)showToast(message);
    else el('basket-status').textContent=message;
  }
  function saveCart(message){
    try{localStorage.setItem(basketKey,JSON.stringify(cartLines()));cartPersistent=true;}
    catch{cartPersistent=false;}
    syncCart();
    cartNotice(cartPersistent?message:message+' Alteração válida apenas nesta página.',true);
    if(basket.open)refreshBasket();
  }
  function changeQuantity(id,change){
    if(!cartID(id)||!Number.isInteger(change)||!change)return;
    const before=cart.get(id)||0,after=before+change;
    if(after<0)return;
    if(!before&&cart.size>=100){cartNotice('Podes comparar até 100 produtos diferentes. Retira um para continuar.');return;}
    if(after>99){cartNotice('Máximo de 99 unidades por produto. Já tens '+before+' no carrinho.');return;}
    if(after)cart.set(id,after);else cart.delete(id);
    saveCart(!after?'Produto removido do carrinho.':(after===1?'1 unidade':after+' unidades')+' deste produto no carrinho.');
  }
  function depositSummary(row){
    if(row.depositCents===0)return '';
    const known=row.depositCents??row.knownDepositCents;
    return '<p class="deposit-note">'+euros(row.subtotalCents)+' em produtos'+
      (known>0?' + '+euros(known)+' de depósito reembolsável':'')+
      (row.depositCents==null?' · Depósito por confirmar':'')+'</p>';
  }
  function basketLine(item){
    const {name,brand,pack,quantity:n,unavailable}=item;
    const id=text(item.id), label=productLabel(item), meta=[brand,pack].filter(Boolean).map(text).join(' · ');
    const title=unavailable?'<strong>'+text(name)+'</strong>':
      '<button type="button" class="name-button" data-open="'+id+'" aria-label="Ver produto: '+label+'">'+text(name)+'</button>';
    return '<li class="basket-line" data-id="'+id+'">'+picture(item)+
      '<div class="basket-product">'+title+(meta?'<p>'+meta+'</p>':'')+
      (unavailable?'<p class="pending-label">Sem preço atual</p>':'<p>'+(item.referenceOnly?'Referência regional: ':'Desde ')+euros(item.subtotalCents)+ (n>1?' ('+n+' × '+euros(item.minPriceCents)+')':'')+'</p>')+
      '</div><div class="line-tools">'+stepper(item.id,name,n)+
      '<button type="button" class="icon-button remove-item" data-remove="'+id+'" aria-label="Remover '+label+' do carrinho">'+icon('trash')+'</button></div></li>';
  }
  function storeLines(row){
    return row.lines.map(line=>{
      const href=safeLink(line.url), name=productLabel(line);
      const product=href?'<a rel="noopener noreferrer" target="_blank" href="'+text(href)+'">'+name+icon('out')+'</a>':name;
      return '<div class="basket-quote"><div>'+product+
        '<p>'+line.quantity+' × '+euros(line.priceCents)+(line.depositCents==null?' · Depósito por confirmar':
          line.depositCents>0?' + '+euros(line.depositCents)+' de depósito':'')+'</p></div>'+
        '<strong>'+euros(line.totalCents??line.subtotalCents)+'</strong></div>';
    }).join('');
  }
  const shopLabel=row=>'<strong class="shop-label">'+badge(row.store)+text(shopName(row))+'</strong>';
  function storeCard(row,items,won){
    const missing=row.missing.map(id=>productLabel(items.get(id))).join('; ');
    const scope=storeScope(row);
    const status=!row.complete?'Incompleto · '+row.lines.length+' de '+items.size+(items.size===1?' produto':' produtos'):
      row.totalCents==null?'Depósito por confirmar':won?'Melhor total':'Completo';
    const value=row.complete&&row.totalCents!=null?euros(row.totalCents):'';
    const cost=row.lines.length&&!value?'<p class="partial-cost">Subtotal dos produtos com preço: '+euros(row.subtotalCents)+'</p>':'';
    return '<details class="store-basket'+(won?' won':'')+'" data-shop="'+text(row.store)+'">'+
      '<summary><span class="store-name">'+shopLabel(row)+'<span>'+status+'</span>'+
      (row.reference?'<span class="regional-label">Referência regional</span>':'')+'</span>'+
      (value?'<b>'+value+'</b>':'')+icon('chevron-down')+'</summary>'+
      '<div class="shop-breakdown">'+(scope?'<p class="cart-fine">'+text(scope)+'</p>':'')+
      (missing?'<p class="missing">'+(row.missing.length===1?'Falta preço para: ':'Faltam preços para: ')+missing+'</p>':'')+
      storeLines(row)+cost+depositSummary(row)+'</div></details>';
  }
  function recommendations(data){
    const {stores,best,winners,mix,uncertain,unavailable}=data;
    const names=stores.filter(x=>winners.includes(x.store)).map(x=>text(shopName(x))).join(' · ');
    const count=stores.filter(x=>x.complete&&!x.reference).length;
    const reference=stores.some(x=>x.reference&&x.lines.length);
    const regional=data.items.filter(x=>x.referenceOnly).length;
    const missing=unavailable.length>regional;
    const onlyRegional=regional===data.items.length;
    const qualifier=count===1?(reference?'Único total comparável':'Única loja com todos os preços'):winners.length>1?'Empate no melhor total':'Mais barato numa só loja';
    const issue=uncertain?'Há depósitos por confirmar':onlyRegional?'Só há preços regionais':regional?
      (missing?'Há preços em falta e referências regionais':'Só há preço regional para '+regional+(regional===1?' produto':' produtos')):
      missing?'Faltam preços atuais':reference?'Nenhuma loja comparável tem todos os preços':'Nenhuma loja tem todos os preços';
    const next=uncertain?'O depósito pode mudar o total. Não é possível indicar a loja mais barata.':
      onlyRegional?'Consulta os valores nas lojas abaixo e confirma a disponibilidade para a tua zona.':
      regional?'Consulta os valores em «Todas as lojas». Para comparar os restantes produtos, retira os que só têm referência regional'+(missing?' ou não têm preço atual':'')+'.':
      missing?'Retira os produtos sem preço atual para comparar o restante carrinho.':'Podes completar o carrinho em várias lojas.';
    let html=best?
      '<div class="basket-best" id="basket-best"><p class="rec-label">'+icon('check')+qualifier+'</p>'+
      '<div class="rec-main"><strong>'+names+'</strong><b>'+euros(best.totalCents)+'</b></div>'+depositSummary(best)+'</div>':
      '<div class="basket-notice">'+icon('info')+'<div><strong>'+
      issue+'</strong><p>'+next+'</p></div></div>';
    // A one-stop split with no savings would repeat the exact same total.
    if(mix&&mix.groups.length>1&&(mix.uncertain||!best||mix.savingsCents>0)){
      const provisional=mix.totalCents==null;
      const shops=mix.groups.map(x=>text(shopName(x))).join(' + ');
      html+='<div id="basket-mix" class="basket-mix"><p class="rec-label">'+
        (provisional?'Combinação a confirmar':'Melhor combinação')+' · '+mix.groups.length+' lojas</p>'+
        '<div class="rec-main"><strong>'+shops+'</strong>'+(provisional?'':'<b>'+euros(mix.totalCents)+'</b>')+'</div>'+
        depositSummary(mix)+(mix.savingsCents>0?'<p class="mix-save">Poupas '+euros(mix.savingsCents)+' em relação à loja mais barata.</p>':'')+
        '<details class="mix-lines" data-shop="mix"><summary>O que comprar em cada loja '+icon('chevron-down')+'</summary>'+
        mix.groups.map(g=>'<div class="mix-store"><div>'+shopLabel(g)+(g.totalCents==null?'':'<b>'+euros(g.totalCents)+'</b>')+'</div>'+
          storeLines(g)+depositSummary(g)+'</div>').join('')+'</details></div>';
    }
    if(data.items.some(x=>x.weightReference || /·\s*ao peso$/i.test(x.name)))html+='<p class="weight-note">Produtos ao peso: referência de 1 kg por unidade; o total depende do peso real.</p>';
    if(reference)html+='<p class="cart-fine">Os preços regionais são só para consulta. Não entram na escolha da loja mais barata nem na combinação de lojas.</p>';
    return html+'<p class="cart-fine">Sem deslocações nem portes. Confirma o preço, o stock e a entrega para o teu código postal na loja.</p>'+
      '<button class="text-button jump-stores" type="button" data-action="jump-stores">Comparar todas as lojas '+icon('chevron-down')+'</button>';
  }
  function renderBasket(data,previousControl){
    const items=new Map(data.items.map(item=>[item.id,item]));
    const lines=data.items.map(basketLine).join('');
    // Keep the API ranking, but don't bury a regional quote below empty stores.
    const rows=[...data.stores.filter(row=>row.lines.length),...data.stores.filter(row=>!row.lines.length)];
    const stores=rows.map(row=>storeCard(row,items,data.winners.includes(row.store))).join('');
    const expanded=new Set(Array.from(body.querySelectorAll('details[open]'),node=>node.dataset.shop));
    const active=document.activeElement===document.body?previousControl:document.activeElement;
    const focused=active?.closest('.basket-line');
    const index=focused?[...body.querySelectorAll('.basket-line')].indexOf(focused):-1;
    const key=focused&&['increase','decrease','remove','open'].find(k=>active.dataset[k]);
    const oldFocus=active?.closest('details')?.dataset.shop;
    const previous=el('basket').scrollTop;
    body.innerHTML='<div class="basket-grid">'+
      '<section class="basket-rec" aria-label="Onde comprar">'+recommendations(data)+'</section>'+
      '<section class="basket-items" aria-labelledby="items-title"><div class="basket-heading"><h3 id="items-title">Produtos ('+items.size+')</h3>'+
      (items.size>1?'<button class="text-button" type="button" data-action="clear-basket">Esvaziar</button>':'')+'</div>'+
      '<div class="clear-cart" hidden><span>Retirar todos os produtos?</span><button type="button" data-action="confirm-clear">Sim, esvaziar</button>'+
      '<button type="button" data-action="cancel-clear">Cancelar</button></div>'+
      '<ul class="basket-list">'+lines+'</ul><button class="outline" type="button" data-close>'+icon('plus')+'Adicionar mais produtos</button>'+
      '<p class="cart-fine">'+(cartPersistent?'Carrinho guardado neste navegador.':'Não foi possível guardar. O carrinho só fica disponível nesta página.')+'</p></section>'+
      '<section class="basket-stores" aria-labelledby="stores-title"><h3 id="stores-title" tabindex="-1">Todas as lojas</h3>'+
      '<p class="cart-fine">Só comparamos totais completos. Abre uma loja para ver os preços, as ligações aos produtos e o que falta.</p>'+stores+'</section></div>';
    for(const node of body.querySelectorAll('details')){
      node.open=expanded.has(node.dataset.shop);
      if(node.dataset.shop===oldFocus)$('summary',node).focus({preventScroll:true});
    }
    if(focused){
      const rows=body.querySelectorAll('.basket-line');
      const target=rows[Math.min(rows.length-1,Math.max(0,index))];
      if(target)($('[data-'+key+']:not(:disabled)',target)||$('.stepper button:not(:disabled)',target))?.focus({preventScroll:true});
    }
    basket.scrollTop=previous;
    el('basket-status').textContent=el('basket-count').textContent+'. '+
      (data.best?shopName(data.best)+': '+euros(data.best.totalCents):$('.basket-notice strong',body).textContent)+
      ($('#basket-mix',body)&&data.mix?.totalCents!=null?'. Em várias lojas: '+euros(data.mix.totalCents):'');
  }
  async function refreshBasket(){
    basketRequest?.abort();
    basketRequest=null;
    if(!cart.size){
      body.setAttribute('aria-busy','false');
      body.innerHTML=empty('cart','O carrinho está vazio','Adiciona os produtos que queres comparar. Mostramos o total por loja e se compensa dividir as compras.','Explorar produtos','cart-browse');
      el('basket-status').textContent='O carrinho está vazio.';
      basket.scrollTop=0;
      if(!basket.contains(document.activeElement))$('[data-action="cart-browse"]',body).focus({preventScroll:true});
      return;
    }
    const current=basketRequest=new AbortController(),previousControl=document.activeElement;
    body.setAttribute('aria-busy','true');
    el('basket-status').textContent='A calcular o total por loja.';
    if(!$('.basket-grid',body))body.innerHTML='<p class="small">A comparar o carrinho em todas as lojas…</p>';
    else for(const row of body.querySelectorAll('.basket-line')){
      const n=cart.get(row.dataset.id);
      row.hidden=!n;
      if(!n)continue;
      $('.quantity',row).textContent=n;
      $('[data-increase]',row).disabled=n>=99;
      $('[data-decrease]',row).disabled=n<=1;
    }
    try{
      const data=await request('/api/basket',current.signal,{items:cartLines()});
      if(current!==basketRequest||!basket.open)return;
      if(data?.quantity!==packCount()||data?.items?.length!==cart.size||!Array.isArray(data.stores))throw new Error('Carrinho inválido');
      renderBasket(data,previousControl);
    }catch{
      if(current!==basketRequest||!basket.open)return;
      body.innerHTML=empty('reload','Não foi possível comparar o carrinho','Os produtos continuam no carrinho. Confirma a ligação e tenta novamente.','Tentar novamente','retry-basket');
      el('basket-status').textContent='Não foi possível comparar o carrinho.';
    }finally{
      if(current===basketRequest)body.setAttribute('aria-busy','false');
    }
  }
  function showBasket(){
    for(const id of ['detail','saved'])if(el(id).open)el(id).close();
    if(!basket.open)body.replaceChildren();
    modal(basket);refreshBasket();
  }
  basket.addEventListener('close',()=>{
    if(!basket.open){basketRequest?.abort();basketRequest=null;}
  });
  // An update can replace the opener while the product dialog is on top.
  el('detail').addEventListener('close',()=>{
    if(basket.open&&!el('detail').open&&!basket.contains(document.activeElement)){
      const opener=[...body.querySelectorAll('[data-open]')].find(x=>x.dataset.open===state.detail?.id);
      (opener||$('[data-close]',basket)).focus({preventScroll:true});
    }
  });
  async function showDetail(id,jumpHistory=false) {
    const seq=++state.detailSeq;
    state.detail=null;
    el('detail-body').innerHTML='<h2 id="detail-title">A consultar preços…</h2>';
    modal(el('detail'));
    try{
      const data=await get('/api/product?'+new URLSearchParams({id}));
      if(seq!==state.detailSeq||!el('detail').open)return;
      if(!data?.name||!data?.id)throw new Error('Produto indisponível');
      state.detail=data;renderDetail(data);
      const heading=el('pd-history-title');
      if(jumpHistory&&heading&&el('detail').open){
        heading.focus({preventScroll:true});
        heading.scrollIntoView({block:'start'});
      }
    }catch{
      if(seq!==state.detailSeq)return;
      el('detail-body').innerHTML='<h2 id="detail-title" class="sr">Produto indisponível</h2>'+empty('reload','Não foi possível consultar o produto','O registo pode ter mudado. Tenta novamente.','Tentar novamente','detail');
      el('detail-body').dataset.retry=id;
    }
  }
  el('search-form').addEventListener('submit',e=>{e.preventDefault();search({scroll:true});});
  el('search-input').addEventListener('input',()=>{
    el('clear-search').hidden=!el('search-input').value;
    controller?.abort();state.seq++;
    // Even an immediate click during debounce should carry the new query, not the last result.
    state.page=1;
    updateProjectLinks(params().toString());
    clearTimeout(timer);
    timer=setTimeout(()=>search({replace:true}),280);
  });
  el('clear-search').addEventListener('click',()=>{el('search-input').value='';el('clear-search').hidden=true;el('search-input').focus();search();});
  el('category').addEventListener('change',()=>{state.category=el('category').value;search();});
  ['sort','comparable','promo'].forEach(id=>el(id).addEventListener('change',()=>search()));
  el('reset-filters').addEventListener('click',reset);
  el('sources').addEventListener('click',showSources);
  el('methodology').addEventListener('click',showSources);
  el('favorites').addEventListener('click',showSaved);
  function focusSearch(){
    el('search-input').focus({preventScroll:true});
    el('search-form').scrollIntoView({block:'center'});
  }
  el('find-again').addEventListener('click',focusSearch);
  if('IntersectionObserver' in window)new IntersectionObserver(([entry])=>{
    el('find-again').hidden=entry.isIntersecting||entry.boundingClientRect.top>0;
  }).observe(el('search-form'));
  document.addEventListener('click',e=>{
    const button=e.target.closest('button');
    if(!button){
      const card=e.target.closest('.product[data-id]');
      if(card&&!e.target.closest('.card-basket')&&!getSelection()?.toString()){
        $('.name-button',card)?.focus({preventScroll:true});showDetail(card.dataset.id);
      }
      return;
    }
    if(button.disabled)return;
    const d=button.dataset;
    if(d.close!==undefined){button.closest('dialog')?.close();return;}
    if(d.viewBasket!==undefined){showBasket();return;}
    if(d.add){changeQuantity(d.add,Number(d.quantity||1));return;}
    if(d.increase){changeQuantity(d.increase,1);return;}
    if(d.decrease||d.subtract){changeQuantity(d.decrease||d.subtract,-1);return;}
    if(d.remove){changeQuantity(d.remove,-(cart.get(d.remove)||0));return;}
    if(d.action==='cart-browse'){basket.close();focusSearch();return;}
    if(d.action==='jump-stores'){
      const heading=el('stores-title');
      heading.focus({preventScroll:true});
      heading.scrollIntoView({block:'start'});
      return;
    }
    if(d.action==='retry-basket'){refreshBasket();return;}
    if(d.action==='clear-basket'||d.action==='cancel-clear'){
      const ask=d.action==='clear-basket';
      $('.clear-cart',body).hidden=!ask;
      $('[data-action="clear-basket"]',body).hidden=ask;
      $(ask?'[data-action="cancel-clear"]':'[data-action="clear-basket"]',body).focus();
      return;
    }
    if(d.action==='confirm-clear'){cart.clear();saveCart('Carrinho vazio.');return;}
    if(d.store!==undefined) {
      if(!d.store)state.selected.clear();
      else if(state.selected.has(d.store))state.selected.delete(d.store);else state.selected.add(d.store);
      for(const shop of el('store-filter').children)shop.setAttribute('aria-pressed',String(shop.dataset.store?state.selected.has(shop.dataset.store):!state.selected.size));
      search();
    }else if(d.open)showDetail(d.open,button.classList.contains('history-button'));
    else if(d.save)toggleSaved(d.save);
    else if(d.page){
      state.page=Number(d.page);search({resetPage:false,scroll:true});
    }else if(d.action==='sources')showSources();
    else if(d.action==='health')health();
    else if(d.action==='retry'){health();search({resetPage:false});}
    else if(d.action==='saved')showSaved();
    else if(d.action==='browse'){el('saved').close();focusSearch();}
    else if(d.action==='detail')showDetail(el('detail-body').dataset.retry);
    else if(d.action==='widen')reset({preserveQuery:true});
    else if(d.action==='reset')reset();
  });
  window.addEventListener('popstate',()=>{readParams();search({resetPage:false,replace:true});});
  window.addEventListener('storage',e=>{
    if(e.key===basketKey||e.key===null){
      cart=readBasket();
      syncCart();
      if(basket.open)refreshBasket();
    }
    if(e.key!==key && e.key!==null)return;
    saved.clear();for(const id of loadSaved())saved.add(id);
    syncSaved();if(el('saved').open)showSaved();
  });
  let checked=Date.now();
  function refreshView(){
    const now=Date.now();
    if(document.hidden||now-checked<5*60*1000||document.querySelector('dialog[open]'))return;
    checked=now;health();search({resetPage:false,replace:true});
  }
  document.addEventListener('visibilitychange',refreshView);setInterval(refreshView,60*1000);
  readParams();syncSaved();syncCart();health();search({resetPage:false,replace:true});
})();


