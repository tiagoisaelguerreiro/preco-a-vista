import { supportLink } from './support-link.mjs';

const fallback = document.querySelector('#support-unavailable');
const payment = document.querySelector('#support-available');
const donate = document.querySelector('#support-donate');
const suggest = document.querySelector('#support-suggest');

// Keep catalogue filters local. Never add anything to the donation URL.
const search = new URLSearchParams(location.hash.slice(1));
const params = new URLSearchParams();
for (const key of ['q','store','stores','category','comparable','promo','sort','page']) {
  const value = search.get(key);
  if (value) params.set(key, value.slice(0,160).toWellFormed());
}
if (params.size) {
  document.querySelector('#support-back').href = '/?' + params;
  suggest.href = '/suggest.html#' + params;
}

async function loadSupport() {
  // Nothing external loads unless the visitor chooses the link.
  payment.hidden = true;
  donate.removeAttribute('href');
  fallback.hidden = false;
  suggest.className = 'primary';
  try {
    const response = await fetch('/support-config.json', { cache: 'no-store' });
    if (!response.ok) return;
    const link = supportLink((await response.json())?.url);
    if (!link) return;
    document.querySelector('#support-host').textContent = link.host;
    donate.querySelector('b').textContent = 'Doar via ' + link.name;
    donate.href = link.href;
    suggest.className = 'outline';
    fallback.hidden = true;
    payment.hidden = false;
  } catch {
    // Invalid, offline or unconfigured: keep only the non-financial action.
  }
}

loadSupport();
window.addEventListener('pageshow', event => { if (event.persisted) loadSupport(); });
