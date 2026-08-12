// Worth It? — photograph a pile, get one decision per item.
// This is the screen for the moment when you're standing in front of a closet
// with no idea where to start and no appetite for deciding.

import { blankItem, saveItem } from '../store.js';
import { ingest, blobToDataURL } from '../photos.js';
import { triage } from '../market.js';
import { esc, money, url, go, toast, working, empty } from '../ui.js';

let photos = [];
let result = null;
let phase = 'pick';        // pick | busy | done | error
let errorMsg = '';

const VERDICT = {
  sell:   { emoji: '💰', label: 'Sell it',   cls: 'v-sell' },
  donate: { emoji: '🫶', label: 'Donate it', cls: 'v-donate' },
  toss:   { emoji: '🗑️', label: 'Bin it',    cls: 'v-toss' },
};
const EFFORT = { easy: 'easy to sell', medium: 'a bit of work', fussy: 'genuinely annoying' };
const DEMAND = { hot: '🔥 in demand', steady: '· steady', slow: '· slow market' };

export function reset() { photos = []; result = null; phase = 'pick'; }

export function view() {
  if (phase === 'busy') {
    return working('Looking at your pile…', 'One verdict per item. No maybes.');
  }

  if (phase === 'error') {
    return `<header class="top"><h1>Hmm.</h1></header>
      <div class="card pink"><p style="margin:0 0 12px">${esc(errorMsg)}</p>
      <button class="btn-primary btn-block" data-act="back">Start over</button></div>`;
  }

  if (phase === 'done' && result) {
    const sell = result.items.filter(i => i.verdict === 'sell');
    const rest = result.items.filter(i => i.verdict !== 'sell');
    const potential = sell.reduce((n, i) => n + (Number(i.high) || 0), 0);
    const potentialLow = sell.reduce((n, i) => n + (Number(i.low) || 0), 0);

    return `
      <header class="top">
        <div>
          <h1>The verdict</h1>
          <p class="sub">${result.items.length} things · decided</p>
        </div>
      </header>

      <div class="card pink" style="text-align:center;padding:22px">
        <span class="eyebrow">Worth selling</span>
        <div class="figure pink" style="font-size:40px;margin:4px 0">
          ${money(potentialLow)}–${money(potential)}
        </div>
        <p class="note" style="margin:0">
          from ${sell.length} of ${result.items.length}. The other
          ${result.items.length - sell.length} aren't worth your afternoon.
        </p>
      </div>

      ${result.summary ? `<p class="note" style="margin:0 0 16px">${esc(result.summary)}</p>` : ''}

      ${sell.length ? `
        <h2>Sell these</h2>
        ${sell.map(card).join('')}
        <button class="btn btn-primary btn-block" data-act="makelistings" style="margin-top:6px">
          Turn all ${sell.length} into drafts →
        </button>
        <p class="note" style="text-align:center;margin-top:8px">
          Creates a draft for each. Photograph them properly one at a time later.
        </p>
      ` : ''}

      ${rest.length ? `
        <h2>Let these go</h2>
        ${rest.map(card).join('')}
        <div class="card sea">
          <p class="note" style="margin:0">
            That's ${rest.length} fewer things in your house and zero listings to write.
            Bag them up now while the decision is fresh.
          </p>
        </div>` : ''}

      <button class="btn btn-ghost btn-block" data-act="back" style="margin-top:14px">
        Triage another pile
      </button>`;
  }

  // --- pick
  return `
    <header class="top">
      <div>
        <h1>Worth It?</h1>
        <p class="sub">Point the camera at a pile. I'll decide, you don't have to.</p>
      </div>
    </header>

    ${photos.length ? `
      <div class="thumbstrip" style="margin-bottom:14px">
        ${photos.map((p, i) => `
          <div style="position:relative;flex:none">
            <img src="${url(p.blob)}" alt="">
            <button data-act="drop" data-i="${i}" aria-label="Remove"
              style="position:absolute;top:-6px;right:-6px;width:24px;height:24px;min-height:0;padding:0;
                     border-radius:99px;background:var(--ink);color:var(--paper);border:none">×</button>
          </div>`).join('')}
      </div>` : ''}

    <div class="stack">
      <button class="hero-btn" data-act="camera" style="background:var(--sea)">
        ${photos.length ? 'Another angle' : 'Photograph a pile'}
        <small>a shelf, a drawer, the chair with the clothes on it</small>
      </button>
      <button class="btn btn-ghost btn-block" data-act="library">Choose from photos</button>
    </div>

    ${photos.length ? `
      <button class="btn btn-primary btn-block" data-act="run"
              style="margin-top:16px;min-height:58px;font-size:17px">
        Decide for me →
      </button>` : ''}

    <div class="card flat" style="margin-top:22px">
      <h3>How it decides</h3>
      <p class="note" style="margin:0">
        Anything that won't clear about $15 after the hassle of photographing,
        listing, and shipping gets sent to the donate pile — because your hour is
        worth more than that. Bulky things get judged harder. Nothing gets a
        "maybe, keep it just in case."
      </p>
    </div>

    <input type="file" accept="image/*" capture="environment" id="cam" class="visually-hidden">
    <input type="file" accept="image/*" multiple id="lib" class="visually-hidden">`;
}

