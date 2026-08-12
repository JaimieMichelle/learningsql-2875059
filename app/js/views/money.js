// The Ledger — the reward screen. Money on top, trophy case underneath,
// and a count of things that no longer live in your house.

import { allItems, stats, settings, netOf, deriveStatus } from '../store.js';
import { byId, PLATFORMS } from '../platforms.js';
import { evaluate, equivalent } from '../badges.js';
import { esc, money, go, plural, url } from '../ui.js';

let _items = [];

export async function view() {
  const s = settings();
  const items = await allItems();
  _items = items;
  const st = stats(items, s);
  const { counters: c, earned, locked, next } = evaluate(items, s);

  const sold = items.filter(i => i.sale)
    .sort((a, b) => new Date(b.sale.date) - new Date(a.sale.date));

  const equiv = equivalent(st.net);

  const platformRows = Object.entries(st.byPlatform)
    .sort((a, b) => b[1].net - a[1].net);

  return `
    <header class="top">
      <div>
        <h1>The Ledger</h1>
        <p class="sub">Everything you've turned back into money.</p>
      </div>
    </header>

    <div class="card pink" style="text-align:center;padding:26px 18px">
      <span class="eyebrow">Net, all time</span>
      <div class="figure pink" id="bigNumber"
           style="font-size:52px;margin:6px 0 2px">${money(st.net)}</div>
      ${equiv ? `<p class="note" style="margin:0;font-style:italic">${esc(equiv)}</p>` : ''}
      <div class="row" style="justify-content:center;gap:20px;margin-top:16px">
        <div>
          <div class="figure sea" style="font-size:22px">${st.soldCount}</div>
          <div class="eyebrow">sold</div>
        </div>
        <div>
          <div class="figure sea" style="font-size:22px">${c.gone}</div>
          <div class="eyebrow">out of the house</div>
        </div>
        <div>
          <div class="figure sea" style="font-size:22px">${money(st.gross)}</div>
          <div class="eyebrow">gross</div>
        </div>
      </div>
    </div>

    <div class="stat-grid">
      <div class="stat">
        <span class="eyebrow">This month</span>
        <div class="figure pink" style="font-size:26px">${money(st.monthNet)}</div>
        <div class="note">${plural(st.monthCount, 'sale')}</div>
      </div>
      <div class="stat">
        <span class="eyebrow">Avg. days to sell</span>
        <div class="figure sea" style="font-size:26px">${st.avgDays != null ? Math.round(st.avgDays) : '—'}</div>
        <div class="note">${st.avgDays != null ? 'from listing to sold' : 'no sales yet'}</div>
      </div>
    </div>

    <h2>Trophy case</h2>
    ${next ? `
      <div class="card sea">
        <div class="row">
          <span style="font-size:26px;filter:grayscale(1);opacity:.5">${next.emoji}</span>
          <div class="grow">
            <b style="font-size:14px">Next: ${esc(next.name)}</b>
            <div class="note">${esc(next.hint)}</div>
          </div>
        </div>
        <div class="meter" style="margin-top:10px">
          <span style="width:${Math.round(next.pct * 100)}%"></span>
        </div>
        <div class="note" style="margin-top:5px;text-align:right">
          ${next.money ? money(next.have) : Math.floor(next.have)} / ${next.money ? money(next.need) : next.need}
        </div>
      </div>` : `
      <div class="card sea"><p class="note" style="margin:0">
        Every badge earned. Genuinely, well done.
      </p></div>`}

    <div class="trophy-case">
      ${earned.map(b => `
        <div class="trophy earned" title="${esc(b.hint)}">
          <span class="t-emoji">${b.emoji}</span>
          <span class="t-name">${esc(b.name)}</span>
        </div>`).join('')}
      ${locked.map(b => `
        <div class="trophy" title="${esc(b.hint)}">
          <span class="t-emoji">${b.emoji}</span>
          <span class="t-name">${esc(b.name)}</span>
        </div>`).join('')}
    </div>

    ${platformRows.length ? `
      <h2>Where it actually sold</h2>
      <div class="card flat">
        ${platformRows.map(([id, v]) => {
          const p = byId(id);
          const top = platformRows[0][1].net || 1;
          return `
          <div style="margin-bottom:12px">
            <div class="row between" style="margin-bottom:5px">
              <b style="font-size:14px">${p?.emoji || '🏷️'} ${esc(p?.name || id)}</b>
              <span class="note">${plural(v.count, 'sale')} · <b>${money(v.net)}</b></span>
            </div>
            <div class="meter"><span style="width:${Math.max(6, Math.round((v.net / top) * 100))}%"></span></div>
          </div>`;
        }).join('')}
        <p class="note" style="margin:0">
          Net, after the ${Math.round(settings().feeRate * 100)}% fee estimate and shipping.
        </p>
      </div>` : ''}

    <h2>Sold</h2>
    ${sold.length ? sold.map(i => `
      <div class="card flat">
        <div class="row">
          ${i.photos[0] ? `<img src="${url(i.photos[0].blob)}" alt=""
            style="width:48px;height:48px;border-radius:9px;object-fit:cover;flex:none">` : ''}
          <div class="grow">
            <b style="font-size:14px">${esc(i.name || 'Untitled')}</b>
            <div class="note">
              ${esc(byId(i.sale.platform)?.name || i.sale.platform || 'somewhere')} ·
              ${new Date(i.sale.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' })}
            </div>
          </div>
          <div style="text-align:right">
            <div class="figure pink" style="font-size:19px">${money(netOf(i, s))}</div>
            <div class="note">of ${money(i.sale.price)}</div>
          </div>
        </div>
      </div>`).join('')
    : `<div class="card flat"><p class="note" style="margin:0">
         Nothing sold yet. The first one is the hard one.
       </p></div>`}

    <button class="btn btn-ghost btn-block" data-act="csv" style="margin-top:14px">
      Export sales as CSV
    </button>
  `;
}

function csv() {
  const s = settings();
  const rows = [['Item', 'Category', 'Brand', 'Platform', 'Date', 'Sale price', 'Fees', 'Shipping', 'Cost', 'Net']];
  for (const i of _items.filter(x => x.sale)) {
    const fees = i.sale.fees != null ? Number(i.sale.fees) : (Number(i.sale.price) || 0) * s.feeRate;
    rows.push([
      i.name, i.category, i.brand,
      byId(i.sale.platform)?.name || i.sale.platform || '',
      i.sale.date,
      Number(i.sale.price) || 0,
      fees.toFixed(2),
      Number(i.sale.shipping) || 0,
      Number(i.costBasis) || 0,
      netOf(i, s).toFixed(2),
    ]);
  }
  const text = rows
    .map(r => r.map(v => `"${String(v ?? '').replace(/"/g, '""')}"`).join(','))
    .join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
  a.download = `sundry-sales-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

export function mount(root) {
  // Count the headline number up — small thing, but it makes the screen feel earned.
  const el = root.querySelector('#bigNumber');
  if (el) {
    const target = Number(el.textContent.replace(/[^0-9.]/g, '')) || 0;
    if (target > 0 && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const start = performance.now(), dur = 750;
      const step = now => {
        const t = Math.min(1, (now - start) / dur);
        if (t >= 1) { el.textContent = money(target); return; }   // land exactly on the real figure
        el.textContent = money(target * (1 - Math.pow(1 - t, 3)));
        requestAnimationFrame(step);
      };
      el.textContent = '$0';
      requestAnimationFrame(step);
    }
  }

  root.addEventListener('click', e => {
    const g = e.target.closest('[data-go]');
    if (g) return go(g.dataset.go);
    if (e.target.closest('[data-act="csv"]')) csv();
  });
}
