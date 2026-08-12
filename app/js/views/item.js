// One item: what it is, what it's worth, the six copy-paste packs,
// and the status board that answers "where did I post this and did it sell".

import { getItem, saveItem, deleteItem, deriveStatus, settings, allItems, PLATFORM_IDS } from '../store.js';
import { PLATFORMS, byId, buildPack, copy, MANAGE_URLS } from '../platforms.js';
import { ingest, downloadPhotos } from '../photos.js';
import { evaluate, newlyEarned, celebrate } from '../badges.js';
import { esc, money, url, go, toast, ago, autosave } from '../ui.js';

let item = null;
let fresh = false;

const CONDITIONS = ['new with tags', 'new without tags', 'excellent', 'good', 'fair', 'for parts or repair'];
const NEXT_STATE = { none: 'posted', posted: 'sold', sold: 'none' };

export async function view(id, params) {
  item = await getItem(id);
  if (!item) return `<div class="empty"><p>That item is gone.</p>
    <button class="btn-ghost" data-go="#/closet">Back to the closet</button></div>`;

  fresh = params?.fresh === '1';
  const st = deriveStatus(item);
  const s = settings();
  const confirming = item.ai?.worth_confirming || [];

  return `
    <header class="top">
      <button class="btn-quiet" data-go="#/closet" style="margin-left:-10px">← Closet</button>
      <span class="pip ${st}">${st}</span>
    </header>

    ${fresh ? `
      <div class="card pink">
        <h3 style="margin-bottom:4px">Done. Here's your listing.</h3>
        <p class="note" style="margin:0">
          Everything below is filled in. Change anything you like — or don't, and
          just start copying.
        </p>
      </div>` : ''}

    ${item.photos.length ? `
      <img class="hero-photo" src="${url(item.photos[0].blob)}" alt="${esc(item.name)}">
      ${item.photos.length > 1 ? `
        <div class="thumbstrip" style="margin-top:8px">
          ${item.photos.slice(1).map(p => `<img src="${url(p.blob)}" alt="">`).join('')}
        </div>` : ''}
      <button class="btn btn-ghost btn-sm btn-block" data-act="addphoto" style="margin-top:8px">
        Add another photo
      </button>
    ` : `
      <button class="btn btn-ghost btn-block" data-act="addphoto" style="min-height:110px">
        Add a photo
      </button>`}

    <div class="card" style="margin-top:14px">
      <label class="field">
        <span>What it is</span>
        <input type="text" data-f="name" value="${esc(item.name)}" placeholder="Name it">
      </label>

      <div class="row" style="gap:10px">
        <label class="field grow">
          <span>Price</span>
          <input type="number" inputmode="decimal" data-f="price" value="${item.price ?? ''}" placeholder="0">
        </label>
        <label class="field grow">
          <span>Condition</span>
          <select data-f="condition">
            <option value="">—</option>
            ${CONDITIONS.map(c => `<option ${c === item.condition ? 'selected' : ''}>${c}</option>`).join('')}
          </select>
        </label>
      </div>

      ${item.priceLow != null ? `
        <div class="row wrap" style="gap:6px;margin:-4px 0 12px">
          <span class="note">Claude says:</span>
          <button class="btn-sm btn-ghost" data-act="setprice" data-v="${item.priceLow}">${money(item.priceLow)} quick</button>
          <button class="btn-sm btn-sea" data-act="setprice" data-v="${item.priceHigh ?? item.price}">${money(item.price)} target</button>
          <button class="btn-sm btn-ghost" data-act="setprice" data-v="${item.priceHigh}">${money(item.priceHigh)} patient</button>
        </div>
        ${item.ai?.pricing?.rationale ? `<p class="note" style="margin:-6px 0 12px">${esc(item.ai.pricing.rationale)}</p>` : ''}
      ` : ''}

      <div class="row" style="gap:10px">
        <label class="field grow">
          <span>Brand</span>
          <input type="text" data-f="brand" value="${esc(item.brand)}" placeholder="Unbranded">
        </label>
        <label class="field grow">
          <span>Size</span>
          <input type="text" data-f="size" value="${esc(item.size)}" placeholder="—">
        </label>
      </div>

      <label class="field" style="margin-bottom:0">
        <span>Description</span>
        <textarea data-f="description" placeholder="What a buyer should know…">${esc(item.description)}</textarea>
      </label>
    </div>

    ${confirming.length && fresh ? `
      <div class="card sea">
        <h3>Worth a glance</h3>
        <ul style="margin:0;padding-left:18px" class="note">
          ${confirming.map(c => `<li>${esc(c)}</li>`).join('')}
        </ul>
      </div>` : ''}

    <h2>Copy &amp; paste</h2>
    <p class="note" style="margin:-4px 0 12px">
      Each one is written in that platform's voice. Tap copy, open the app, paste.
    </p>

    <button class="btn btn-sea btn-block" data-act="photos" style="margin-bottom:12px">
      ⬇ Download all photos
    </button>

    ${PLATFORMS.map(p => {
      const pack = buildPack(item, p.id);
      return `
      <details class="pack">
        <summary>
          <span>${p.emoji}</span> ${esc(p.name)}
          <span class="note">${esc(p.note)}</span>
        </summary>
        <div class="body">
          <pre>${esc(pack.full)}</pre>
          <div class="row">
            <button class="btn-sm btn-primary grow" data-act="copy" data-p="${p.id}">Copy for ${esc(p.name)}</button>
            <a class="btn btn-sm btn-ghost" href="${MANAGE_URLS[p.id]}" target="_blank" rel="noopener">Open ↗</a>
          </div>
        </div>
      </details>`;
    }).join('')}

    <h2>Where is it posted?</h2>
    <p class="note" style="margin:-4px 0 12px">
      Tap once when you post it. Tap again if it sells there.
    </p>
    <div class="board">
      ${PLATFORM_IDS.map(id => {
        const p = byId(id), l = item.listings[id] || { state: 'none' };
        return `
        <button class="chip" data-state="${l.state}" data-act="cycle" data-p="${id}">
          <span class="dot"></span>
          <span>${p.emoji} ${esc(p.name)}</span>
          <span class="age">${l.state === 'posted' && l.postedAt ? ago(l.postedAt) : l.state === 'sold' ? 'sold' : ''}</span>
        </button>`;
      }).join('')}
    </div>

    ${item.sale ? `
      <div class="card pink" style="margin-top:16px;position:relative">
        <span class="stamp">SOLD</span>
        <span class="eyebrow">Sold ${new Date(item.sale.date).toLocaleDateString()}</span>
        <div class="figure pink" style="font-size:30px">${money(item.sale.price)}</div>
        <p class="note" style="margin:4px 0 12px">
          on ${esc(byId(item.sale.platform)?.name || item.sale.platform || '—')}
        </p>
        <button class="btn-sm btn-ghost" data-act="unsell">Undo sale</button>
      </div>
    ` : `
      <details class="pack" style="margin-top:16px" id="sellBox">
        <summary style="background:var(--pop);color:#fff">💸 Mark it sold</summary>
        <div class="body" style="padding-top:14px">
          <div class="row" style="gap:10px">
            <label class="field grow">
              <span>Sold for</span>
              <input type="number" inputmode="decimal" data-s="price" value="${item.price ?? ''}">
            </label>
            <label class="field grow">
              <span>Where</span>
              <select data-s="platform">
                ${PLATFORMS.map(p => `<option value="${p.id}">${p.name}</option>`).join('')}
                <option value="other">Somewhere else</option>
              </select>
            </label>
          </div>
          <div class="row" style="gap:10px">
            <label class="field grow">
              <span>Shipping you paid</span>
              <input type="number" inputmode="decimal" data-s="shipping" value="${settings().defaultShipping || ''}">
            </label>
            <label class="field grow">
              <span>Date</span>
              <input type="date" data-s="date" value="${new Date().toISOString().slice(0, 10)}">
            </label>
          </div>
          <p class="note" style="margin:-4px 0 12px">
            Platform fees are estimated at ${Math.round(settings().feeRate * 100)}% —
            change that in Settings.
          </p>
          <button class="btn btn-primary btn-block" data-act="sell">Stamp it SOLD</button>
        </div>
      </details>`}

    <hr class="divider">
    <div class="row">
      <button class="btn btn-ghost grow btn-sm" data-act="archive">
        ${item.status === 'archived' ? 'Un-archive' : 'Donated it instead'}
      </button>
      <button class="btn btn-ghost grow btn-sm" data-act="delete" style="color:var(--rust)">Delete</button>
    </div>

    <input type="file" accept="image/*" multiple id="more" class="visually-hidden">
  `;
}