function card(i) {
  const v = VERDICT[i.verdict] || VERDICT.donate;
  const worth = i.verdict === 'sell' && i.high
    ? `${money(i.low)}–${money(i.high)}`
    : '';
  return `
    <div class="card flat verdict ${v.cls}">
      <div class="row" style="align-items:flex-start">
        <span style="font-size:22px;line-height:1.2">${v.emoji}</span>
        <div class="grow">
          <div class="row between" style="align-items:baseline;gap:8px">
            <b style="font-size:15px">${esc(i.name)}</b>
            ${worth ? `<span class="figure sea" style="font-size:17px;white-space:nowrap">${worth}</span>` : ''}
          </div>
          <p class="note" style="margin:3px 0 0">${esc(i.reason)}</p>
          ${i.verdict === 'sell' ? `
            <p class="note" style="margin:6px 0 0;font-size:12px">
              ${esc(EFFORT[i.effort] || '')} ${esc(DEMAND[i.demand] || '')}
              ${i.best_platform ? ` · best on ${esc(i.best_platform)}` : ''}
            </p>` : ''}
        </div>
      </div>
    </div>`;
}

async function addFiles(list, rerender) {
  const files = [...list].slice(0, 6 - photos.length);
  if (!files.length) return;
  toast('Cleaning up…', 1200);
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try { photos.push(await ingest(f)); } catch { /* skip */ }
  }
  rerender();
}

async function run(rerender) {
  phase = 'busy';
  rerender();
  try {
    const urls = [];
    for (const p of photos) urls.push(await blobToDataURL(p.blob));
    result = await triage(urls);
    phase = 'done';
  } catch (err) {
    errorMsg = err?.code === 'NO_KEY'
      ? 'This one needs a real API key — it has to actually look at your photos. Add one in Settings.'
      : (err?.message || 'Something went wrong.');
    phase = 'error';
  }
  rerender();
}

async function makeListings() {
  const sell = result.items.filter(i => i.verdict === 'sell');
  const hero = photos[0];
  for (const s of sell) {
    const it = blankItem();
    it.name = s.name;
    it.price = Math.round(((Number(s.low) || 0) + (Number(s.high) || 0)) / 2) || null;
    it.priceLow = Number(s.low) || null;
    it.priceHigh = Number(s.high) || null;
    it.description = s.reason || '';
    it.notes = `From a triage pile. ${s.reason || ''}`;
    // Carry the pile photo through so the draft isn't faceless in the closet grid.
    if (hero) it.photos = [{ ...hero, id: Math.random().toString(36).slice(2, 10) }];
    await saveItem(it);
  }
  toast(`${sell.length} drafts created.`, 2600);
  reset();
  go('#/closet');
}

export function mount(root, rerender) {
  root.querySelector('#cam')?.addEventListener('change', e => addFiles(e.target.files, rerender));
  root.querySelector('#lib')?.addEventListener('change', e => addFiles(e.target.files, rerender));

  root.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) return go(g.dataset.go);
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    switch (btn.dataset.act) {
      case 'camera':  root.querySelector('#cam').click(); break;
      case 'library': root.querySelector('#lib').click(); break;
      case 'drop':    photos.splice(Number(btn.dataset.i), 1); rerender(); break;
      case 'run':     run(rerender); break;
      case 'back':    reset(); rerender(); break;
      case 'makelistings': makeListings(); break;
    }
  });
}
