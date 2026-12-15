(() => {
  'use strict';
  const byId = id => document.getElementById(id);
  const form = byId('suggest-form');
  const {product, store, message} = form.elements;
  const submit = byId('submit-suggestion'), label = byId('submit-label');
  const success = byId('suggest-success'), error = byId('suggest-error');
  const count = () => {byId('character-count').textContent = message.value.length + ' / 500';};

  // Restore only the original catalogue filters. Never add form contents to a URL.
  const source = new URLSearchParams(location.hash.slice(1) || location.search);
  const params = new URLSearchParams();
  for(const key of ['q','store','stores','category','comparable','promo','sort','page']) {
    const value = source.get(key);
    if(value) params.set(key, value.slice(0,160));
  }
  product.value = params.get('q') || '';
  const selected = params.get('store') || params.get('stores');
  if(selected && Array.from(store.options).some(o=>o.value===selected)) store.value = selected;
  // Keep the four built-in choices usable offline. Only the local catalogue
  // knows which additional sources have actually been enabled.
  let editedStore = false;
  store.addEventListener('change',()=>{editedStore=true;});
  async function loadStores() {
    try {
      const response=await fetch('/api/health',{cache:'no-store',redirect:'error'});
      if(!response.ok)return;
      const {stores}=await response.json();
      if(!Array.isArray(stores))return;
      const choices=new Set(Array.from(store.options,o=>o.value));
      for(const shop of stores){
        if(!shop?.name||!shop.id||choices.has(shop.id))continue;
        store.append(new Option(shop.name,shop.id));
        choices.add(shop.id);
      }
      if(!editedStore && !form.hidden && !store.value && choices.has(selected))store.value=selected;
    }catch{ /* Suggestions still work without catalogue metadata. */ }
  }
  loadStores();
  if(params.toString()) for(const a of document.querySelectorAll('[data-return]')) a.href = '/?' + params;
  document.querySelector('.skip').addEventListener('click', event => {
    event.preventDefault();
    (form.hidden ? byId('success-title') : product).focus();
  });
  count();

  function clearError() {
    error.hidden = true;
    error.textContent = '';
    product.removeAttribute('aria-invalid');
    product.setAttribute('aria-describedby', 'product-tip');
  }
  function showError(text) {
    error.hidden = false;
    error.textContent = text;
  }
  function pending(active) {
    for(const field of form.elements) field.disabled = active;
    label.textContent = active ? 'A enviar…' : 'Enviar sugestão';
  }
  form.addEventListener('input', () => {clearError();count();});
  form.noValidate = true;
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if(submit.disabled || form.hidden) return;
    clearError();
    if(!/[\p{L}\p{N}]/u.test(product.value)) {
      showError('Indica o nome do produto que falta.');
      product.setAttribute('aria-invalid','true');
      product.setAttribute('aria-describedby','suggest-error product-tip');
      product.focus();
      return;
    }
    const body = JSON.stringify({product:product.value, store:store.value, message:message.value});
    editedStore = true;
    pending(true);
    const controller = new AbortController();
    const timer = setTimeout(()=>controller.abort(),12000);
    try {
      const response = await fetch('/api/suggestions', {
        method:'POST', headers:{'Content-Type':'application/json'}, body,
        signal:controller.signal, redirect:'error', cache:'no-store'
      });
      const result = await response.json();
      if(response.status !== 201 || result.ok !== true) {
        showError(typeof result.error === 'string' ? result.error : 'Não foi possível guardar a sugestão. Tenta novamente.');
        return;
      }
      form.reset();
      count();
      form.hidden = true;
      success.hidden = false;
      byId('success-title').focus();
    } catch {
      showError('Não foi possível confirmar o envio. Verifica a ligação ao site e tenta novamente.');
    } finally {clearTimeout(timer);pending(false);}
  });
  byId('another').addEventListener('click', () => {
    success.hidden = true;
    form.hidden = false;
    product.focus();
  });
  submit.disabled = false;
})();
