// badges.js — the reward system.
//
// Two things get rewarded, deliberately: money earned, and things gone from the
// house. The second one is the actual goal, so it gets equal billing.
// Every badge is reachable. Nothing here is pay-to-win or luck-based.

import { netOf, deriveStatus } from './store.js';

export const BADGES = [
  // --- first steps
  { id: 'first-list',  emoji: '🌱', name: 'First Flag',      hint: 'List your first thing',
    test: c => c.everListed >= 1,  goal: c => [Math.min(c.everListed, 1), 1] },
  { id: 'first-sale',  emoji: '💌', name: 'First Sale',      hint: 'Sell your first thing',
    test: c => c.sales >= 1,       goal: c => [Math.min(c.sales, 1), 1] },

  // --- money
  { id: 'hundred',     emoji: '💵', name: 'First Hundred',   hint: 'Earn $100 net',
    test: c => c.net >= 100,       goal: c => [c.net, 100], money: true },
  { id: 'five-hundred',emoji: '🪙', name: 'Five Hundred',    hint: 'Earn $500 net',
    test: c => c.net >= 500,       goal: c => [c.net, 500], money: true },
  { id: 'grand',       emoji: '👑', name: 'A Whole Grand',   hint: 'Earn $1,000 net',
    test: c => c.net >= 1000,      goal: c => [c.net, 1000], money: true },
  { id: 'big-ticket',  emoji: '💎', name: 'Big Ticket',      hint: 'Sell one thing for $100+',
    test: c => c.biggest >= 100,   goal: c => [c.biggest, 100], money: true },

  // --- volume
  { id: 'ten-gone',    emoji: '📦', name: 'Ten Things Gone', hint: 'Move 10 things out',
    test: c => c.gone >= 10,       goal: c => [c.gone, 10] },
  { id: 'fifty-gone',  emoji: '🚚', name: 'Fifty Things Gone', hint: 'Move 50 things out',
    test: c => c.gone >= 50,       goal: c => [c.gone, 50] },
  { id: 'carload',     emoji: '🫶', name: 'A Whole Carload', hint: 'Donate 20 things',
    test: c => c.donated >= 20,    goal: c => [c.donated, 20] },

  // --- rhythm
  { id: 'hat-trick',   emoji: '🎩', name: 'Hat Trick',       hint: 'Three sales in one month',
    test: c => c.bestMonth >= 3,   goal: c => [c.bestMonth, 3] },
  { id: 'hot-streak',  emoji: '🔥', name: 'Hot Streak',      hint: 'Sell in 3 different weeks',
    test: c => c.weeks >= 3,       goal: c => [c.weeks, 3] },
  { id: 'quick-flip',  emoji: '⚡', name: 'Quick Flip',      hint: 'Sell something within 48 hours',
    test: c => c.fastest != null && c.fastest <= 2,
    goal: c => [c.fastest != null && c.fastest <= 2 ? 1 : 0, 1] },

  // --- range
  { id: 'generalist',  emoji: '🎪', name: 'Not Just Clothes', hint: 'Sell in 4 different categories',
    test: c => c.categories >= 4,  goal: c => [c.categories, 4] },
  { id: 'multi-plat',  emoji: '🧭', name: 'Everywhere at Once', hint: 'Make a sale on 3 platforms',
    test: c => c.platforms >= 3,   goal: c => [c.platforms, 3] },
];

