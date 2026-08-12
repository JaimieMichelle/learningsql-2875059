import { allItems, deriveStatus } from '../store.js';
import { tile } from './home.js';
import { esc, go, empty, plural } from '../ui.js';

let filter = 'all';
let query = '';
let cache = [];

const FILTERS = [
  ['all', 'Everything'],
  ['draft', 'Drafts'],
  ['listed', 'Live'],
  ['sold', 'Sold'],
  ['archived', 'Gone'],
];

function matches(item) {
  const st = deriveStatus(item);
  if (filter !== 'all' && st !== filter) return false;
  if (!query) return true;
  const hay = [item.name, item.brand, item.category, item.description, ...(item.tags || [])]
    .join(' ').toLowerCase();
  return hay.includes(query.toLowerCase());
}

export async function view() {
  cache = await allItems();
  const shown = cache.filter(matches);
  const counts = Object.fromEntries(
    FILTERS.map(([id]) => [id, id === 'all' ? cache.length : cache.filter(i => deriveStatus(i) === id).length])
  );

  return `
    <header class="top">
      <div>
        <h1>The Closet</h1>
        <p class="sub">${plural(cache.length, 'thing')} · ${counts.listed} live</p>
      </div>
    </header>

    <input type="text" data-f="q" value="${esc(query)}" placeholder="Search your stuff…"
           style="margin-bottom:12px">

    <div class="row wrap" style="gap:6px;margin-bottom:16px">
      ${FILTERS.map(([id, label]) => `
        <button class="btn-sm ${filter === id ? 'btn-sea' : 'btn-ghost'}" data-filter="${id}">
          ${label}${counts[id] ? ` <span style="opacity:.7">${counts[id]}</span>` : ''}
        </button>`).join('')}
    </div>

    ${shown.length
      ? `<div class="grid">${shown.map(tile).join('')}</div>`
      : cache.length
        ? empty('🍃', 'Nothing here', 'Try another filter, or clear the search.')
        : empty('📷', 'Empty closet', 'Photograph the first thing you want gone.',
            `<button class="btn btn-primary" data-go="#/new">Sell something</button>`)}
  `;
}

export function mount(root, rerender) {
  root.addEventListener('input', e => {
    if (e.target.dataset.f === 'q') {
      query = e.target.value;
      const pos = e.target.selectionStart;
      rerender().then(() => {
        const next = document.querySelector('[data-f="q"]');
        if (next) { next.focus(); next.setSelectionRange(pos, pos); }
      });
    }
  });

  root.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) return go(g.dataset.go);
    const f = e.target.closest('[data-filter]');
    if (f) { filter = f.dataset.filter; rerender(); }
  });
}
