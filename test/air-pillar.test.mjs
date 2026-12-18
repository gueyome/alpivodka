import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const AIR_ALT_FR = "Bouteille Alpi Givrée posée sur un rocher enneigé face aux sommets des Alpes sous une lumière froide du matin.";
const AIR_ALT_EN = "Alpi Givrée bottle on a snow-dusted granite ledge overlooking French Alpine peaks in crisp morning light.";

const AIR_FILES = [
  "air-alpes.jpg",
  "air-alpes-640.avif",
  "air-alpes-640.webp",
  "air-alpes-960.avif",
  "air-alpes-960.webp",
  "air-alpes-1280.avif",
  "air-alpes-1280.webp"
];

function read(name) {
  return fs.readFileSync(path.join(root, name), "utf8");
}

function readCopy(source) {
  const marker = "const copy = ";
  const start = source.indexOf(marker);
  assert.ok(start >= 0, "copy object missing");
  const open = start + marker.length;
  assert.equal(source[open], "{");
  let depth = 0;
  let inString = false;
  let escaped = false;
  for (let i = open; i < source.length; i += 1) {
    const ch = source[i];
    if (inString) {
      if (escaped) escaped = false;
      else if (ch === "\\") escaped = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === "{") depth += 1;
    else if (ch === "}") {
      depth -= 1;
      if (depth === 0) {
        return Function(`"use strict"; return (${source.slice(open, i + 1)});`)();
      }
    }
  }
  throw new Error("unterminated copy object");
}

function sliceBetween(source, startMarker, endMarker) {
  const start = source.indexOf(startMarker);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(start >= 0 && end > start, `${startMarker} … ${endMarker}`);
  return source.slice(start, end);
}

const html = read("index.html");
const copy = readCopy(read("app.js"));

test("pillar 01 air uses the dedicated morning photo", () => {
  const pillar = sliceBetween(html, 'class="pillar-air', 'class="pillar-split');
  assert.match(
    pillar,
    /sizes="\(max-width: 860px\) 1400px, 100vw" srcset="\.\/assets\/img\/air-alpes-640\.avif 640w, \.\/assets\/img\/air-alpes-960\.avif 960w, \.\/assets\/img\/air-alpes-1280\.avif 1280w"/
  );
  assert.match(
    pillar,
    /sizes="\(max-width: 860px\) 1400px, 100vw" srcset="\.\/assets\/img\/air-alpes-640\.webp 640w, \.\/assets\/img\/air-alpes-960\.webp 960w, \.\/assets\/img\/air-alpes-1280\.webp 1280w"/
  );
  assert.match(
    pillar,
    /<img src="\.\/assets\/img\/air-alpes\.jpg" width="1280" height="720" loading="lazy" alt="[^"]+" data-i18n-alt="air\.alt">/
  );
  assert.equal(pillar.includes("hero-alpes"), false);
  const alt = pillar.match(/alt="([^"]*)"/);
  assert.ok(alt);
  assert.equal(alt[1], AIR_ALT_FR);
  assert.equal(copy.fr["air.alt"], AIR_ALT_FR);
  assert.equal(copy.en["air.alt"], AIR_ALT_EN);
});

test("the hero still uses hero-alpes and the social image stays og.jpg", () => {
  const hero = sliceBetween(html, 'class="hero"', 'id="piliers"');
  assert.match(hero, /hero-alpes-640\.avif 640w, \.\/assets\/img\/hero-alpes-960\.avif 960w, \.\/assets\/img\/hero-alpes-1280\.avif 1280w/);
  assert.match(hero, /hero-alpes-640\.webp 640w, \.\/assets\/img\/hero-alpes-960\.webp 960w, \.\/assets\/img\/hero-alpes-1280\.webp 1280w/);
  assert.match(hero, /src="\.\/assets\/img\/hero-alpes\.png" alt="" width="1280" height="720"/);
  assert.equal(hero.includes("air-alpes"), false);
  assert.match(html, /property="og:image" content="https:\/\/alpivodka.com\/assets\/img\/og\.jpg"/);
  assert.match(html, /name="twitter:image" content="https:\/\/alpivodka.com\/assets\/img\/og\.jpg"/);
});

test("air-alpes variants are present and compact", () => {
  for (const name of AIR_FILES) {
    const stat = fs.statSync(path.join(root, "assets/img", name));
    assert.ok(stat.size > 8_000, name);
    assert.ok(stat.size < 220_000, `${name} is ${stat.size} bytes`);
  }
});
