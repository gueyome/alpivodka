# Alpi Vodka

Static one-page showcase for Alpi Vodka. No framework and no build step. The page is bilingual (French by default, English from the header) and uses relative paths, so the same files work at a domain root such as `https://alpivodka.com/` and at `https://gueyome.github.io/alpivodka/`.

Production is Cloudflare Pages (project `alpivodka`, mirrored at `https://alpivodka.pages.dev`). This repository does not change DNS or Cloudflare settings by itself.

## Preview locally

From the repository root, with no Functions:

```bash
python3 -m http.server 8080
```

To exercise `/api/contact`, the www redirect, and `404.html` the way Pages does:

```bash
npx wrangler pages dev .
```

Open the URL Wrangler prints. Age confirmation is remembered in this browser under the `alpi-age` key. To see the gate again:

```js
localStorage.removeItem("alpi-age")
```

Language is stored under `alpi-lang` (`fr` or `en`).

`node --test test/contact.test.mjs` checks the contact handler and the www redirect without sending email.

## Deploying to Cloudflare Pages

There is no build command. Publish the repository root.

`wrangler pages deploy` already leaves `functions/` out of the static file list and uploads it only as the Functions bundle. `.assetsignore` repeats that exclusion for uploaders that honor it. `wrangler pages dev` serves the working tree, so `functions/_middleware.js` answers **404** for `/functions/*` and still runs `/api/contact`. A manual zip must still contain `functions/` or the form and the www redirect do not exist.

A manual direct upload (dashboard zip or `wrangler pages deploy`) must include the whole root, in particular:

- `functions/` (the contact endpoint and the www redirect do not exist without it)
- `404.html`, `robots.txt`, `sitemap.xml`
- `favicon.svg`, `favicon.ico`, `apple-touch-icon.png`
- `assets/` (photographs, WebP, AVIF, and the self-hosted fonts)

The previous production zip left out `favicon.svg`, so `/favicon.svg` and `/favicon.ico` answered with the homepage HTML.

GitHub Pages still publishes the static files through [`.github/workflows/pages.yml`](.github/workflows/pages.yml) when **Settings → Pages → Source** is **GitHub Actions**. Pages Functions do not run there, so the form falls back to the mailto link and `/functions/api/contact.js` is an ordinary file. The project URL is `https://gueyome.github.io/alpivodka/`.

## Contact form (Resend via a Pages Function)

The trade form posts JSON to the same origin, `./api/contact` (`functions/api/contact.js`). The function validates the fields, drops a filled honeypot, and sends one plain-text email through [Resend](https://resend.com). Resend's free plan is enough. Web3Forms was not used: its free access key is meant for the browser, and calling it from a server requires a paid plan.

If `RESEND_API_KEY` is missing, the function returns HTTP 503 `{ "ok": false, "error": "unconfigured" }` and does not call Resend. The page then shows the existing error and a `mailto:contact@alpivodka.com` link whose body is the message the visitor typed. The same fallback appears if Resend or the network fails. Without JavaScript, the form posts to `./api/contact` and the function returns a small HTML page with that mailto link.

### What the owner must do

1. Create a **free** Resend account at <https://resend.com> with the address that must receive the messages: `contact@alpivodka.com`. Confirm that inbox.
2. In Resend, open **API Keys → Create API key**, permission **Sending access**. Copy the key (it starts with `re_`).
3. In the Cloudflare dashboard, open **Workers & Pages → alpivodka → Settings → Environment variables**. Add these for **Production** (and Preview, if you use preview deployments). Mark the key encrypted.
   - `RESEND_API_KEY` = the key from step 2
   - `CONTACT_TO` (optional) = `contact@alpivodka.com`. This is the default when the variable is unset. Until a domain is verified, it must be the Resend account email.
   - `CONTACT_FROM` (optional) = `Alpi Vodka <onboarding@resend.dev>`. This is the default when the variable is unset.
4. Redeploy so Pages picks up the variable. A direct upload has to include `functions/`.

Until step 3 is done, nothing is emailed and every visitor gets the mailto fallback.

No DNS change is required for delivery. On the free plan, without a verified domain, Resend only accepts mail **from** `onboarding@resend.dev` **to** the account's own address. This form only writes to the trade inbox, so that limit matches it. A From address on `alpivodka.com` is optional: add the domain in Resend and publish the DNS records it shows, then set `CONTACT_FROM` to something like `Alpi Vodka <contact@alpivodka.com>`. Skip that if the test sender is acceptable.

Free quota (Resend): 100 emails per day and 3,000 per month.

## www → apex

Cloudflare Pages `_redirects` cannot redirect one hostname to another (the docs mark domain-level redirects as unsupported). Do not add a fake `_redirects` line for this.

`functions/_middleware.js` answers **301** from `https://www.alpivodka.com/{path}?{query}` to `https://alpivodka.com/{path}?{query}` when the request is served by this Pages project. That only happens if `www.alpivodka.com` is already a custom domain on the project. The file is not a substitute for DNS.

If www never reaches this project, add a Redirect Rule on the zone instead:

- Dashboard → zone `alpivodka.com` → **Rules → Redirect Rules → Create rule**
- Incoming request: custom filter expression `http.host eq "www.alpivodka.com"`
- Then: **Dynamic** redirect, status **301**, preserve query string
- Expression: `concat("https://alpivodka.com", http.request.uri.path)`

`www` has to be proxied (orange cloud) for a zone rule to see the request. That is a DNS setting and is not done in this repository.

## Images, fonts, and missing URLs

Photographs are served with `<picture>`: AVIF, then WebP, then the original PNG. `assets/img/og.jpg` is the Open Graph image (absolute URL `https://alpivodka.com/assets/img/og.jpg`).

DM Sans (400, 500, 600) and DM Serif Display (400) are self-hosted woff2 files in `assets/fonts/`, under the SIL Open Font License. The license texts are `assets/fonts/OFL-DMSans.txt` and `assets/fonts/OFL-DMSerifDisplay.txt`.

Unknown URLs use `404.html` (HTTP 404) instead of the homepage. Its CSS is inlined and its fonts are requested from `/assets/fonts/`, because the browser stays on the missing URL and a relative `./styles.css` would resolve against that path. `robots.txt` allows all crawlers and points at `sitemap.xml`.

## Edit the site

- **Sentences, labels, and the legal notice** live in the `copy` object at the top of `app.js` (`copy.fr` and `copy.en`). French text in `index.html` mirrors `copy.fr` so the page still reads correctly before JavaScript runs.
- **Photographs** live in `assets/img/`. A replaced PNG also needs matching `.webp` and `.avif` files at the widths named in `index.html`, or the `<picture>` sources need updating together.
- **Mentions légales.** The publisher is CUISTOT CORPORATION (SASU), 15 rue des Halles, 75001 Paris, RCS Paris 898 618 368, SIRET 898 618 368 00010, EU VAT FR76898618368. The publication director is Annick Saragaglia. Trade messages are kept for three years after the last contact.

Verified product facts used on the page: Alpi Vodka is a French vodka, distilled and bottled in the French Alps, 70 cl, 40% alc. vol. The Frosted and Golden editions are the same signature cuvée; only the bottle dress changes. Frosted is for supermarkets, retail, and wine merchants. Golden is for nightclubs, bars, and festive venues. The trade address is `contact@alpivodka.com`.
