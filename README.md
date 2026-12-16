# Crab Lab website

Pages (in `public/`):
- `index.html`    – home: hero, build-a-boil ordering, crack-it demo, reviews, FAQ, find us, Instagram
- `menu.html`     – Menu: plain live menu from Square
- `reserve.html`  – Book a table (TheFork widget)
- `thanks.html`   – shown after paying

Code:
- `public/styles.css` – brand colours + fonts (change them at the top) and shared parts
- `public/pages.css`  – styles for each section/page
- `public/js/common.js`  – menu data, bag, checkout (every page)
- `public/js/builder.js` – build-a-boil + the pot
- `public/js/crack.js`   – crack-it-like-a-pro + hero crab
- `public/js/catch.js`   – Today's Catch menu page
- `src/worker.js` – server: /api/menu (live from Square) and /api/checkout (Square payment link)

## Menu
Everything comes from the **Online Menu** in Square (except its "Items" section).
Boil Bags + Platters become the builder's combos; their Sauce, Spice Level and Add ons options become steps 2–4.
Sides, Dips, Drinks, Rolls and Appetizers become step 5. Change anything in Square and the site follows within 5 minutes.

## Booking
In `public/reserve.html`, paste your TheFork widget address into `data-widget=""`
(TheFork Manager > Settings > Integrations > Reservation Widget > Install the widget).

## Fonts
Norwester (headings), Bowlby One (step headings, labels, buttons: Crystal's font), Anton (prices), Glacial Indifference (body).
All in `public/fonts`, free under the SIL Open Font Licence.

## Secrets
`SQUARE_ACCESS_TOKEN` lives in Cloudflare (Settings > Variables and Secrets). Never commit it.

## Before launch
Set `"ALLOW_CLOSED_ORDERS": "false"` in wrangler.jsonc.

## Pot photos (public/img/pot)
Cut-out ingredient photos used by the build-a-boil pot. To swap one, replace the .webp file
with a new transparent image of the same name (crab-1, crab-2, lobster, prawn, corn, lemon,
potato-1, potato-2, egg, sausage-1..3, mussel). These came from images found online: replace them with your
own photos or properly licensed ones before launch.

## Contact forms (contact.html)
General, Careers (with CV upload) and Press & collabs forms post to /api/contact, which emails
CONTACT_TO (wrangler.jsonc) through Resend. Reply goes straight to the person who wrote in.
Needs: a free Resend account, the domain send.crablabldn.com verified in Resend, and the
RESEND_API_KEY secret in Cloudflare. Job roles are listed in tools/build_pages.py (ROLES) /
contact.html.

## SEO
- Each page has a title, description, canonical URL and social share tags (built in tools/build_pages.py).
- Home page carries Restaurant data (address, hours, phone, menu, booking) for Google. Update the hours there if they change.
- /menu is written out by the server with today's menu from Square, plus Menu data for search engines.
- robots.txt and sitemap.xml are in public/. Share image: public/img/share.jpg.
