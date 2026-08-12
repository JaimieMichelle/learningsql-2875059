// ai.js — the part that does the work for you.
//
// One request per item. Claude looks at the photos and returns the identification,
// the pricing, the description, and all six platform packs in a single structured
// response, so there is nothing to fill in afterwards.
//
// This is a static browser app with no build step and no server, so it calls the
// Messages API over raw HTTPS rather than through the SDK. The key stays in this
// device's localStorage and is sent only to api.anthropic.com.

import { settings } from './store.js';
import { PLATFORMS } from './platforms.js';

const API = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-opus-5';

// ------------------------------------------------------------------- schema

const strArr = (desc, max) => ({
  type: 'array',
  description: desc,
  items: { type: 'string' },
});

const packSchema = p => ({
  type: 'object',
  additionalProperties: false,
  required: ['title', 'body', 'tags'],
  properties: {
    title: { type: 'string', description: `${p.name} listing title, under ${p.titleLimit || 80} characters. ${p.note}` },
    body: { type: 'string', description: `${p.name} description body, under ${p.limit} characters. ${p.note}. Do NOT include hashtags or a title here.` },
    tags: strArr(`Up to ${p.maxTags || 5} search tags for ${p.name}, no # symbol, lowercase.`),
  },
});

const LISTING_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: [
    'item_name', 'category', 'brand', 'condition', 'condition_notes',
    'colors', 'materials', 'size', 'style_tags', 'description', 'keywords',
    'pricing', 'packs', 'confidence', 'worth_confirming',
  ],
  properties: {
    item_name: { type: 'string', description: 'Short plain name for the item, e.g. "ribbed cropped tank" or "walnut side table".' },
    category: {
      type: 'string',
      enum: ['clothing', 'shoes', 'accessories', 'jewelry', 'bags', 'beauty',
             'home decor', 'furniture', 'kitchen', 'electronics', 'books & media',
             'toys & games', 'craft & hobby', 'sporting goods', 'pet', 'other'],
    },
    brand: { type: 'string', description: 'Brand if visible or confidently inferable, otherwise "Unbranded".' },
    condition: {
      type: 'string',
      enum: ['new with tags', 'new without tags', 'excellent', 'good', 'fair', 'for parts or repair'],
    },
    condition_notes: { type: 'string', description: 'Any visible flaws, wear, marks. Empty string if none are visible.' },
    colors: strArr('Main colours, plain words a buyer would search.'),
    materials: strArr('Materials if identifiable, otherwise empty.'),
    size: { type: 'string', description: 'Size or dimensions if visible or inferable, otherwise empty string.' },
    style_tags: strArr('Style descriptors, e.g. "y2k", "cottagecore", "mid century".'),
    description: { type: 'string', description: 'Neutral 2-4 sentence base description of the item.' },
    keywords: strArr('Search keywords buyers would actually type.'),
    pricing: {
      type: 'object',
      additionalProperties: false,
      required: ['low', 'target', 'high', 'rationale'],
      properties: {
        low: { type: 'number', description: 'Quick-sale price in USD.' },
        target: { type: 'number', description: 'Recommended list price in USD.' },
        high: { type: 'number', description: 'Optimistic price if you are patient, USD.' },
        rationale: { type: 'string', description: 'One sentence on how you priced it.' },
      },
    },
    packs: {
      type: 'object',
      additionalProperties: false,
      required: PLATFORMS.map(p => p.id),
      properties: Object.fromEntries(PLATFORMS.map(p => [p.id, packSchema(p)])),
    },
    confidence: { type: 'string', enum: ['low', 'medium', 'high'] },
    worth_confirming: strArr('Up to 3 short things the seller should double-check, e.g. "confirm the size tag". Empty if the photos were clear.'),
  },
};

// ------------------------------------------------------------------- prompt

const SYSTEM = `You are the listing engine inside a resale app. The seller photographs
one item and you produce a complete, ready-to-post listing with no follow-up questions.

Rules:
- Work from what you can actually see. Never invent a brand, a size, or a flaw. If
  something is not visible, leave the field empty and add it to worth_confirming.
- Price for a real secondhand marketplace in the US, not retail. Account for the
  visible condition. Round to sensible resale numbers.
- Write each platform pack in that platform's native voice. They should read as six
  different sellers, not one description reformatted six times.
- Never write placeholder text like "[insert measurements]". If you don't know it,
  leave it out of the copy entirely.
- Describe flaws honestly and briefly. Honest listings get fewer returns.
- Sell anything: furniture, kitchen gear, electronics and books matter as much as clothes.`;

function userPrompt(hints) {
  const bits = ['Here are photos of one item I want to sell. Build the full listing.'];
  if (hints?.note) bits.push(`\nSeller's note about it: "${hints.note}"`);
  if (hints?.price) bits.push(`\nThe seller wants around $${hints.price} — price around that unless it is clearly unrealistic.`);
  return bits.join('\n');
}

// ---------------------------------------------------------------- API call

