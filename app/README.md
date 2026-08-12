# Sundry

Photograph a thing you don't want. Get a finished listing for six platforms,
a price, and a running tally of everything you've made.

Built for selling *anything* — furniture, kitchen gear, books, electronics,
cameras — not just clothes.

---

## Getting it on your phone

It's a web app with no build step and no server. Two ways to run it:

**Try it on a laptop first**

```sh
cd app
python3 -m http.server 8777
# open http://localhost:8777
```

**Put it on your phone (the real way)**

Host the `app/` folder anywhere static and free — GitHub Pages, Netlify drop,
Vercel. Then on your phone open the URL, hit Share → **Add to Home Screen**.
It gets an icon, opens without a browser bar, and works offline.

> It must be served over **https** (or localhost). The camera and the
> installable-app behaviour are both disabled on plain http.

## Adding your API key

Settings → paste an Anthropic API key from
[console.anthropic.com](https://console.anthropic.com/settings/keys) → *Test the key*.

Without a key the app still runs, with a placeholder listing, so you can click
around. With a key, the listings are written from your actual photos.

Roughly a few cents per listing. Market Radar costs a bit more because it runs
live web searches.

---

## What each part does

| Screen | What it's for |
|---|---|
| **Add** | Photo → identification, price, description, and six platform packs. The only required input is the photo. |
| **Closet** | Everything you own that's on its way out. Search and filter by draft / live / sold / gone. |
| **Worth It?** | Photograph a *pile*. One verdict per item — sell, donate, or bin — with a value and an effort rating. For when deciding is the hard part. |
| **Radar** | Live web search for what's actually moving in resale this month, weighted to what's in your closet. |
| **Ledger** | What you've made, badges you've unlocked, and a count of things that no longer live in your house. |

### The status board

Each item has six chips, one per platform. Tap once when you post it, again if
it sells there. Copying a pack flips that platform to "posted" automatically,
since copying is the moment you're about to post.

After a couple of weeks with no sale, the home screen suggests a price drop.

---

## Honest limitations

**Cross-posting is copy-paste, not automatic.** Poshmark, Depop, Mercari, and
Facebook Marketplace have no public API that lets an outside app create or read
listings. Anything claiming otherwise is scraping your account, which risks a
ban. Sundry writes the copy and hands it to your clipboard; you paste it. About
thirty seconds per platform instead of ten minutes.

**Only eBay is genuinely connectable.** It has a real listing API. Wiring it up
needs an eBay developer account and app approval from eBay — the code is
structured so that can drop in without a rewrite.

**Everything is on this device.** No account, no server, nothing synced. That
means it's private and free, and it also means clearing your browser data
deletes it. Settings → *Download backup* now and then.

**Prices are estimates.** Claude prices from what it can see in the photo. Check
sold listings before pricing anything genuinely valuable.

---

## How it's built

Static ES modules. No framework, no bundler, no dependencies.

```
app/
  index.html
  sw.js                 offline shell
  css/app.css
  js/
    main.js             hash router
    store.js            IndexedDB (items + photos), localStorage (settings)
    photos.js           camera intake and on-device cleanup
    ai.js               listing generation — Claude Opus 5, structured outputs
    market.js           pile triage + market radar (web search)
    platforms.js        per-platform formatting rules
    badges.js           the reward system
    ui.js               shared helpers
    views/              one file per screen
```

Two notes for anyone reading the code:

- **`ai.js` and `market.js` call the Messages API over raw `fetch`** rather than
  through the Anthropic SDK. That's deliberate — this is a static app with no
  build step, so there's nowhere to install a package. The key lives in this
  device's localStorage and is sent only to `api.anthropic.com`.
- **`photos.js` deliberately under-corrects.** White balance only fires on
  photos that look lamp-lit, and every correction is blended back at 65%. In a
  resale app, a punchier photo is worth much less than a colour the buyer
  actually receives.
