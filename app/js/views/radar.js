// Market Radar — what's actually moving right now, from live web search rather
// than the model's memory. Weighted toward the categories already in your closet.

import { allItems, settings } from '../store.js';
import { radar, renderRadar, cachedRadar, cacheRadar } from '../market.js';
import { esc, go, toast, working } from '../ui.js';

let state = null;      // { text, at, stale }
let phase = 'idle';    // idle | busy | error
let errorMsg = '';

export async function view() {
  if (phase === 'busy') {
    return working('Searching the market…', 'Reading current sold prices and demand. Takes about a minute.');
  }

  if (state === null) state = cachedRadar();
  const hasKey = Boolean(settings().apiKey);
  const age = state ? Math.round((Date.now() - state.at) / 3600000) : null;

  return `
    <header class="top">
      <div>
        <h1>Market Radar</h1>
        <p class="sub">What's moving in resale right now.</p>
      </div>
    </header>

    ${phase === 'error' ? `
      <div class="card pink"><p style="margin:0">${esc(errorMsg)}</p></div>` : ''}

    ${!hasKey ? `
      <div class="card pink">
        <h3 style="margin-bottom:4px">Needs a key</h3>
        <p class="note" style="margin:0 0 10px">
          This one searches the live web, so it needs your Anthropic API key.
        </p>
        <button class="btn-sm btn-primary" data-go="#/settings">Add key</button>
      </div>` : ''}

    ${state ? `
      <div class="card">
        ${renderRadar(state.text)}
      </div>
      <p class="note" style="text-align:center">
        Checked ${age < 1 ? 'just now' : age === 1 ? '1 hour ago' : `${age} hours ago`}${state.stale ? ' · worth refreshing' : ''}
      </p>
      <button class="btn ${state.stale ? 'btn-primary' : 'btn-ghost'} btn-block" data-act="run" style="margin-top:10px">
        Check again
      </button>
    ` : `
      <div class="card flat">
        <p class="note" style="margin:0 0 14px">
          Claude searches current resale listings and sold prices, then reports back:
          what's selling, what's oversaturated, what to list this month while the
          season is right, and which platform each category actually moves on.
        </p>
        <button class="btn btn-sea btn-block" data-act="run" ${hasKey ? '' : 'disabled'}>
          Scan the market
        </button>
      </div>
    `}

    <div class="card sea" style="margin-top:16px">
      <h3>Why this matters</h3>
      <p class="note" style="margin:0">
        Listing the right thing in the right week is worth more than listing twice
        as much stuff. If something here matches what's in your closet, photograph
        that first.
      </p>
    </div>
  `;
}

async function run(rerender) {
  phase = 'busy';
  await rerender();
  try {
    const items = await allItems();
    const categories = [...new Set(items.map(i => i.category).filter(Boolean))].slice(0, 6);
    const r = await radar({ categories });
    if (!r.text) throw new Error('Came back empty. Try again.');
    state = r;
    cacheRadar(r);
    phase = 'idle';
    toast('Fresh off the wire.');
  } catch (err) {
    errorMsg = err?.code === 'NO_KEY'
      ? 'Add your Anthropic API key in Settings to use the radar.'
      : (err?.message || 'Could not reach the market.');
    phase = 'error';
  }
  rerender();
}

export function mount(root, rerender) {
  root.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) return go(g.dataset.go);
    if (e.target.closest('[data-act="run"]')) run(rerender);
  });
}
