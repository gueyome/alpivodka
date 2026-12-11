# Alpi Vodka

Static one-page showcase for Alpi Vodka. No framework and no build step. The page is bilingual (French by default, English from the header) and uses relative paths, so the same files work at `https://gueyome.github.io/alpivodka/` and at a custom root such as `https://alpivodka.com/`.

## Preview locally

From the repository root:

```bash
python3 -m http.server 8080
```

Open `http://localhost:8080`.

Age confirmation is remembered in this browser under the `alpi-age` key. To see the gate again:

```js
localStorage.removeItem("alpi-age")
```

Language is stored under `alpi-lang` (`fr` or `en`).

## GitHub Pages

[`.github/workflows/pages.yml`](.github/workflows/pages.yml) publishes the repository root to GitHub Pages on every push to `main`.

In the repository, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**.

The project URL is `https://gueyome.github.io/alpivodka/`.

## Custom domain

Asset, style, and script URLs are relative (`./assets/img/...`, `./styles.css`, `./app.js`). Nothing in the HTML assumes a `/alpivodka/` prefix.

To serve the site at `https://alpivodka.com/`, add a `CNAME` file whose only line is `alpivodka.com`, then point the domain’s DNS at GitHub Pages. No HTML change is required.

## Contact form (FormSubmit)

The trade form sends JSON with `Content-Type: application/json` and `Accept: application/json` to:

`https://formsubmit.co/ajax/contact@alpivodka.com`

The subject is `[Alpi Vodka B2B]`. A hidden honeypot field (`_honey`) is included, and the captcha redirect is turned off so the request can stay on the page.

**One-time activation.** The first submission sends an activation email to `contact@alpivodka.com`. Open that message (check spam) and confirm the address. Until it is confirmed, FormSubmit does not deliver enquiries to the inbox. Every later submission arrives there directly.

If the request fails, the page shows an error and a `mailto:contact@alpivodka.com` link filled with the same message. Without JavaScript, after a previous age confirmation, the form can also post directly to FormSubmit.

## Edit the site

- **Sentences, labels, and the legal notice** live in the `copy` object at the top of `app.js` (`copy.fr` and `copy.en`). French text in `index.html` mirrors `copy.fr` so the page still reads correctly before JavaScript runs.
- **Photographs and the logo** live in `assets/img/`. Keep the file names, or update every `./assets/img/...` reference together.
- **Mentions légales.** Company name, address, and SIRET are marked `[À compléter]`. Replace those three when the real details are known. Do not invent them.

Verified product facts used on the page: Alpi Vodka is a French vodka, distilled and bottled in the French Alps, 70 cl, 40% alc. vol. The Frosted and Golden editions are the same signature cuvée; only the bottle dress changes. Frosted is for supermarkets, retail, and wine merchants. Golden is for nightclubs, bars, and festive venues. The trade address is `contact@alpivodka.com`.
