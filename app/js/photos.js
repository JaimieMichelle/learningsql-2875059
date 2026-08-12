// photos.js — camera intake and automatic cleanup, all on-device via canvas.
// The goal: a phone snapshot on a messy floor should come out looking listable
// without the user touching a single slider.

const MAX_EDGE = 1600;

export async function fileToBitmap(file) {
  if (window.createImageBitmap) {
    try { return await createImageBitmap(file); } catch { /* fall through */ }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => {
      const i = new Image();
      i.onload = () => res(i);
      i.onerror = rej;
      i.src = url;
    });
    return img;
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

function fitted(w, h, max = MAX_EDGE) {
  const scale = Math.min(1, max / Math.max(w, h));
  return [Math.round(w * scale), Math.round(h * scale)];
}

/**
 * Auto-clean an image:
 *   1. percentile auto-levels   — recovers dim, murky, or washed-out shots
 *   2. gentle saturation lift   — helps colours read in a small thumbnail grid
 *   3. white balance, but only when the photo looks lamp-lit (see below)
 *
 * Everything is clamped and then blended back at 65%, because the failure mode
 * that matters here is not "the photo could be punchier" — it's "the buyer got
 * a colour they didn't order". A photo that arrives good comes out looking
 * like itself.
 */
export function enhanceToCanvas(source, { square = false, bg = '#F2ECE0' } = {}) {
  const [w, h] = fitted(source.width, source.height);

  // Correct the photograph on its own canvas FIRST. If the square padding were
  // present while we measured, that big flat block of cream would dominate the
  // averages and the histogram — the white balance would chase it and the levels
  // would clip everything darker than the background straight to black.
  const c = document.createElement('canvas');
  const ctx = c.getContext('2d', { willReadFrequently: true });
  c.width = w; c.height = h;
  ctx.drawImage(source, 0, 0, w, h);

  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = d.length;

  // --- pass 1: gather channel means and a luminance histogram
  let sr = 0, sg = 0, sb = 0, count = 0;
  const hist = new Uint32Array(256);
  for (let i = 0; i < n; i += 4) {
    const r = d[i], g = d[i + 1], b = d[i + 2];
    sr += r; sg += g; sb += b; count++;
    hist[(0.299 * r + 0.587 * g + 0.114 * b) | 0]++;
  }
  const mr = sr / count, mg = sg / count, mb = sb / count;
  const gray = (mr + mg + mb) / 3;
  const meanLum = 0.299 * mr + 0.587 * mg + 0.114 * mb;

  // White balance is the dangerous correction here. Gray-world assumes the scene
  // averages to neutral, which is false for exactly the photos this app takes: a
  // red dress on a wooden floor is *supposed* to be warm, and neutralising it
  // means the buyer opens the parcel to a colour they didn't order.
  //
  // So only correct when the evidence points at a lamp rather than at the object:
  // the frame is dim AND strongly red-over-blue, which is what tungsten does and
  // what a merely warm-coloured subject in good light does not.
  const warmth = mr / (mb || 1);
  const looksLampLit = meanLum < 115 && warmth > 1.25;

  const clampGain = v => Math.max(0.95, Math.min(1.05, v));
  const gr = looksLampLit ? clampGain(gray / (mr || 1)) : 1;
  const gg = looksLampLit ? clampGain(gray / (mg || 1)) : 1;
  const gb = looksLampLit ? clampGain(gray / (mb || 1)) : 1;

  // Auto-levels from the 1% / 99% luminance percentiles.
  const lowCut = count * 0.01, highCut = count * 0.99;
  let acc = 0, lo = 0, hi = 255;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= lowCut) { lo = v; break; } }
  acc = 0;
  for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= highCut) { hi = v; break; } }

  // Only stretch when there is real headroom to recover, and never pull the black
  // point up past the darkest quarter — that is what crushes shadows to mud.
  let applyLevels = hi - lo > 40;
  lo = Math.min(lo, 64);
  hi = Math.max(hi, 191);
  const stretch = applyLevels ? 255 / (hi - lo) : 1;

  // Ease off: 65% of the correction. Enough to fix a bad photo, gentle enough
  // that a good one comes out looking like itself.
  const MIX = 0.65;
  const SAT = 1.05;   // a whisper of punch, not a filter

  // --- pass 2: apply
  for (let i = 0; i < n; i += 4) {
    const r0 = d[i], g0 = d[i + 1], b0 = d[i + 2];
    let r = r0 * gr, g = g0 * gg, b = b0 * gb;

    if (applyLevels) {
      r = (r - lo) * stretch;
      g = (g - lo) * stretch;
      b = (b - lo) * stretch;
    }

    const lum = 0.299 * r + 0.587 * g + 0.114 * b;
    r = lum + (r - lum) * SAT;
    g = lum + (g - lum) * SAT;
    b = lum + (b - lum) * SAT;

    r = r0 + (r - r0) * MIX;
    g = g0 + (g - g0) * MIX;
    b = b0 + (b - b0) * MIX;

    d[i]     = r < 0 ? 0 : r > 255 ? 255 : r;
    d[i + 1] = g < 0 ? 0 : g > 255 ? 255 : g;
    d[i + 2] = b < 0 ? 0 : b > 255 ? 255 : b;
  }

  ctx.putImageData(img, 0, 0);
  if (!square) return c;

  // Now, and only now, pad to a square on the paper-coloured background.
  const side = Math.max(w, h);
  const out = document.createElement('canvas');
  out.width = out.height = side;
  const octx = out.getContext('2d');
  octx.fillStyle = bg;
  octx.fillRect(0, 0, side, side);
  octx.drawImage(c, (side - w) / 2, (side - h) / 2);
  return out;
}

export function canvasToBlob(canvas, quality = 0.88) {
  return new Promise(res => canvas.toBlob(res, 'image/jpeg', quality));
}

export function canvasToDataURL(canvas, quality = 0.8) {
  return canvas.toDataURL('image/jpeg', quality);
}

/** Full intake: file in, cleaned photo record out. */
export async function ingest(file, opts = {}) {
  const bmp = await fileToBitmap(file);
  const canvas = enhanceToCanvas(bmp, opts);
  const blob = await canvasToBlob(canvas);
  if (bmp.close) bmp.close();
  return {
    id: Math.random().toString(36).slice(2, 10),
    blob,
    w: canvas.width,
    h: canvas.height,
    enhanced: true,
  };
}

/** Untouched version of the same file, for the before/after toggle. */
export async function ingestRaw(file) {
  const bmp = await fileToBitmap(file);
  const [w, h] = fitted(bmp.width, bmp.height);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d').drawImage(bmp, 0, 0, w, h);
  const blob = await canvasToBlob(c);
  if (bmp.close) bmp.close();
  return { id: 'raw', blob, w, h, enhanced: false };
}

/** Photos leave the device only here — as compressed JPEGs sent to the AI. */
export async function blobToDataURL(blob) {
  return new Promise(res => {
    const r = new FileReader();
    r.onload = () => res(r.result);
    r.readAsDataURL(blob);
  });
}

export function objectURL(blob) { return URL.createObjectURL(blob); }

/** Trigger a download of every photo on an item, named for easy re-upload. */
export async function downloadPhotos(item) {
  let n = 1;
  for (const p of item.photos) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(p.blob);
    const slug = (item.name || 'item').toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 40);
    a.download = `${slug}-${n++}.jpg`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    await new Promise(r => setTimeout(r, 250));   // Safari drops rapid-fire downloads
    URL.revokeObjectURL(a.href);
  }
}