/** Roll every counter the badges need, in one pass over the items. */
export function counters(items, s) {
  const sold = items.filter(i => i.sale);
  const net = sold.reduce((n, i) => n + netOf(i, s), 0);
  const biggest = sold.reduce((m, i) => Math.max(m, Number(i.sale.price) || 0), 0);

  const months = {}, weeks = new Set(), cats = new Set(), plats = new Set();
  let fastest = null;

  for (const i of sold) {
    const d = new Date(i.sale.date);
    if (!Number.isNaN(d.getTime())) {
      months[`${d.getFullYear()}-${d.getMonth()}`] = (months[`${d.getFullYear()}-${d.getMonth()}`] || 0) + 1;
      const week = Math.floor(d.getTime() / (7 * 86400000));
      weeks.add(week);
      const days = (d.getTime() - i.createdAt) / 86400000;
      if (days >= 0 && (fastest == null || days < fastest)) fastest = days;
    }
    if (i.category) cats.add(i.category);
    if (i.sale.platform) plats.add(i.sale.platform);
  }

  const donated = items.filter(i => i.status === 'archived' && !i.sale).length;

  return {
    sales: sold.length,
    net,
    biggest,
    gone: sold.length + donated,
    donated,
    everListed: items.filter(i => ['listed', 'sold'].includes(deriveStatus(i))).length,
    bestMonth: Math.max(0, ...Object.values(months)),
    weeks: weeks.size,
    fastest,
    categories: cats.size,
    platforms: plats.size,
  };
}

export function evaluate(items, s) {
  const c = counters(items, s);
  const earned = [], locked = [];
  for (const b of BADGES) {
    const [have, need] = b.goal(c);
    const entry = { ...b, have, need, pct: Math.max(0, Math.min(1, have / need)) };
    (b.test(c) ? earned : locked).push(entry);
  }
  locked.sort((a, b) => b.pct - a.pct);
  return { counters: c, earned, locked, next: locked[0] || null };
}

/** Which badges are new since the last time we looked. Drives the celebration. */
const SEEN = 'sundry.badges.seen';
export function newlyEarned(earned) {
  let seen = [];
  try { seen = JSON.parse(localStorage.getItem(SEEN) || '[]'); } catch {}
  const fresh = earned.filter(b => !seen.includes(b.id));
  if (fresh.length) {
    localStorage.setItem(SEEN, JSON.stringify(earned.map(b => b.id)));
  }
  return fresh;
}

/** Playful translations of a dollar figure. Rotates so it never gets stale. */
export function equivalent(net) {
  if (net < 10) return null;
  const options = [
    [6, 'oat milk lattes'],
    [16, 'months of streaming'],
    [45, 'really good dinners out'],
    [120, 'flights somewhere warm'],
    [35, 'tanks of gas'],
    [22, 'paperbacks'],
  ];
  const pick = options[Math.floor(Date.now() / 86400000) % options.length];
  const n = Math.floor(net / pick[0]);
  return n >= 2 ? `that's ${n} ${pick[1]}` : null;
}

/** Confetti, in the app's own palette. No library. */
export function celebrate(count = 34) {
  const colors = ['#FF4E8B', '#5E8B7E', '#C1633B', '#F2ECE0', '#FFD166'];
  const layer = document.createElement('div');
  layer.style.cssText =
    'position:fixed;inset:0;pointer-events:none;z-index:200;overflow:hidden';
  document.body.appendChild(layer);

  for (let i = 0; i < count; i++) {
    const bit = document.createElement('i');
    const size = 6 + Math.random() * 7;
    bit.style.cssText = `
      position:absolute;top:-20px;left:${Math.random() * 100}%;
      width:${size}px;height:${size * (0.4 + Math.random())}px;
      background:${colors[i % colors.length]};
      border-radius:${Math.random() > 0.6 ? '99px' : '2px'};
      opacity:${0.7 + Math.random() * 0.3};
      transform:rotate(${Math.random() * 360}deg);
      animation:fall ${1100 + Math.random() * 1100}ms cubic-bezier(.25,.6,.4,1) ${Math.random() * 260}ms forwards;`;
    layer.appendChild(bit);
  }

  if (!document.getElementById('confetti-kf')) {
    const style = document.createElement('style');
    style.id = 'confetti-kf';
    style.textContent =
      '@keyframes fall{to{transform:translateY(105vh) rotate(720deg);opacity:0}}';
    document.head.appendChild(style);
  }

  setTimeout(() => layer.remove(), 2800);
}
