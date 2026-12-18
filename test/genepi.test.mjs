import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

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

function textForKey(html, key) {
  const needle = `data-i18n="${key}">`;
  const at = html.indexOf(needle);
  assert.ok(at >= 0, `missing data-i18n ${key}`);
  const start = at + needle.length;
  const end = html.indexOf("<", start);
  assert.ok(end > start, key);
  return html.slice(start, end);
}

const html = read("index.html");
const app = read("app.js");
const copy = readCopy(app);

const GENEPI_KEYS = [
  "genepi.kicker",
  "genepi.title",
  "genepi.lede",
  "genepi.text",
  "genepi.alt",
  "editions.genepi"
];

test("French and English use the same copy keys", () => {
  assert.deepEqual(Object.keys(copy.fr).sort(), Object.keys(copy.en).sort());
});

test("every i18n hook in the page resolves in both languages", () => {
  const keys = new Set();
  const pattern = /data-i18n(?:-alt|-aria|-placeholder)?="([^"]+)"/g;
  for (const match of html.matchAll(pattern)) keys.add(match[1]);
  assert.ok(keys.has("genepi.alt"));
  assert.ok(keys.has("editions.genepi"));
  for (const key of keys) {
    assert.equal(typeof copy.fr[key], "string", `fr ${key}`);
    assert.equal(typeof copy.en[key], "string", `en ${key}`);
  }
});

test("French HTML mirrors the génépi copy", () => {
  for (const key of ["hero.lede", "earth.text", ...GENEPI_KEYS]) {
    assert.equal(textForKey(html, key), copy.fr[key], key);
  }
  const meta = html.match(/<meta name="description" content="([^"]*)"/);
  const og = html.match(/<meta property="og:description" content="([^"]*)"/);
  assert.ok(meta && og);
  assert.equal(meta[1], copy.fr["meta.description"]);
  assert.match(og[1], /brin de génépi/);
  assert.match(html, /data-i18n-aria="genepi\.alt"/);
  assert.match(html, /aria-label="Brin de génépi : tige fine et feuilles découpées des hauts sommets\."/);
});

test("the génépi story is accurate in both languages", () => {
  assert.match(copy.fr["hero.lede"], /avec son brin de génépi/);
  assert.match(copy.en["hero.lede"], /with its sprig of génépi/i);
  assert.match(copy.fr["earth.text"], /herbes des hauts sommets/i);
  assert.match(copy.fr["earth.text"], /spiritueux alpins/);
  assert.match(copy.fr["earth.text"], /brin de génépi signe la cuvée/);
  assert.match(copy.en["earth.text"], /herbs of the high peaks/i);
  assert.match(copy.en["earth.text"], /tradition of Alpine spirits/);
  assert.match(copy.en["earth.text"], /sprig of génépi signs the cuvée/);
  assert.equal(copy.fr["genepi.title"], "Le brin de génépi.");
  assert.equal(copy.en["genepi.title"], "The génépi sprig.");
  assert.match(copy.fr["genepi.lede"], /hauts sommets alpins/);
  assert.match(copy.fr["genepi.lede"], /générations/);
  assert.match(copy.en["genepi.lede"], /high Alpine peaks/);
  assert.match(copy.en["genepi.lede"], /generations/);
  assert.match(copy.fr["genepi.text"], /note herbacée fraîche et subtile/);
  assert.match(copy.fr["genepi.text"], /sans masquer la pureté de la vodka/);
  assert.match(copy.en["genepi.text"], /fresh, subtle herbal note/);
  assert.match(copy.en["genepi.text"], /without masking the purity of the vodka/);
  assert.equal(copy.fr["editions.genepi"], "Avec son brin de génépi des Alpes");
  assert.equal(copy.en["editions.genepi"], "With its Alpine génépi sprig");
  assert.match(copy.fr["meta.description"], /brin de génépi/);
  assert.match(copy.en["meta.description"], /Alpine génépi/);

  const told = ["hero.lede", "earth.text", "genepi.lede", "genepi.text", "genepi.alt", "editions.genepi", "meta.description"];
  const overclaim = /macér|infus|à l'intérieur de la bouteille|inside the bottle|steeped|macerat/i;
  for (const lang of ["fr", "en"]) {
    for (const key of told) assert.doesNotMatch(copy[lang][key], overclaim, `${lang} ${key}`);
  }
});

test("the génépi insert sits between the pillars and the two editions", () => {
  const pillars = html.indexOf('id="piliers"');
  const genepi = html.indexOf('id="genepi"');
  const bottles = html.indexOf('id="bouteilles"');
  assert.ok(pillars !== -1 && pillars < genepi && genepi < bottles);
  const insert = html.slice(genepi, bottles);
  assert.match(insert, /<svg[^>]*class="genepi__sprig"[^>]*role="img"/);
  assert.match(insert, /<ellipse /);
  assert.equal(insert.includes("<img"), false);
  assert.match(html, /data-i18n="editions\.genepi"/);
});

test("prepare-deploy.sh still builds a public tree with the génépi page", async () => {
  const dest = path.join(root, "dist-pages");
  await execFileAsync("bash", [path.join(root, "scripts/prepare-deploy.sh")], { cwd: root });
  try {
    const built = fs.readFileSync(path.join(dest, "index.html"), "utf8");
    const builtApp = fs.readFileSync(path.join(dest, "app.js"), "utf8");
    assert.match(built, /id="genepi"/);
    assert.match(built, /class="genepi__sprig"/);
    assert.match(builtApp, /Le brin de génépi\./);
    assert.match(builtApp, /The génépi sprig\./);
    for (const file of ["404.html", "styles.css", "app.js", "robots.txt", "sitemap.xml", "favicon.svg"]) {
      assert.equal(fs.existsSync(path.join(dest, file)), true, file);
    }
    assert.equal(fs.existsSync(path.join(dest, "assets")), true);
    for (const name of [
      "air-alpes.jpg",
      "air-alpes-640.avif",
      "air-alpes-640.webp",
      "air-alpes-960.avif",
      "air-alpes-960.webp",
      "air-alpes-1280.avif",
      "air-alpes-1280.webp",
      "hero-alpes.png",
      "hero-alpes-1280.avif"
    ]) {
      assert.equal(fs.existsSync(path.join(dest, "assets/img", name)), true, name);
    }
    for (const absent of ["functions", "scripts", "test", "README.md", ".git"]) {
      assert.equal(fs.existsSync(path.join(dest, absent)), false, absent);
    }
  } finally {
    fs.rmSync(dest, { recursive: true, force: true });
  }
});
