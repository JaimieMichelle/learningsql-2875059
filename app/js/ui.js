// ui.js — tiny shared helpers. No framework; views return HTML strings and
// wire themselves up with a mount() callback.

export const $ = (sel, root = document) => root.querySelector(sel);
export const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];

export const esc = s => String(s ?? '').replace(/[&<>"']/g, c =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

export const money = n => {
  if (n == null || n === '' || Number.isNaN(Number(n))) return '—';
  const v = Number(n);
  return '$' + (Math.abs(v) % 1 ? v.toFixed(2) : v.toFixed(0));
};

export const plural = (n, one, many) => `${n} ${n === 1 ? one : many || one + 's'}`;

export function ago(ts) {
  if (!ts) return '';
  const d = Math.floor((Date.now() - ts) / 86400000);
  if (d <= 0) return 'today';
  if (d === 1) return '1 day';
  if (d < 30) return `${d} days`;
  const m = Math.floor(d / 30);
  return m === 1 ? '1 mo' : `${m} mo`;
}

let toastTimer;
export function toast(msg, ms = 2200) {
  const old = $('.toast');
  if (old) old.remove();
  clearTimeout(toastTimer);
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = msg;
  el.setAttribute('role', 'status');
  document.body.appendChild(el);
  toastTimer = setTimeout(() => el.remove(), ms);
}

export function go(path) { location.hash = path; }

export function working(line, sub = '') {
  return `<div class="working">
    <div class="orb"></div>
    <p>${esc(line)}</p>
    ${sub ? `<p class="note">${esc(sub)}</p>` : ''}
  </div>`;
}

export function empty(icon, title, sub, action = '') {
  return `<div class="empty">
    <div class="big">${icon}</div>
    <p style="font-family:var(--serif);font-size:19px;color:var(--ink);margin:0 0 6px">${esc(title)}</p>
    <p class="note" style="max-width:34ch;margin:0 auto 16px">${esc(sub)}</p>
    ${action}
  </div>`;
}

/** Keep object URLs alive for the current view only, then release them. */
const urls = new Set();
export function url(blob) {
  const u = URL.createObjectURL(blob);
  urls.add(u);
  return u;
}
export function releaseURLs() {
  for (const u of urls) URL.revokeObjectURL(u);
  urls.clear();
}

/** Debounced autosave — every field saves itself, nothing is ever "submitted". */
export function autosave(fn, ms = 400) {
  let t;
  return (...args) => {
    clearTimeout(t);
    t = setTimeout(() => fn(...args), ms);
  };
}
