# Crab Lab website

- `public/` – the pages, styles, images and browser scripts
- `src/worker.js` – server code (Square menu + checkout) for /api/* routes
- `wrangler.jsonc` – Cloudflare settings

Run locally: `npm install` then `npm run dev`, and open the address it prints.
Secrets (Square keys) go in a `.dev.vars` file locally and in Cloudflare's dashboard for the live site. Never commit them.
