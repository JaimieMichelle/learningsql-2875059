// store.js — all persistence. IndexedDB for items + photos, localStorage for tiny settings.
// Everything lives on this device. Nothing is uploaded except photos you send to the AI.

const DB_NAME = 'sundry';
const DB_VERSION = 1;
const ITEMS = 'items';

let _db = null;

function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ITEMS)) {
        const s = db.createObjectStore(ITEMS, { keyPath: 'id' });
        s.createIndex('status', 'status');
        s.createIndex('createdAt', 'createdAt');
      }
    };
    req.onsuccess = () => { _db = req.result; resolve(_db); };
    req.onerror = () => reject(req.error);
  });
}

function tx(mode, fn) {
  return openDB().then(db => new Promise((resolve, reject) => {
    const t = db.transaction(ITEMS, mode);
    const store = t.objectStore(ITEMS);
    let out;
    try { out = fn(store); } catch (e) { reject(e); return; }
    t.oncomplete = () => resolve(out && out.result !== undefined ? out.result : out);
    t.onerror = () => reject(t.error);
  }));
}

export const uid = () =>
  Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

// ---------------------------------------------------------------- item shape

export const PLATFORM_IDS = ['depop', 'poshmark', 'facebook', 'ebay', 'mercari', 'instagram'];

// Per-platform listing state. This is the "status board" — one tap per chip.
export const LISTING_STATES = ['none', 'posted', 'sold'];

export function blankItem() {
  const listings = {};
  for (const p of PLATFORM_IDS) listings[p] = { state: 'none', postedAt: null, url: '' };
  return {
    id: uid(),
    status: 'draft',            // draft | listed | sold | archived
    createdAt: Date.now(),
    updatedAt: Date.now(),
    photos: [],                 // [{ id, blob, w, h, enhanced:bool }]
    ai: null,                   // raw analysis object from ai.js
    // editable fields (seeded from ai, user can override — never required)
    name: '',
    brand: '',
    category: '',
    condition: '',
    size: '',
    price: null,
    priceLow: null,
    priceHigh: null,
    description: '',
    tags: [],
    packs: null,                // per-platform copy
    listings,                   // per-platform status board
    costBasis: null,
    sale: null,                 // { price, platform, fees, shipping, date }
    notes: '',
  };
}

// ------------------------------------------------------------------- queries

export async function allItems() {
  const rows = await tx('readonly', s => s.getAll());
  return (rows || []).sort((a, b) => b.updatedAt - a.updatedAt);
}

export async function getItem(id) {
  return tx('readonly', s => s.get(id));
}

export async function saveItem(item) {
  item.updatedAt = Date.now();
  await tx('readwrite', s => s.put(item));
  return item;
}

export async function deleteItem(id) {
  return tx('readwrite', s => s.delete(id));
}

// Roll the top-level status up from the per-platform board so the two can't drift.
export function deriveStatus(item) {
  if (item.status === 'archived') return 'archived';
  if (item.sale) return 'sold';
  const states = PLATFORM_IDS.map(p => item.listings[p]?.state);
  if (states.includes('sold')) return 'sold';
  if (states.includes('posted')) return 'listed';
  return 'draft';
}

// ------------------------------------------------------------------ settings

const SKEY = 'sundry.settings';
const DEFAULTS = {
  apiKey: '',
  currency: 'USD',
  defaultShipping: 0,
  feeRate: 0.13,        // rough blended platform + payment fee, editable
  staleDays: 14,        // nudge threshold
  theme: 'system',
};

export function settings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(SKEY) || '{}') }; }
  catch { return { ...DEFAULTS }; }
}

export function saveSettings(patch) {
  const next = { ...settings(), ...patch };
  localStorage.setItem(SKEY, JSON.stringify(next));
  return next;
}

// --------------------------------------------------------------------- money

export function netOf(item, s = settings()) {
  if (!item.sale) return 0;
  const price = Number(item.sale.price) || 0;
  const fees = item.sale.fees != null ? Number(item.sale.fees) : price * s.feeRate;
  const ship = Number(item.sale.shipping) || 0;
  const cost = Number(item.costBasis) || 0;
  return price - fees - ship - cost;
}

export function stats(items, s = settings()) {
  const sold = items.filter(i => i.sale);
  const gross = sold.reduce((n, i) => n + (Number(i.sale.price) || 0), 0);
  const net = sold.reduce((n, i) => n + netOf(i, s), 0);

  const days = sold
    .map(i => (new Date(i.sale.date).getTime() - i.createdAt) / 86400000)
    .filter(d => Number.isFinite(d) && d >= 0);
  const avgDays = days.length ? days.reduce((a, b) => a + b, 0) / days.length : null;

  const byPlatform = {};
  for (const i of sold) {
    const p = i.sale.platform || 'other';
    byPlatform[p] = byPlatform[p] || { count: 0, gross: 0, net: 0 };
    byPlatform[p].count++;
    byPlatform[p].gross += Number(i.sale.price) || 0;
    byPlatform[p].net += netOf(i, s);
  }

  const now = new Date();
  const thisMonth = sold.filter(i => {
    const d = new Date(i.sale.date);
    return d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth();
  });

  return {
    total: items.length,
    drafts: items.filter(i => deriveStatus(i) === 'draft').length,
    listed: items.filter(i => deriveStatus(i) === 'listed').length,
    soldCount: sold.length,
    gross, net, avgDays, byPlatform,
    monthNet: thisMonth.reduce((n, i) => n + netOf(i, s), 0),
    monthCount: thisMonth.length,
  };
}

// Items sitting posted too long with nothing to show for it.
export function staleItems(items, s = settings()) {
  const cutoff = Date.now() - s.staleDays * 86400000;
  const out = [];
  for (const i of items) {
    if (i.sale || i.status === 'archived') continue;
    for (const p of PLATFORM_IDS) {
      const l = i.listings[p];
      if (l?.state === 'posted' && l.postedAt && l.postedAt < cutoff) {
        out.push({ item: i, platform: p, days: Math.floor((Date.now() - l.postedAt) / 86400000) });
      }
    }
  }
  return out.sort((a, b) => b.days - a.days);
}

// ------------------------------------------------------------ backup / restore

const blobToDataURL = blob => new Promise(res => {
  const r = new FileReader();
  r.onload = () => res(r.result);
  r.readAsDataURL(blob);
});

const dataURLToBlob = async url => (await fetch(url)).blob();

export async function exportAll() {
  const items = await allItems();
  const out = [];
  for (const it of items) {
    const photos = [];
    for (const p of it.photos) {
      photos.push({ ...p, blob: undefined, data: await blobToDataURL(p.blob) });
    }
    out.push({ ...it, photos });
  }
  return JSON.stringify({ version: 1, exportedAt: Date.now(), items: out }, null, 2);
}

export async function importAll(json, { replace = false } = {}) {
  const parsed = JSON.parse(json);
  if (!parsed.items) throw new Error('That file does not look like a Sundry backup.');
  if (replace) {
    const existing = await allItems();
    for (const i of existing) await deleteItem(i.id);
  }
  let n = 0;
  for (const raw of parsed.items) {
    const photos = [];
    for (const p of raw.photos || []) {
      if (!p.data) continue;
      photos.push({ id: p.id, w: p.w, h: p.h, enhanced: p.enhanced, blob: await dataURLToBlob(p.data) });
    }
    await saveItem({ ...blankItem(), ...raw, photos });
    n++;
  }
  return n;
}
