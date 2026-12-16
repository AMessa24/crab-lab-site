# Crab Lab website

- `public/` – pages, styles, images and browser scripts (menu, bag, checkout form)
- `src/worker.js` – server code: /api/menu (live from Square) and /api/checkout (Square payment link)
- `wrangler.jsonc` – Cloudflare settings

## How the menu works
The site shows everything inside the **Online Menu** in Square (except its "Items" section).
Change items, prices, photos or "sold out" in Square, and the site updates within 5 minutes.

## Secrets
`SQUARE_ACCESS_TOKEN` goes in the Cloudflare dashboard (Settings > Variables and Secrets, type Secret).
For local testing, put it in a `.dev.vars` file:  SQUARE_ACCESS_TOKEN=...
Never commit it.

## Before launch
Set `"ALLOW_CLOSED_ORDERS": "false"` in wrangler.jsonc so orders only go through during opening hours.

Run locally: `npm install`, then `npm run dev`.
