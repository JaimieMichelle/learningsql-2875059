import { settings, saveSettings, exportAll, importAll, allItems } from '../store.js';
import { testKey } from '../ai.js';
import { PLATFORMS } from '../platforms.js';
import { esc, go, toast, plural } from '../ui.js';

let testing = false;
let testResult = null;

export async function view() {
  const s = settings();
  const items = await allItems();
  const masked = s.apiKey ? s.apiKey.slice(0, 11) + '…' + s.apiKey.slice(-4) : '';

  return `
    <header class="top">
      <div>
        <h1>Settings</h1>
        <p class="sub">${plural(items.length, 'thing')} stored on this device.</p>
      </div>
    </header>

    <h2>Claude</h2>
    <div class="card">
      <label class="field">
        <span>Anthropic API key</span>
        <input type="password" data-f="apiKey" value="${esc(s.apiKey)}"
               placeholder="sk-ant-…" autocomplete="off" spellcheck="false">
      </label>
      ${masked ? `<p class="note" style="margin:-6px 0 10px">Using ${esc(masked)}</p>` : ''}
      <div class="row">
        <button class="btn-sm btn-sea grow" data-act="test" ${testing ? 'disabled' : ''}>
          ${testing ? 'Checking…' : 'Test the key'}
        </button>
        ${s.apiKey ? `<button class="btn-sm btn-ghost" data-act="clearkey">Remove</button>` : ''}
      </div>
      ${testResult ? `<p class="note" style="margin:10px 0 0;color:${testResult.ok ? 'var(--sea-deep)' : 'var(--rust)'}">
        ${testResult.ok ? '✓ Working.' : '✕ ' + esc(testResult.message)}
      </p>` : ''}
      <p class="note" style="margin:12px 0 0">
        Get one at <a href="https://console.anthropic.com/settings/keys" target="_blank" rel="noopener">console.anthropic.com</a>.
        It's stored only on this device and sent only to Anthropic. A listing costs
        a few cents.
      </p>
    </div>

    <h2>Your numbers</h2>
    <div class="card">
      <label class="field">
        <span>Platform fees — used to work out what you actually cleared</span>
        <select data-f="feeRate">
          ${[
            [0, 'None (local pickup only)'],
            [0.10, '10%'],
            [0.13, '13% — typical blended rate'],
            [0.20, '20% — Poshmark on items over $15'],
          ].map(([v, l]) => `<option value="${v}" ${Number(s.feeRate) === v ? 'selected' : ''}>${l}</option>`).join('')}
        </select>
      </label>
      <label class="field">
        <span>Typical shipping you pay</span>
        <input type="number" inputmode="decimal" data-f="defaultShipping" value="${s.defaultShipping || ''}" placeholder="0">
      </label>
      <label class="field" style="margin-bottom:0">
        <span>Nudge me about a listing after</span>
        <select data-f="staleDays">
          ${[7, 14, 21, 30].map(d => `<option value="${d}" ${Number(s.staleDays) === d ? 'selected' : ''}>${d} days</option>`).join('')}
        </select>
      </label>
    </div>

    <h2>Connections</h2>
    <div class="card flat">
      <p class="note" style="margin:0 0 14px">
        Only eBay publishes an API that lets an outside app read your listings.
        The rest don't — so Sundry tracks those with the tap-once status board
        instead of pretending to sync.
      </p>
      ${PLATFORMS.map(p => `
        <div class="row between" style="padding:9px 0;border-top:1px solid var(--line)">
          <span>${p.emoji} <b style="font-size:14px">${esc(p.name)}</b></span>
          <span class="pip ${p.connectable ? 'listed' : 'draft'}">
            ${p.connectable ? 'connectable' : 'manual only'}
          </span>
        </div>`).join('')}
      <p class="note" style="margin:14px 0 0">
        An eBay connection needs a developer account and app approval from eBay.
        Say the word and it can be wired in.
      </p>
    </div>

    <h2>Look</h2>
    <div class="card">
      <label class="field" style="margin-bottom:0">
        <span>Theme</span>
        <select data-f="theme">
          <option value="system" ${s.theme === 'system' ? 'selected' : ''}>Match my phone</option>
          <option value="light" ${s.theme === 'light' ? 'selected' : ''}>Always light</option>
          <option value="dark" ${s.theme === 'dark' ? 'selected' : ''}>Always dark</option>
        </select>
      </label>
    </div>

    <h2>Your data</h2>
    <div class="card">
      <p class="note" style="margin:0 0 12px">
        Everything lives in this browser — no account, no server. Which also means
        clearing your browser data would wipe it. Back up now and then.
      </p>
      <div class="row">
        <button class="btn-sm btn-sea grow" data-act="export">Download backup</button>
        <button class="btn-sm btn-ghost grow" data-act="import">Restore</button>
      </div>
      <input type="file" accept="application/json" id="restore" class="visually-hidden">
    </div>

    <div class="card flat">
      <button class="btn-sm btn-ghost btn-block" data-act="wipe" style="color:var(--rust)">
        Delete everything
      </button>
    </div>

    <p class="note" style="text-align:center;margin:24px 0">
      Sundry · sell anything · made for one person in particular
    </p>
  `;
}

export function mount(root, rerender) {
  root.addEventListener('input', e => {
    const f = e.target.dataset.f;
    if (!f) return;
    let v = e.target.value;
    if (f === 'feeRate' || f === 'defaultShipping' || f === 'staleDays') v = Number(v);
    saveSettings({ [f]: v });
    if (f === 'theme') applyTheme();
  });

  root.addEventListener('change', e => {
    if (e.target.dataset.f === 'theme') applyTheme();
  });

  root.querySelector('#restore')?.addEventListener('change', async e => {
    const file = e.target.files[0];
    if (!file) return;
    try {
      const n = await importAll(await file.text(), { replace: false });
      toast(`Restored ${plural(n, 'item')}.`);
      rerender();
    } catch (err) {
      toast(err.message || 'That file could not be read.');
    }
  });

  root.addEventListener('click', async e => {
    const g = e.target.closest('[data-go]');
    if (g) return go(g.dataset.go);
    const btn = e.target.closest('[data-act]');
    if (!btn) return;

    switch (btn.dataset.act) {
      case 'test': {
        const key = settings().apiKey;
        if (!key) return toast('Paste a key first.');
        testing = true; testResult = null; await rerender();
        testResult = await testKey(key);
        testing = false; rerender();
        break;
      }
      case 'clearkey':
        saveSettings({ apiKey: '' });
        testResult = null;
        toast('Key removed.');
        rerender();
        break;
      case 'export': {
        toast('Building your backup…');
        const json = await exportAll();
        const a = document.createElement('a');
        a.href = URL.createObjectURL(new Blob([json], { type: 'application/json' }));
        a.download = `sundry-backup-${new Date().toISOString().slice(0, 10)}.json`;
        a.click();
        URL.revokeObjectURL(a.href);
        break;
      }
      case 'import':
        root.querySelector('#restore').click();
        break;
      case 'wipe':
        if (!confirm('Delete every item, photo, and sale on this device? There is no undo.')) return;
        if (!confirm('Really sure? Download a backup first if you might regret this.')) return;
        indexedDB.deleteDatabase('sundry');
        localStorage.clear();
        toast('Gone.');
        setTimeout(() => location.reload(), 900);
        break;
    }
  });
}

export function applyTheme() {
  const t = settings().theme;
  if (t === 'system') document.documentElement.removeAttribute('data-theme');
  else document.documentElement.setAttribute('data-theme', t);
}