// -------------------------------------------------------------------- actions

const persist = autosave(async () => { await saveItem(item); });

async function markSold(root, rerender) {
  const get = k => root.querySelector(`[data-s="${k}"]`)?.value;
  const price = Number(get('price'));
  if (!price) { toast('Add what it sold for first.'); return; }

  const platform = get('platform') || 'other';
  item.sale = {
    price,
    platform,
    shipping: Number(get('shipping')) || 0,
    fees: null,                        // null = use the settings fee rate
    date: get('date') || new Date().toISOString().slice(0, 10),
  };
  if (item.listings[platform]) {
    item.listings[platform] = { ...item.listings[platform], state: 'sold' };
  }
  item.status = 'sold';
  await saveItem(item);

  celebrate();
  toast(`${money(price)} — nice.`, 2600);

  // Did that unlock anything?
  const { earned } = evaluate(await allItems(), settings());
  const fresh = newlyEarned(earned);
  if (fresh.length) {
    setTimeout(() => {
      celebrate(50);
      toast(`${fresh[0].emoji} Unlocked: ${fresh[0].name}`, 3400);
    }, 1400);
  }

  rerender();
}

export function mount(root, rerender) {
  root.querySelector('#more')?.addEventListener('change', async e => {
    const files = [...e.target.files].slice(0, 8 - item.photos.length);
    if (!files.length) return;
    toast('Cleaning up…', 1200);
    for (const f of files) {
      try { item.photos.push(await ingest(f)); } catch { /* skip */ }
    }
    await saveItem(item);
    rerender();
  });

  root.addEventListener('input', e => {
    const f = e.target.dataset.f;
    if (!f) return;
    item[f] = f === 'price' ? (e.target.value === '' ? null : Number(e.target.value)) : e.target.value;
    persist();
  });
  root.addEventListener('change', e => {
    if (e.target.dataset.f) persist();
  });

  root.addEventListener('click', async e => {
    const g = e.target.closest('[data-go]');
    if (g) return go(g.dataset.go);

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;

    if (act === 'addphoto') return root.querySelector('#more').click();

    if (act === 'setprice') {
      item.price = Number(btn.dataset.v);
      await saveItem(item);
      return rerender();
    }

    if (act === 'copy') {
      const pack = buildPack(item, btn.dataset.p);
      const ok = await copy(pack.full);
      toast(ok ? `Copied for ${pack.platform.name} →` : 'Copy failed — select and copy manually.');
      // Copying is the moment they're about to post; offer the status flip for free.
      const l = item.listings[btn.dataset.p];
      if (ok && l.state === 'none') {
        item.listings[btn.dataset.p] = { ...l, state: 'posted', postedAt: Date.now() };
        await saveItem(item);
        setTimeout(rerender, 900);
      }
      return;
    }

    if (act === 'photos') {
      toast('Saving photos to your device…');
      return downloadPhotos(item);
    }

    if (act === 'cycle') {
      const id = btn.dataset.p;
      const l = item.listings[id];
      const next = NEXT_STATE[l.state];
      item.listings[id] = {
        ...l,
        state: next,
        postedAt: next === 'posted' ? Date.now() : l.postedAt,
      };
      if (next === 'sold' && !item.sale) {
        toast('Add the sale price below so it counts in The Ledger.');
        root.querySelector('#sellBox')?.setAttribute('open', '');
      }
      await saveItem(item);
      return rerender();
    }

    if (act === 'sell')   return markSold(root, rerender);

    if (act === 'unsell') {
      item.sale = null;
      item.status = 'listed';
      await saveItem(item);
      return rerender();
    }

    if (act === 'archive') {
      item.status = item.status === 'archived' ? 'draft' : 'archived';
      await saveItem(item);
      toast(item.status === 'archived' ? 'Filed under: gone, and good.' : 'Back in the closet.');
      return rerender();
    }

    if (act === 'delete') {
      if (!confirm('Delete this item and its photos? This cannot be undone.')) return;
      await deleteItem(item.id);
      toast('Deleted.');
      return go('#/closet');
    }
  });
}
