// main.js — hash router and app shell. Every view exports view() -> HTML string
// and mount(root, rerender) to wire itself up.

import { releaseURLs } from './ui.js';
import { applyTheme } from './views/settings.js';

import * as home from './views/home.js';
import * as capture from './views/capture.js';
import * as item from './views/item.js';
import * as closet from './views/closet.js';
import * as triage from './views/triage.js';
import * as radar from './views/radar.js';
import * as money from './views/money.js';
import * as settingsView from './views/settings.js';

const app = document.getElementById('app');
const nav = document.getElementById('tabs');

const TABS = [
  ['#/',        '＋', 'Add'],
  ['#/closet',  '🧺', 'Closet'],
  ['#/worth',   '⚖️', 'Worth It?'],
  ['#/radar',   '📡', 'Radar'],
  ['#/money',   '💸', 'Ledger'],
];

function parse() {
  const raw = location.hash.slice(1) || '/';
  const [path, qs] = raw.split('?');
  const params = Object.fromEntries(new URLSearchParams(qs || ''));
  return { parts: path.split('/').filter(Boolean), params };
}

function resolve() {
  const { parts, params } = parse();
  switch (parts[0]) {
    case undefined: return { mod: home, args: [] };
    case 'new':     return { mod: capture, args: [] };
    case 'item':    return { mod: item, args: [parts[1], params] };
    case 'closet':  return { mod: closet, args: [] };
    case 'worth':   return { mod: triage, args: [] };
    case 'radar':   return { mod: radar, args: [] };
    case 'money':   return { mod: money, args: [] };
    case 'settings':return { mod: settingsView, args: [] };
    default:        return { mod: home, args: [] };
  }
}

let current = null;

async function render(scrollTop = false) {
  const { mod, args } = resolve();

  // Object URLs from the outgoing view are dead now.
  if (current !== mod) releaseURLs();
  current = mod;

  const rerender = () => render(false);

  // Render into a fresh node every time. Views attach delegated listeners in
  // mount(), so reusing one container would stack a new listener on every
  // render and make a single tap fire two, then three, then four times.
  const host = document.createElement('div');
  host.innerHTML = await mod.view(...args);
  app.replaceChildren(host);
  mod.mount?.(host, rerender);

  paintNav();
  if (scrollTop) window.scrollTo(0, 0);
}

function paintNav() {
  const path = '#' + (location.hash.slice(1).split('?')[0] || '/');
  nav.innerHTML = TABS.map(([href, ico, label]) => `
    <a href="${href}" ${href === path ? 'aria-current="page"' : ''}>
      <span class="ico">${ico}</span>${label}
    </a>`).join('') + `
    <a href="#/settings" ${path === '#/settings' ? 'aria-current="page"' : ''}>
      <span class="ico">⚙️</span>You
    </a>`;
}

// New-thing capture and pile triage hold photos in memory; leaving the screen
// should discard them rather than resurrect a half-finished pile later.
let lastPath = location.hash;
window.addEventListener('hashchange', () => {
  const from = lastPath.split('?')[0];
  const to = location.hash.split('?')[0];
  if (from === '#/new' && to !== '#/new') capture.reset();
  if (from === '#/worth' && to !== '#/worth') triage.reset();
  lastPath = location.hash;
  render(true);
});

applyTheme();
render(true);

if ('serviceWorker' in navigator && location.protocol !== 'file:') {
  navigator.serviceWorker.register('./sw.js').catch(() => {});
}
