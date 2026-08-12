// market.js — the decision-offloading half of the app.
//
// Two jobs:
//   triage()  Photograph a pile. Get one decisive verdict per item — sell,
//             donate, or bin — with a price range and an honest effort rating.
//             Nobody has to weigh anything up.
//   radar()   What is actually moving in resale right now, via live web search
//             rather than the model's training data.

import { settings } from './store.js';

const API = 'https://api.anthropic.com/v1/messages';
const MODEL = 'claude-opus-5';

const headers = key => ({
  'content-type': 'application/json',
  'x-api-key': key,
  'anthropic-version': '2023-06-01',
  'anthropic-dangerous-direct-browser-access': 'true',
});

async function post(body) {
  const key = settings().apiKey;
  if (!key) { const e = new Error('NO_KEY'); e.code = 'NO_KEY'; throw e; }

  const res = await fetch(API, { method: 'POST', headers: headers(key), body: JSON.stringify(body) });
  if (!res.ok) {
    const d = await res.json().catch(() => null);
    if (res.status === 401) throw new Error('That API key was rejected. Check it in Settings.');
    if (res.status === 429) throw new Error('Rate limited — give it a minute.');
    throw new Error(d?.error?.message || `HTTP ${res.status}`);
  }
  const data = await res.json();
  if (data.stop_reason === 'refusal') throw new Error('Claude declined that one.');
  return data;
}

const textOf = data =>
  (data.content || []).filter(b => b.type === 'text').map(b => b.text).join('\n').trim();

// ============================================================== 1. TRIAGE

const TRIAGE_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['items', 'summary'],
  properties: {
    items: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['name', 'verdict', 'reason', 'low', 'high', 'effort', 'demand', 'best_platform'],
        properties: {
          name: { type: 'string', description: 'Short plain name of this one item.' },
          verdict: {
            type: 'string',
            enum: ['sell', 'donate', 'toss'],
            description: 'Be decisive. Never hedge.',
          },
          reason: { type: 'string', description: 'One short sentence. Plain and kind.' },
          low: { type: 'number', description: 'Realistic low resale price in USD. 0 if not worth selling.' },
          high: { type: 'number', description: 'Realistic high resale price in USD. 0 if not worth selling.' },
          effort: {
            type: 'string',
            enum: ['easy', 'medium', 'fussy'],
            description: 'How annoying this is to actually sell and ship.',
          },
          demand: { type: 'string', enum: ['hot', 'steady', 'slow'] },
          best_platform: { type: 'string', description: 'One platform name, or empty if not selling.' },
        },
      },
    },
    summary: { type: 'string', description: 'Two sentences max: total worth selling, and where to start.' },
  },
};

const TRIAGE_SYSTEM = `You are triaging a pile of household things for someone who is
decluttering and finds these decisions exhausting. Your job is to decide FOR them.

Hard rules:
- Give exactly one verdict per item: sell, donate, or toss. Never "it depends",
  never "you could either". Decide.
- Sell only if it would realistically clear about $15 or more after the hassle.
  Below that, the hour of photographing, listing, and shipping is worth more than
  the money — say donate.
- "toss" is only for genuinely broken, stained, expired, or unsafe things that no
  charity would accept. Prefer donate over toss.
- Effort is real. A heavy chair that needs local pickup is fussy even if it's worth
  $80. A small light dress is easy. Factor it into the verdict.
- Be warm and brief. This person is trying to own less, and quality over quantity.
  Never guilt them for owning something, and never suggest they keep something
  "just in case".
- Only list items you can actually see in the photos. Do not pad the list.`;

/**
 * @param {string[]} imageDataUrls  one or more photos of a pile / shelf / drawer
 */
export async function triage(imageDataUrls) {
  const images = imageDataUrls.slice(0, 6).map(url => ({
    type: 'image',
    source: { type: 'base64', media_type: 'image/jpeg', data: url.split(',')[1] },
  }));

  const data = await post({
    model: MODEL,
    max_tokens: 12000,
    system: TRIAGE_SYSTEM,
    output_config: {
      effort: 'medium',
      format: { type: 'json_schema', schema: TRIAGE_SCHEMA },
    },
    messages: [{
      role: 'user',
      content: [...images, {
        type: 'text',
        text: 'Here is a pile of my stuff. Go item by item and tell me what to do with each one. Be decisive — I do not want to think about it.',
      }],
    }],
  });

  const text = textOf(data);
  try { return JSON.parse(text); }
  catch { throw new Error('Could not read the response. Try again.'); }
}