export function hasKey() {
  return Boolean(settings().apiKey);
}

export class AIError extends Error {
  constructor(message, { retryable = false } = {}) {
    super(message);
    this.retryable = retryable;
  }
}

/**
 * @param {string[]} imageDataUrls  JPEG data URLs, first one is the hero shot
 * @param {{note?:string, price?:number}} hints
 */
export async function analyze(imageDataUrls, hints = {}) {
  const key = settings().apiKey;
  if (!key) return demoListing();

  const images = imageDataUrls.slice(0, 4).map(url => ({
    type: 'image',
    source: {
      type: 'base64',
      media_type: 'image/jpeg',
      data: url.split(',')[1],
    },
  }));

  const body = {
    model: MODEL,
    max_tokens: 12000,
    system: SYSTEM,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: LISTING_SCHEMA },
    },
    messages: [{
      role: 'user',
      content: [...images, { type: 'text', text: userPrompt(hints) }],
    }],
  };

  let res;
  try {
    res = await fetch(API, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new AIError('Could not reach Claude. Check your connection.', { retryable: true });
  }

  if (!res.ok) {
    const detail = await res.json().catch(() => null);
    const msg = detail?.error?.message || `HTTP ${res.status}`;
    if (res.status === 401) throw new AIError('That API key was rejected. Check it in Settings.');
    if (res.status === 429) throw new AIError('Rate limited — wait a moment and try again.', { retryable: true });
    if (res.status >= 500) throw new AIError('Claude is having a moment. Try again.', { retryable: true });
    throw new AIError(msg);
  }

  const data = await res.json();

  // Opus 5 can decline a request outright; that arrives as a 200, not an error.
  if (data.stop_reason === 'refusal') {
    throw new AIError('Claude declined to describe this item. You can still fill the listing in by hand.');
  }
  if (data.stop_reason === 'max_tokens') {
    throw new AIError('The response got cut off. Try again with fewer photos.', { retryable: true });
  }

  const text = (data.content || []).find(b => b.type === 'text')?.text;
  if (!text) throw new AIError('Claude returned nothing usable. Try again.', { retryable: true });

  try {
    return JSON.parse(text);
  } catch {
    throw new AIError('Could not read the response. Try again.', { retryable: true });
  }
}

/** Cheap sanity check for the Settings screen. */
export async function testKey(key) {
  const res = await fetch(API, {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': key,
      'anthropic-version': '2023-06-01',
      'anthropic-dangerous-direct-browser-access': 'true',
    },
    body: JSON.stringify({
      model: MODEL,
      max_tokens: 16,
      messages: [{ role: 'user', content: 'Say OK.' }],
    }),
  });
  if (res.ok) return { ok: true };
  const detail = await res.json().catch(() => null);
  return { ok: false, message: detail?.error?.message || `HTTP ${res.status}` };
}

// ------------------------------------------------------------- demo fallback
// So the whole app is usable and explorable before a key is pasted in.

function demoListing() {
  const base = {
    item_name: 'Sample item',
    category: 'home decor',
    brand: 'Unbranded',
    condition: 'good',
    condition_notes: 'Light wear consistent with age.',
    colors: ['cream', 'sage'],
    materials: ['ceramic'],
    size: '',
    style_tags: ['vintage', 'cottagecore'],
    description: 'A lovely secondhand find in good shape. Add your Anthropic API key in Settings and this becomes a real, photo-specific listing written by Claude.',
    keywords: ['vintage', 'home decor', 'ceramic'],
    pricing: { low: 12, target: 18, high: 26, rationale: 'Demo pricing — add an API key for real numbers.' },
    confidence: 'low',
    worth_confirming: ['Add your API key in Settings to get a real listing.'],
    packs: {},
  };
  const voices = {
    depop: { title: 'sweet lil vintage find', body: 'so cute, so gone soon. good condition, priced to move. dm me x' },
    poshmark: { title: 'Vintage Ceramic Piece — Great Condition', body: 'Adorable secondhand piece in good condition. Ships fast and packed with care! Bundle to save 💕' },
    facebook: { title: 'Vintage ceramic piece', body: 'Good condition. Porch pickup, cash or Venmo. Message me if interested.' },
    ebay: { title: 'Vintage Ceramic Home Decor Piece Cream Sage Cottagecore', body: 'Pre-owned vintage ceramic piece. Good condition with light age-consistent wear. See photos for detail. Ships promptly, carefully packed.' },
    mercari: { title: 'Vintage ceramic decor — good condition', body: 'Good condition vintage piece. Light wear. Ships in 1-2 days.' },
    instagram: { title: '', body: 'found her at an estate sale and now she needs a new shelf ✨ dm to claim' },
  };
  for (const [id, v] of Object.entries(voices)) {
    base.packs[id] = { ...v, tags: ['vintage', 'homedecor', 'cottagecore'] };
  }
  base._demo = true;
  return new Promise(r => setTimeout(() => r(base), 1200));
}
