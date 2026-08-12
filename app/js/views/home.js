import { allItems, stats, staleItems, deriveStatus, settings } from '../store.js';
import { byId } from '../platforms.js';
import { esc, money, url, ago, go, plural } from '../ui.js';

export async function view() {
  const items = await allItems();
  const s = stats(items);
  const stale = staleItems(items).slice(0, 3);
  const draft = items.find(i => deriveStatus(i) === 'draft' && i.photos.length);
  const hasKey = Boolean(settings().apiKey);

  const hour = new Date().getHours();
  const greeting = hour < 5 ? 'Still up' : hour < 12 ? 'Morning' : hour < 18 ? 'Afternoon' : 'Evening';

  return `
    <header class="top">
      <div>
        <h1>Sundry</h1>
        <p class="sub">${greeting}. Sell anything.</p>
      </div>
    </header>

    <button class="hero-btn" data-go="#/new">
      Sell something
      <small>photo → listing, that's it</small>
    </button>

    ${!hasKey ? `
      <div class="card pink" style="margin-top:12px">
        <h3 style="margin-bottom:4px">Running in demo mode</h3>
        <p class="note" style="margin:0 0 10px">
          Add your Anthropic API key and the app starts writing real listings from your actual photos.
        </p>
        <button class="btn-sm btn-primary" data-go="#/settings">Add key</button>
      </div>` : ''}

    ${draft ? `
      <div class="card sea" style="margin-top:12px">
        <div class="row">
          ${draft.photos[0] ? `<img src="${url(draft.photos[0].blob)}" alt=""
            style="width:52px;height:52px;border-radius:10px;object-fit:cover;flex:none">` : ''}
          <div class="grow">
            <div class="eyebrow">Unfinished</div>
            <b style="font-size:15px">${esc(draft.name || 'Untitled draft')}</b>
          </div>
          <button class="btn-sm btn-sea" data-go="#/item/${draft.id}">Finish</button>
        </div>
      </div>` : ''}

    <div class="stat-grid" style="margin-top:16px">
      <div class="stat">
        <span class="eyebrow">This month</span>
        <div class="figure pink">${money(s.monthNet)}</div>
        <div class="note">${plural(s.monthCount, 'sale')}</div>
      </div>
      <div class="stat">
        <span class="eyebrow">Live now</span>
        <div class="figure sea">${s.listed}</div>
        <div class="note">${s.drafts ? plural(s.drafts, 'draft') + ' waiting' : 'all caught up'}</div>
      </div>
    </div>

    ${stale.length ? `
      <h2>Worth a nudge</h2>
      ${stale.map(({ item, platform, days }) => `
        <div class="card flat">
          <div class="row">
            ${item.photos[0] ? `<img src="${url(item.photos[0].blob)}" alt=""
              style="width:44px;height:44px;border-radius:9px;object-fit:cover;flex:none">` : ''}
            <div class="grow">
              <b style="font-size:14px">${esc(item.name || 'Untitled')}</b>
              <div class="note">${byId(platform)?.emoji || ''} ${esc(byId(platform)?.name || platform)} · ${days} days, no sale</div>
            </div>
            <button class="btn-sm btn-ghost" data-go="#/item/${item.id}">Open</button>
          </div>
          <p class="note" style="margin:10px 0 0">
            Try dropping to <b>${money(Math.round((item.price || 0) * 0.85))}</b> or reposting with a new first photo.
          </p>
        </div>`).join('')}
    ` : ''}

    <h2>Not sure what to do with it?</h2>
    <div class="card flat">
      <p class="note" style="margin:0 0 12px">
        Photograph a pile, a shelf, a whole drawer. You'll get one decision per item —
        sell, donate, or bin — with what it's worth and how much hassle it is.
        No maybes.
      </p>
      <button class="btn btn-sea btn-block" data-go="#/worth">Triage a pile</button>
    </div>

    ${items.length ? `
      <h2>Recent</h2>
      <div class="grid">
        ${items.slice(0, 6).map(tile).join('')}
      </div>` : ''}
  `;
}

export function tile(item) {
  const st = deriveStatus(item);
  const photo = item.photos[0];
  return `
    <button class="tile ${st === 'sold' ? 'is-sold' : ''}" data-go="#/item/${item.id}">
      ${photo ? `<img src="${url(photo.blob)}" alt="${esc(item.name || 'item')}" loading="lazy">`
              : `<div style="aspect-ratio:1;display:grid;place-items:center;background:var(--paper-2);font-size:28px">📦</div>`}
      ${st === 'sold' ? '<span class="stamp">SOLD</span>' : ''}
      <div class="meta">
        <b>${esc(item.name || 'Untitled')}</b>
        <div class="row between" style="margin-top:2px">
          <span class="price">${money(item.sale?.price ?? item.price)}</span>
          <span class="pip ${st}">${st}</span>
        </div>
      </div>
    </button>`;
}

export function mount(root) {
  root.addEventListener('click', e => {
    const el = e.target.closest('[data-go]');
    if (el) go(el.dataset.go);
  });
}