// ============================================================== 2. RADAR

const RADAR_SYSTEM = `You report on the secondhand resale market for an individual
seller clearing out their home. You have web search — use it, and base everything on
what you actually find, not on memory. Today's date matters: resale is seasonal.

Write for someone who is smart but overwhelmed and does not want a wall of text.
Format exactly like this, with these four headings and nothing else:

## Moving right now
Four to six bullets. Each: the category or item type, then a dash, then one short
clause on why it is moving and roughly what it fetches. Concrete over vague —
"vintage Pyrex mixing bowls, $25-60 a set" beats "kitchenware is popular".

## Cooling off
Two or three bullets on what is oversaturated or slow, so they do not waste an
afternoon photographing it.

## Sell this month
Two or three bullets tied to the season and calendar right now — what to list in
the next few weeks specifically, and why the timing is good.

## Where it sells
Two or three bullets matching category to platform, based on what you found.

Rules: no preamble, no sign-off, no "as an AI". Bullets start with "- ". Bold the
item type at the start of each bullet with **like this**. Keep every bullet to one
line. Do not invent prices you did not find.`;

/**
 * @param {{categories?: string[], region?: string}} ctx
 */
export async function radar(ctx = {}) {
  const today = new Date().toLocaleDateString('en-US', {
    weekday: 'long', month: 'long', day: 'numeric', year: 'numeric',
  });

  const bits = [`Today is ${today}. What is selling in the online secondhand market right now?`];
  if (ctx.categories?.length) {
    bits.push(`\nI mostly have these kinds of things, so weight toward them: ${ctx.categories.join(', ')}.`);
  }
  bits.push('\nSearch for current resale demand, recent sold prices, and seasonal timing before answering.');

  const data = await post({
    model: MODEL,
    max_tokens: 8000,
    system: RADAR_SYSTEM,
    output_config: { effort: 'medium' },
    tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 6 }],
    messages: [{ role: 'user', content: bits.join('\n') }],
  });

  // Server-side search can pause a long turn; resume once rather than leaving it cut off.
  if (data.stop_reason === 'pause_turn') {
    const resumed = await post({
      model: MODEL,
      max_tokens: 8000,
      system: RADAR_SYSTEM,
      output_config: { effort: 'medium' },
      tools: [{ type: 'web_search_20260209', name: 'web_search', max_uses: 6 }],
      messages: [
        { role: 'user', content: bits.join('\n') },
        { role: 'assistant', content: data.content },
      ],
    });
    return { text: textOf(resumed), searched: true, at: Date.now() };
  }

  return { text: textOf(data), searched: true, at: Date.now() };
}

// --------------------------------------------------------------- rendering

/** Tiny renderer for the four-section radar format. No general markdown needed. */
export function renderRadar(md) {
  const esc = s => s.replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
  const inline = s => esc(s)
    .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>')
    .replace(/\$(\d[\d,.]*(?:\s*[-–]\s*\$?\d[\d,.]*)?)/g, '<span class="figure-inline">$$$1</span>');

  const out = [];
  let inList = false;
  for (const raw of md.split('\n')) {
    const line = raw.trim();
    if (!line) continue;
    if (line.startsWith('## ')) {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<h3 class="radar-h">${inline(line.slice(3))}</h3>`);
    } else if (line.startsWith('- ') || line.startsWith('* ')) {
      if (!inList) { out.push('<ul class="radar-list">'); inList = true; }
      out.push(`<li>${inline(line.slice(2))}</li>`);
    } else {
      if (inList) { out.push('</ul>'); inList = false; }
      out.push(`<p class="note">${inline(line)}</p>`);
    }
  }
  if (inList) out.push('</ul>');
  return out.join('');
}

// ------------------------------------------------------------------- cache
// Radar costs a real API call with searches attached; don't re-run it on every
// visit to the tab.

const RKEY = 'sundry.radar';
const MAX_AGE = 12 * 3600 * 1000;

export function cachedRadar() {
  try {
    const c = JSON.parse(localStorage.getItem(RKEY) || 'null');
    if (c && Date.now() - c.at < MAX_AGE) return c;
    return c ? { ...c, stale: true } : null;
  } catch { return null; }
}

export function cacheRadar(r) {
  try { localStorage.setItem(RKEY, JSON.stringify(r)); } catch { /* quota */ }
}
