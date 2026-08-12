// platforms.js — per-platform formatting rules and the copy-paste pack builder.
// Each platform gets its own tone, length budget, and tag style. The AI writes
// the words; this file enforces the shape and assembles the clipboard text.

export const PLATFORMS = [
  {
    id: 'depop',
    name: 'Depop',
    emoji: '🧃',
    limit: 1000,
    titleLimit: 65,
    tagStyle: 'hashtag',
    maxTags: 5,
    note: 'lowercase, casual, hashtags do the searching',
    connectable: false,
  },
  {
    id: 'poshmark',
    name: 'Poshmark',
    emoji: '👛',
    limit: 1500,
    titleLimit: 80,
    tagStyle: 'plain',
    maxTags: 6,
    note: 'friendly, measurements first, brand tagged',
    connectable: false,
  },
  {
    id: 'facebook',
    name: 'FB Marketplace',
    emoji: '🛋️',
    limit: 1200,
    titleLimit: 100,
    tagStyle: 'none',
    maxTags: 0,
    note: 'plain and local — best for big and bulky',
    connectable: false,
  },
  {
    id: 'ebay',
    name: 'eBay',
    emoji: '📦',
    limit: 2000,
    titleLimit: 80,
    tagStyle: 'plain',
    maxTags: 8,
    note: 'keyword-dense title, spec-forward body',
    connectable: true,          // the one platform with a real public listing API
  },
  {
    id: 'mercari',
    name: 'Mercari',
    emoji: '🏷️',
    limit: 1000,
    titleLimit: 80,
    tagStyle: 'hashtag',
    maxTags: 3,
    note: 'short, concrete, condition up front',
    connectable: false,
  },
  {
    id: 'instagram',
    name: 'Instagram',
    emoji: '✨',
    limit: 2200,
    titleLimit: 0,
    tagStyle: 'hashtag',
    maxTags: 12,
    note: 'aesthetic caption for a story or grid post',
    connectable: false,
  },
];

export const byId = id => PLATFORMS.find(p => p.id === id);

const money = n =>
  n == null || n === '' ? '' : `$${Number(n).toFixed(Number(n) % 1 ? 2 : 0)}`;

function tagLine(tags, platform) {
  if (!tags?.length || platform.tagStyle === 'none') return '';
  const picked = tags.slice(0, platform.maxTags);
  return platform.tagStyle === 'hashtag'
    ? picked.map(t => '#' + String(t).replace(/[^a-zA-Z0-9]/g, '').toLowerCase()).join(' ')
    : picked.join(', ');
}

function clip(text, limit) {
  if (!limit || text.length <= limit) return text;
  const cut = text.slice(0, limit - 1);
  const lastBreak = Math.max(cut.lastIndexOf('\n'), cut.lastIndexOf('. '));
  return (lastBreak > limit * 0.6 ? cut.slice(0, lastBreak + 1) : cut).trim() + '…';
}

/**
 * Build the exact text to paste into one platform.
 * Returns { title, body, full } — `full` is what the copy button puts on the clipboard.
 */
export function buildPack(item, platformId) {
  const p = byId(platformId);
  const pack = item.packs?.[platformId] || {};

  const title = clip(pack.title || item.name || 'Untitled', p.titleLimit);
  const tags = tagLine(pack.tags || item.tags, p);

  const facts = [];
  if (item.brand && item.brand.toLowerCase() !== 'unbranded') facts.push(`Brand: ${item.brand}`);
  if (item.size) facts.push(`Size: ${item.size}`);
  if (item.condition) facts.push(`Condition: ${item.condition}`);

  let body = pack.body || item.description || '';
  // Facebook buyers scan; put the price in the body since FB hides it mid-scroll.
  if (platformId === 'facebook' && item.price) facts.unshift(`Price: ${money(item.price)}`);

  const blocks = [body.trim(), facts.join(' · '), tags].filter(Boolean);
  const bodyFull = clip(blocks.join('\n\n'), p.limit);

  const full = p.titleLimit ? `${title}\n\n${bodyFull}` : bodyFull;
  return { title, body: bodyFull, full, price: item.price, platform: p };
}

export async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Older iOS Safari, and any non-secure context, need the textarea fallback.
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.opacity = '0';
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand('copy');
    ta.remove();
    return ok;
  }
}

/**
 * Where a platform's listing page lives, so the status board can deep-link out.
 * These open the platform's own "your listings" view — the closest thing to a
 * status feed that exists without an API.
 */
export const MANAGE_URLS = {
  depop: 'https://www.depop.com/products/',
  poshmark: 'https://poshmark.com/closet',
  facebook: 'https://www.facebook.com/marketplace/you/selling',
  ebay: 'https://www.ebay.com/sh/lst/active',
  mercari: 'https://www.mercari.com/mypage/listings/active/',
  instagram: 'https://www.instagram.com/',
};
