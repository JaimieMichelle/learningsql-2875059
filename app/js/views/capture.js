// The whole point of the app compressed into one screen: pick photos, and it's done.
// No form. The only optional input is a five-second voice-of-god note.

import { blankItem, saveItem, settings } from '../store.js';
import { ingest, blobToDataURL } from '../photos.js';
import { analyze, AIError } from '../ai.js';
import { esc, url, go, toast, working } from '../ui.js';

let photos = [];
let note = '';
let phase = 'pick';        // pick | busy | error
let errorMsg = '';
let retryable = false;

export function reset() { photos = []; note = ''; phase = 'pick'; errorMsg = ''; }

export function view() {
  if (phase === 'busy') {
    return working(
      'Reading your photos…',
      'Identifying it, pricing it, and writing six listings. About 20 seconds.'
    );
  }

  if (phase === 'error') {
    return `
      <header class="top"><h1>Hmm.</h1></header>
      <div class="card pink">
        <p style="margin:0 0 12px">${esc(errorMsg)}</p>
        <div class="row">
          ${retryable ? `<button class="btn-primary grow" data-act="retry">Try again</button>` : ''}
          <button class="btn-ghost grow" data-act="manual">Fill it in myself</button>
        </div>
      </div>
      <button class="btn-quiet" data-go="#/">Back</button>`;
  }

  return `
    <header class="top">
      <div>
        <h1>New thing</h1>
        <p class="sub">Photos are the only step. Everything else is automatic.</p>
      </div>
    </header>

    ${photos.length ? `
      <div class="thumbstrip" style="margin-bottom:14px">
        ${photos.map((p, i) => `
          <div style="position:relative;flex:none">
            <img src="${url(p.blob)}" alt="photo ${i + 1}">
            <button data-act="drop" data-i="${i}" aria-label="Remove photo"
              style="position:absolute;top:-6px;right:-6px;width:24px;height:24px;min-height:0;padding:0;
                     border-radius:99px;background:var(--ink);color:var(--paper);border:none;font-size:13px">×</button>
          </div>`).join('')}
      </div>` : ''}

    <div class="stack">
      <button class="hero-btn" data-act="camera">
        ${photos.length ? 'Add another' : 'Take a photo'}
        <small>${photos.length ? `${photos.length} so far` : 'the first one is the one that sells it'}</small>
      </button>
      <button class="btn btn-ghost btn-block" data-act="library">Choose from photos</button>
    </div>

    ${photos.length ? `
      <button class="btn btn-sea btn-block" data-act="run" style="margin-top:16px;min-height:58px;font-size:17px">
        Do the rest →
      </button>` : ''}

    <hr class="divider">

    <details class="pack">
      <summary>Want to tell it anything? <span class="note">optional</span></summary>
      <div class="body">
        <p class="note" style="margin:0 0 10px">
          Ramble. "from Target, tiny stain on the back, paid $40." It folds that in.
          Skipping this is completely fine.
        </p>
        <textarea data-field="note" placeholder="Anything the camera can't see…"
          style="min-height:80px">${esc(note)}</textarea>
      </div>
    </details>

    <p class="note" style="text-align:center;margin-top:20px">
      Photos are cleaned up on your phone before anything leaves it.
    </p>

    <input type="file" accept="image/*" capture="environment" id="cam" class="visually-hidden">
    <input type="file" accept="image/*" multiple id="lib" class="visually-hidden">
  `;
}

async function addFiles(fileList, rerender) {
  const files = [...fileList].slice(0, 8 - photos.length);
  if (!files.length) return;
  toast(files.length > 1 ? `Cleaning up ${files.length} photos…` : 'Cleaning up…', 1400);
  for (const f of files) {
    if (!f.type.startsWith('image/')) continue;
    try { photos.push(await ingest(f)); }
    catch { toast('Could not read that photo.'); }
  }
  rerender();
}

async function run(rerender) {
  phase = 'busy';
  rerender();

  const item = blankItem();
  item.photos = photos;
  item.notes = note;

  try {
    const urls = [];
    for (const p of photos.slice(0, 4)) urls.push(await blobToDataURL(p.blob));

    const ai = await analyze(urls, { note: note || undefined });

    item.ai = ai;
    item.name = ai.item_name || '';
    item.brand = ai.brand || '';
    item.category = ai.category || '';
    item.condition = ai.condition || '';
    item.size = ai.size || '';
    item.description = ai.description || '';
    item.tags = ai.keywords || [];
    item.price = ai.pricing?.target ?? null;
    item.priceLow = ai.pricing?.low ?? null;
    item.priceHigh = ai.pricing?.high ?? null;
    item.packs = ai.packs || null;

    await saveItem(item);
    reset();
    go(`#/item/${item.id}?fresh=1`);
  } catch (err) {
    if (err instanceof AIError) {
      errorMsg = err.message;
      retryable = err.retryable;
    } else {
      errorMsg = err?.message || 'Something went wrong.';
      retryable = true;
    }
    phase = 'error';
    rerender();
  }
}

async function saveManual() {
  const item = blankItem();
  item.photos = photos;
  item.notes = note;
  await saveItem(item);
  reset();
  go(`#/item/${item.id}`);
}

export function mount(root, rerender) {
  const cam = root.querySelector('#cam');
  const lib = root.querySelector('#lib');
  cam?.addEventListener('change', e => addFiles(e.target.files, rerender));
  lib?.addEventListener('change', e => addFiles(e.target.files, rerender));

  root.addEventListener('input', e => {
    if (e.target.dataset.field === 'note') note = e.target.value;
  });

  root.addEventListener('click', e => {
    const go$ = e.target.closest('[data-go]');
    if (go$) return go(go$.dataset.go);

    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    switch (btn.dataset.act) {
      case 'camera':  cam?.click(); break;
      case 'library': lib?.click(); break;
      case 'drop':    photos.splice(Number(btn.dataset.i), 1); rerender(); break;
      case 'run':     run(rerender); break;
      case 'retry':   phase = 'pick'; run(rerender); break;
      case 'manual':  saveManual(); break;
    }
  });
}
