/* A ficha usa os registos do respetivo produto, não os preços filtrados da pesquisa.
   O diálogo, os favoritos e o carrinho são geridos por app.js. */
(() => {
  'use strict';
  const dayMs = 86400000;
  const maxQty = 99;
  let active;
  const positive = n => Number.isFinite(n) && n > 0;
  const count = (n, helpers, one, many) => helpers.fmt(n) + ' ' + (n === 1 ? one : many);
  const title = (helpers, offer) => helpers.text(helpers.shopName(offer));

  // The API has one price per Lisbon day and shop. Do not turn a previous
  // price, a recommended retail price or a missing date into a new point.
  function series(offer) {
    const rows = new Map();
    for (const p of Array.isArray(offer.history) ? offer.history : []) {
      if (!positive(p?.price) || !/^\d{4}-\d{2}-\d{2}$/.test(p.date)) continue;
      const ms = Date.parse(p.date + 'T00:00:00Z');
      if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== p.date) continue;
      rows.set(p.date, {day: p.date, ms, price: p.price, offer});
    }
    return [...rows.values()].sort((a, b) => a.ms - b.ms);
  }

  function summary(points) {
    let low = null, high = null;
    const days = new Set();
    for (const p of points) {
      days.add(p.day);
      // Most recent occurrence of the minimum; in a tie prefer a current shop.
      if (!low || p.price < low.price || (p.price === low.price && p.ms > low.ms)) low = p;
      if (!high || p.price >= high.price) high = p;
    }
    return {days: days.size, low, high, n: points.length};
  }

  function minimum(summary, h) {
    const {low, n, days} = summary;
    if (!low) return '';
    const sample = count(n, h, 'registo', 'registos') + ' · ' + count(days, h, 'dia', 'dias');
    return `<div class="pd-floor" data-history-min>
      <span class="pd-label">Mínimo histórico</span>
      <strong>${h.money(low.price)}</strong>
      <span>${title(h, low.offer)} · ${h.date(low.day)}</span>
      <span data-history-count>${sample}${h.isStale(low.offer) ? ' · Preço antigo' : ''}</span>
    </div>`;
  }

  function zoom(p, h) {
    return `<div class="pd-media">
      ${h.picture(p, false)}
      <span class="pd-illustration">Imagem ilustrativa</span>
      <button type="button" class="pd-zoom" data-zoom aria-pressed="false"
        aria-label="Ampliar imagem de ${h.text(p.name)}" title="Ampliar imagem">
        <svg aria-hidden="true" focusable="false" class="icon" viewBox="0 0 24 24" fill="none" stroke="currentColor"
          stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="7"/>
          <path d="m15 15 6 6M7 10h6"/><path class="pd-vertical" d="M10 7v6"/></svg>
      </button>
    </div>`;
  }

  function controls(p, h) {
    return `<div class="pd-actions">
      <div class="pd-qty" role="group" aria-label="Quantidade a adicionar">
        <button type="button" data-detail-step="-1" aria-label="Diminuir quantidade" disabled>${h.icon('minus')}</button>
        <output tabindex="-1" data-detail-qty aria-label="Quantidade">1</output>
        <button type="button" data-detail-step="1" aria-label="Aumentar quantidade">${h.icon('plus')}</button>
      </div>
      <button class="pd-cart" type="button" data-add="${h.text(p.id)}" data-quantity="1">
        ${h.icon('cart')} Adicionar ao carrinho
      </button>
    </div>
    <div class="pd-added"><span data-cart-feedback role="status"></span>
      <button type="button" data-view-basket hidden>Ver carrinho ${h.icon('arrow')}</button>
    </div>`;
  }

  function header(p, live, offers, history, h) {
    const best = offers[0], priceTitle = live.length && h.isRegional(best) ? 'Preço regional' : live.length > 1 ? 'Preço mais baixo' :
      live.length ? 'Preço atual' : 'Último preço conhecido';
    const meta = [p.brand, p.pack].filter(Boolean).map(h.text).join(' · ');
    const category = [p.category, p.ean ? 'EAN ' + p.ean : ''].filter(Boolean).map(h.text).join(' · ');
    const info = best && [live.length ? h.unitText(best) : h.date(best.observedAt), h.depositText(best)].filter(Boolean);
    return `<div class="pd-hero">
      ${zoom(p, h)}
      <div class="pd-summary">
        <div class="pd-identity">
          <div>${meta ? `<p class="pd-meta">${meta}</p>` : ''}
            <h2 id="detail-title">${h.text(p.name)}</h2>
            ${category ? `<p class="pd-id">${category}</p>` : ''}
          </div>${h.saveButton(p.id, p.name)}
        </div>
        ${best ? `<div class="pd-values">
          <div class="pd-current${live.length ? '' : ' is-old'}">
            <span class="pd-label">${priceTitle}</span>
            <strong>${h.money(best.price)}</strong>
            <span>${h.badge(best.store)}${title(h, best)}</span>
            ${info.length ? `<span>${info.join(' · ')}</span>` : ''}
          </div>
          ${minimum(history, h)}
        </div>` : ''}
        ${live.some(h.isRegional) ? '<p class="pd-warning">Os preços regionais são apenas para consulta. Não entram na escolha da loja mais barata no carrinho.</p>' : ''}
        ${live.length ? controls(p, h) : '<p class="pd-warning">Sem preços atuais. Os últimos registos são apenas para consulta.</p>'}
      </div>
    </div>`;
  }

  function offerRow(o, best, h) {
    const old = h.isStale(o), link = h.safeLink(o.url), unit = h.unitText(o), deposit = h.depositText(o);
    const regional = h.isRegional(o), scope = h.storeScope(o);
    const msg = old ? h.whyOld(o) : regional ? 'Referência regional' : o.price === best ? 'Preço mais baixo' : '';
    return `<div class="offer-row${old ? ' outdated' : ''}">
      <div class="offer-shop">
        <strong>${h.badge(o.store)}${title(h, o)}</strong>
        <span class="small">${h.date(o.observedAt, true)}</span>
        ${!old && o.validUntil ? `<span class="small">Válido até ${h.date(o.validUntil)}</span>` : ''}
        ${msg ? `<span class="tag ${old || regional ? 'muted' : 'good'}">${h.text(msg)}</span>` : ''}
      </div>
      <div class="offer-price">
        <strong>${h.money(o.price)}</strong>
        ${unit ? `<span class="small">${unit}</span>` : ''}
        ${deposit ? `<span class="small deposit">${deposit}</span>` : ''}
        ${positive(o.previousPrice) ? `<span class="prior">Anterior: ${h.money(o.previousPrice)} ${h.trend(o)}</span>
          ${o.previousObservedAt ? `<span class="small">${h.date(o.previousObservedAt)}</span>` : ''}` : ''}
      </div>
      ${link ? `<a class="offer-link" href="${h.text(link)}" target="_blank" rel="noopener noreferrer"
        aria-label="Ver loja: ${title(h, o)} (abre noutro separador)" title="Ver loja">
        <span>Ver loja</span>${h.icon('out')}</a>` : ''}
      ${scope ? `<p class="small offer-scope">${h.text(scope)}</p>` : ''}
    </div>`;
  }

  // Position by elapsed calendar days, not by array index. Never draw a
  // continuous price line across a day the collector missed.
  function graph(points, h) {
    const {low, high} = summary(points);
    const first = points[0], last = points.at(-1), span = last.ms - first.ms;
    const steps = Math.max(2, Math.ceil((high.price - low.price) * 50 - 1e-8));
    const middle = Math.max(steps, Math.round((low.price + high.price) * 50));
    const y = price => (68 + (middle - price * 100) * 54 / steps).toFixed(2);
    const x = p => (79 + (p.ms - first.ms) * 302 / span).toFixed(2);
    const axes = [middle + steps, middle, middle - steps].map(cents => {
      const row = y(cents / 100);
      return `<line x1="79" x2="381" y1="${row}" y2="${row}" stroke="#d9e3db" stroke-dasharray="4 4"/>
        <text x="68" y="${Number(row) + 5}" text-anchor="end">${h.money(cents / 100)}</text>`;
    });
    let missing = false, lines = '', bridges = '', area = '';
    const dots = points.map((p, i) => {
      const next = `${x(p)} ${y(p.price)}`, prior = points[i - 1];
      if (!prior || p.ms - prior.ms > dayMs) {
        if (prior) {
          missing = true;
          bridges += `M${x(prior)} ${y(prior.price)} L${next} `;
          area += `L${x(prior)} 122 Z `;
        }
        area += `M${x(p)} 122 L${next} `;
        lines += `M${next} `;
      } else {
        lines += `L${next} `;
        area += `L${next} `;
      }
      return `<circle cx="${x(p)}" cy="${y(p.price)}" r="${points.length > 100 ? 1 : points.length > 38 ? 2 : 4.5}">
        <title>${h.date(p.day)} · ${h.money(p.price)}</title></circle>`;
    });
    const label = `${title(h, first.offer)}: de ${h.money(first.price)} para ${h.money(last.price)}, entre ${h.date(first.day)} e ${h.date(last.day)}.`;
    return `<svg class="graph" role="img" aria-label="${label}" viewBox="0 0 402 162">
      <defs><linearGradient id="pd-gradient" x1="0" x2="0" y1="0" y2="1">
        <stop stop-color="#4ab582" stop-opacity=".36"/><stop offset="1" stop-color="#4ab582" stop-opacity=".04"/>
      </linearGradient></defs>
      ${axes.join('')}
      <path d="${area} L381 122 Z" fill="url(#pd-gradient)"/>
      ${missing ? `<path d="${bridges}" stroke="#497964" stroke-width="2" stroke-dasharray="4 6" fill="none"/>` : ''}
      <path d="${lines}" stroke="currentColor" stroke-width="${points.length > 100 ? 0.9 : points.length > 38 ? 1.8 : 3}" stroke-linejoin="round" fill="none"/>
      <g fill="currentColor" stroke="white" stroke-width="${points.length > 38 ? 0.4 : 1.5}">${dots.join('')}</g>
      <rect data-pd-marker x="${x(last) - 8}" y="${y(last.price) - 8}" width="16" height="16" rx="8"
        fill="none" stroke="currentColor" stroke-width="2"/>
      <text x="79" y="152">${h.date(first.day)}</text>
      <text x="381" y="152" text-anchor="end">${h.date(last.day)}</text>
    </svg>
    <div class="pd-probe">
      <button type="button" aria-label="Registo anterior" data-point-step="-1">${h.icon('back')}</button>
      <output tabindex="-1" data-pd-index="${points.length - 1}" aria-label="Registo selecionado">${h.date(last.day)} · ${h.money(last.price)}</output>
      <button type="button" aria-label="Registo seguinte" data-point-step="1" disabled>${h.icon('arrow')}</button>
    </div>
    ${missing ? '<p class="small pd-gap">O tracejado liga recolhas com dias sem registo.</p>' : ''}
    `;
  }

  function rangeOf(points, range) {
    return range === 'all' ? points : points.slice(range === '90' ? -90 : -30);
  }

  function evolution(points, h) {
    const options = points.length > 30 ? `<div class="pd-range">
      <label for="pd-range">Registos no gráfico</label>
      <div class="select-wrap">
        <select id="pd-range" data-pd-range>
          <option value="30">Últimos 30</option>
          ${points.length > 90 ? '<option value="90">Últimos 90</option>' : ''}
          <option value="all">Todos (${h.fmt(points.length)})</option>
        </select>${h.icon('chevron-down')}
      </div>
    </div>` : '';
    return `${options}<div data-pd-plot>${graph(rangeOf(points), h)}</div>
    <details>
      <summary>Ver ${count(points.length, h, 'registo', 'registos')} por data</summary>
      <div class="table-wrap" role="region" aria-label="Registos por data" tabindex="0">
        <table aria-label="Histórico de ${title(h, points[0].offer)}">
          <thead><tr><th scope="col">Data</th><th scope="col">Preço</th></tr></thead>
          <tbody>${points.slice().reverse().map(p =>
            `<tr><td>${h.date(p.day)}</td><td>${h.money(p.price)}</td></tr>`).join('')}</tbody>
        </table>
      </div>
    </details>`;
  }


  // A first day can support a cross-shop comparison, not a time series.
  // Limit it to still-current observations from the very same day.
  function sameDayBars(point, shops, h) {
    if (h.isStale(point.offer)) return '';
    const today = shops.filter(s => !h.isStale(s.offer) && s.points.at(-1)?.day === point.day);
    if (today.length < 2) return '';
    const highest = today.at(-1).offer.price;
    const lowest = today[0].offer.price;
    return `<div class="pd-bars" data-stock-bars>
      <p>Preços em ${h.date(point.day)}</p>
      <ul>${today.map(({offer: o}) => `<li data-stock-bar class="${o.price === lowest ? 'pd-low' : ''}">
        <span>${title(h, o)}</span>
        <span class="pd-track" aria-hidden="true"><span style="width:${(o.price / highest * 100).toFixed(2)}%"></span></span>
        <strong>${h.money(o.price)}</strong>
      </li>`).join('')}</ul>
    </div>`;
  }

  function historyFor({offer, points}, shops, h) {
    const {low, high} = summary(points);
    if (!low) return '<div class="no-history">Sem histórico nesta loja.</div>';
    const single = points.length === 1;
    return `${h.isStale(offer) ? `<p class="pd-warning">${h.text(h.whyOld(offer))}. Valores apenas para consulta.</p>` : ''}
      <div class="pd-store-range">
        <div data-store-min><span>Mínimo na loja</span><strong>${h.money(low.price)}</strong>
          <span>${h.date(low.day)}</span></div>
        ${single ? '' : `<div><span>Máximo na loja</span><strong>${h.money(high.price)}</strong>
          <span>${h.date(high.day)}</span></div>`}
      </div>
      ${single ? `<div class="no-history">${h.icon('clock')}<div><strong>Primeiro registo nesta loja</strong>
        <p>A evolução do preço aparece a partir do segundo dia de registo.</p></div></div>
        ${sameDayBars(low, shops, h)}` :
        evolution(points, h)}`;
  }

  function history(shops, h) {
    return `<section class="pd-history" aria-labelledby="pd-history-title">
      <div class="pd-section-head">
        <h3 id="pd-history-title" tabindex="-1">Histórico de preços</h3>
        <div class="select-wrap">
          <label class="sr" for="history-store">Loja do histórico</label>
          <select id="history-store"${shops.length === 1 ? ' disabled' : ''}>
            ${shops.map(({offer: o}) => `<option value="${h.text(o.store)}">${title(h, o)}</option>`).join('')}
          </select>${shops.length > 1 ? h.icon('chevron-down') : ''}
        </div>
      </div>
      <div id="history-chart" aria-live="polite">${historyFor(shops[0], shops, h)}</div>
    </section>`;
  }

  window.renderProductDetail = (p, h) => {
    const offers = h.cleanOffers(p);
    const live = offers.filter(o => !h.isStale(o)).sort((a, b) => a.price - b.price);
    const old = offers.filter(h.isStale).sort((a, b) => String(b.observedAt).localeCompare(String(a.observedAt)));
    const all = [...live, ...old];
    const shops = all.map(offer => ({offer, points: series(offer)}));
    const overall = summary(shops.flatMap(s => s.points));
    active = {shops, h};
    const best = live.length > 1 ? live[0].price : null;
    return `<div class="pd">
      ${header(p, live, all, overall, h)}
      ${!all.length ? '' : `<div class="pd-details">
        <section class="pd-stores" aria-labelledby="pd-shops-title">
          <div class="pd-section-head"><h3 id="pd-shops-title">Preços por loja</h3>
            <span class="pd-total">${count(live.length, h, 'preço atual', 'preços atuais')}</span>
          </div>
          ${h.selected?.size ? '<p class="small">Esta ficha inclui todas as lojas, sem filtros.</p>' : ''}
          ${live.length === 1 ? '<p class="small">Só há um preço atual. Ainda não é possível comparar lojas.</p>' : ''}
          ${live.some(o=>o.depositRequired||o.depositUnconfirmed) ? '<p class="small">Os preços por loja não incluem o depósito reembolsável. Confirma o total no carrinho.</p>' : ''}
          <div class="offer-list">${all.map(o => offerRow(o, best, h)).join('')}</div>
        </section>
        ${history(shops, h)}
      </div>
      <p class="pd-note">O mínimo histórico considera os preços registados em todas as lojas, incluindo ofertas terminadas.
        “Anterior” é o último preço de um dia anterior na mesma loja. Confirma o preço e a disponibilidade para a tua zona no site da loja.</p>`}
    </div>`;
  };

  function currentShop() {
    const store = document.getElementById('history-store')?.value;
    return active?.shops.find(s => s.offer.store === store);
  }

  function visiblePoints() {
    const all = currentShop()?.points || [];
    return rangeOf(all, document.getElementById('pd-range')?.value);
  }

  function limits(back, forward, output, start, end) {
    // When an end stop disables a keyboard-focused button, preserve focus
    // inside the dialog rather than dropping it back to the page body.
    if ((start && document.activeElement === back) || (end && document.activeElement === forward)) {
      output.focus({preventScroll: true});
    }
    back.disabled = start;
    forward.disabled = end;
  }

  function showPoint(chart, index) {
    const points = visiblePoints();
    const out = chart.querySelector('[data-pd-index]');
    if (!points?.[index] || !out || +out.dataset.pdIndex === index) return;
    const point = points[index], {h} = active;
    const dot = chart.querySelectorAll('svg.graph circle')[index];
    const marker = chart.querySelector('[data-pd-marker]');
    marker.setAttribute('x', dot.getAttribute('cx') - 8);
    marker.setAttribute('y', dot.getAttribute('cy') - 8);
    out.dataset.pdIndex = String(index);
    out.textContent = h.date(point.day) + ' · ' + h.money(point.price);
    limits(chart.querySelector('[data-point-step="-1"]'), chart.querySelector('[data-point-step="1"]'),
      out, index === 0, index === points.length - 1);
  }

  const body = document.getElementById('detail-body');
  body.addEventListener('change', e => {
    if (e.target.matches('[data-pd-range]')) {
      body.querySelector('[data-pd-plot]').innerHTML = graph(visiblePoints(), active.h);
      return;
    }
    if (!e.target.matches('#detail-body #history-store')) return;
    const shop = currentShop();
    if (shop) document.getElementById('history-chart').innerHTML = historyFor(shop, active.shops, active.h);
  });

  body.addEventListener('click', e => {
    const button = e.target.closest('#detail-body .pd button');
    if (!button || button.disabled) return;
    const {zoom, detailStep, pointStep} = button.dataset;
    if (zoom !== undefined) {
      const open = button.closest('.pd-media').classList.toggle('is-expanded');
      button.setAttribute('aria-pressed', String(open));
      button.title = open ? 'Reduzir imagem' : 'Ampliar imagem';
      button.closest('#detail').scrollTop = 0;
    } else if (detailStep) {
      const actions = button.closest('.pd-actions');
      const add = actions.querySelector('[data-add]');
      const n = Math.min(maxQty, Math.max(1, Number(add.dataset.quantity) + Number(detailStep)));
      add.dataset.quantity = String(n);
      const output = actions.querySelector('[data-detail-qty]');
      output.textContent = String(n);
      limits(actions.querySelector('[data-detail-step="-1"]'), actions.querySelector('[data-detail-step="1"]'),
        output, n <= 1, n >= maxQty);
    } else if (pointStep) {
      const chart = button.closest('#history-chart');
      showPoint(chart, Number(chart.querySelector('[data-pd-index]').dataset.pdIndex) + Number(pointStep));
    }
  });

  // Moving across or touching the plot selects the closest real sample.
  // The same points are reachable by keyboard and in the table.
  function inspect(e) {
    if (!active || !(e.target instanceof Element)) return;
    const svg = e.target.closest('#history-chart svg.graph');
    if (!svg) return;
    const points = visiblePoints();
    if (points.length < 2) return;
    const rect = svg.getBoundingClientRect();
    const offset = ((e.clientX - rect.left) / rect.width * 402 - 79) / 302;
    const ms = points[0].ms + offset * (points.at(-1).ms - points[0].ms);
    let lo = 0, hi = points.length - 1;
    while (lo < hi) {
      const i = Math.floor((lo + hi) / 2);
      if (ms > (points[i].ms + points[i + 1].ms) / 2) lo = i + 1;
      else hi = i;
    }
    showPoint(svg.closest('#history-chart'), lo);
  }
  body.addEventListener('pointermove', inspect, {passive: true});
  body.addEventListener('pointerdown', inspect, {passive: true});
})();

